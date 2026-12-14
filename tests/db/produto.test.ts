// Barbearia real x demonstração: o que o dono não muda, o bloqueio e o que só existe na demo.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import * as modulo from "node:module";
import { after, before, test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ORIGEM } from "../../lib/demo/barbearias.ts";
import { camposDoCliente } from "../../lib/servidor/automacoes.ts";
import { carregarBarbearia } from "../../lib/servidor/carregar.ts";
import { admin, criarBarbeariaTeste, criarClientes, diaTeste, local, publico } from "./ajuda.ts";

type Resolver = (nome: string, contexto: unknown, proximo: (nome: string, contexto: unknown) => unknown) => unknown;
// os tipos do Node instalados (v20) ainda não conhecem registerHooks
(modulo as unknown as { registerHooks: (g: { resolve: Resolver }) => void }).registerHooks({
  resolve(nome, contexto, proximo) {
    if (nome === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
    if (nome.startsWith("@/")) return proximo(new URL(`../../${nome.slice(2)}.ts`, import.meta.url).href, contexto);
    return proximo(nome, contexto);
  },
});

// sempre o Supabase local, nunca o .env
const chaves = local();
process.env.NEXT_PUBLIC_SUPABASE_URL = chaves.url;
process.env.SUPABASE_SECRET_KEY = chaves.secret;

const { GET } = await import("../../app/api/[slug]/cliente/route.ts");
const { GET: LISTAR, POST } = await import("../../app/api/[slug]/agendamentos/route.ts");
const { PATCH } = await import("../../app/api/[slug]/agendamentos/[id]/route.ts");

const db = admin();
type T = Awaited<ReturnType<typeof criarBarbeariaTeste>>;

const senha = "senha-de-teste-123";
const usuarios: string[] = [];
const lojas: T[] = [];

/** Barbearia real com dono logado. */
async function comDono(): Promise<{ t: T; dono: SupabaseClient; donoId: string }> {
  const email = `produto-${randomUUID().slice(0, 8)}@teste.local`;
  const r = await db.auth.admin.createUser({ email, password: senha, email_confirm: true });
  if (r.error || !r.data.user) throw new Error(`createUser: ${r.error?.message}`);
  usuarios.push(r.data.user.id);
  const t = await criarBarbeariaTeste(db, { donoId: r.data.user.id, demo: false });
  lojas.push(t);
  const dono = publico();
  assert.equal((await dono.auth.signInWithPassword({ email, password: senha })).error, null);
  return { t, dono, donoId: r.data.user.id };
}

const linha = async (id: string) => {
  const r = await db.from("barbearias").select("nome, slug, demo, ativa, dono_id, deslocamento_dias").eq("id", id).single();
  assert.equal(r.error, null);
  return r.data!;
};

let real: Awaited<ReturnType<typeof comDono>>;
before(async () => {
  real = await comDono();
});

after(async () => {
  for (const t of lojas) await t.limpar();
  for (const u of usuarios) await db.auth.admin.deleteUser(u);
});

test("o dono não muda marca de demonstração, bloqueio, endereço nem a própria posse", async () => {
  const { t, dono, donoId } = real;
  for (const mudanca of [{ demo: true }, { ativa: false }, { slug: `outro-${randomUUID().slice(0, 8)}` }, { dono_id: null }]) {
    const r = await dono.from("barbearias").update(mudanca).eq("id", t.barbeariaId);
    assert.equal(r.error?.code, "42501", JSON.stringify(mudanca));
  }
  const b = await linha(t.barbeariaId);
  assert.deepEqual([b.demo, b.ativa, b.slug, b.dono_id], [false, true, t.slug, donoId]);
});

test("o dono altera o nome", async () => {
  const { t, dono } = real;
  const r = await dono.from("barbearias").update({ nome: "Nome novo" }).eq("id", t.barbeariaId).select("id");
  assert.equal(r.error, null);
  assert.equal((await linha(t.barbeariaId)).nome, "Nome novo");
});

test("barbearia real não tem relógio simulado", async () => {
  const { t, dono } = real;
  for (const quem of [db, dono]) {
    const r = await quem.from("barbearias").update({ deslocamento_dias: 1 }).eq("id", t.barbeariaId);
    assert.equal(r.error?.code, "23514");
  }
  assert.equal((await linha(t.barbeariaId)).deslocamento_dias, 0);
});

test("o endereço não pode ser o de uma tela do sistema", async () => {
  for (const slug of ["admin", "suspensa"]) {
    const r = await db.from("barbearias").insert({ slug, nome: "Tela", cor: "#c8902a", expediente: {} });
    if (!r.error) await db.from("barbearias").delete().eq("slug", slug);
    assert.equal(r.error?.code, "23514", slug);
  }
});

test("dono suspenso não lê nem grava nada", async () => {
  const { t, dono } = await comDono();
  const [cliente] = await criarClientes(db, t.barbeariaId, ["33911110001"]);
  const ag = await db.from("agendamentos").insert({
    barbearia_id: t.barbeariaId, barbeiro_id: t.barbeiroIds[0], cliente_id: cliente,
    inicio: "2030-01-07T10:00:00-03:00", fim: "2030-01-07T10:30:00-03:00",
    servico_ids: [t.servicoIds.corte], total: 50, origem: "cliente", criado_em: "2030-01-01T10:00:00-03:00",
  });
  assert.equal(ag.error, null);
  assert.equal((await dono.from("clientes").select("id")).data!.length, 1);

  assert.equal((await db.from("barbearias").update({ ativa: false }).eq("id", t.barbeariaId)).error, null);
  for (const tabela of ["clientes", "agendamentos"]) {
    const r = await dono.from(tabela).select("id");
    assert.equal(r.error, null, tabela);
    assert.deepEqual(r.data, [], tabela);
  }
  const nome = await dono.from("barbearias").update({ nome: "Voltei" }).eq("id", t.barbeariaId).select("id");
  assert.deepEqual(nome.data, []);
  assert.equal((await linha(t.barbeariaId)).nome, "Barbearia de teste");
});

test("rotas públicas de barbearia suspensa respondem 404", async () => {
  const t = await criarBarbeariaTeste(db, { demo: false });
  lojas.push(t);
  assert.equal((await db.from("barbearias").update({ ativa: false }).eq("id", t.barbeariaId)).error, null);
  const { slug } = t;
  const dia = diaTeste();
  const w = "33998124471";
  const id = randomUUID();
  const base = `http://teste/api/${slug}`;
  const params = Promise.resolve({ slug });
  const respostas = [
    await GET(new Request(`${base}/cliente?w=${w}&dia=${dia}`), { params }),
    await LISTAR(new Request(`${base}/agendamentos?w=${w}`), { params }),
    await POST(
      new Request(`${base}/agendamentos`, {
        method: "POST",
        body: JSON.stringify({
          whatsapp: w, nome: "Fulano", barbeiroId: t.barbeiroIds[0], inicio: `${dia}T09:00`, servicoIds: [t.servicoIds.corte],
          lembretes: true,
        }),
      }),
      { params },
    ),
    await PATCH(
      new Request(`${base}/agendamentos/${id}`, { method: "PATCH", body: JSON.stringify({ w, acao: "cancelar" }) }),
      { params: Promise.resolve({ slug, id }) },
    ),
  ];
  assert.deepEqual(respostas.map((r) => r.status), [404, 404, 404, 404]);
  const gravados = await db.from("agendamentos").select("id").eq("barbearia_id", t.barbeariaId);
  assert.deepEqual(gravados.data, []);
});

test("o link das mensagens só é o fictício na demonstração", async () => {
  const demo = await criarBarbeariaTeste(db);
  lojas.push(demo);
  const link = async (t: T) => {
    const [cliente] = await criarClientes(db, t.barbeariaId, ["33922220001"]);
    const barbearia = (await carregarBarbearia(db, { id: t.barbeariaId }))!;
    return (await camposDoCliente(db, barbearia, cliente, "2030-01-07T10:00")).link;
  };
  const antes = process.env.SITE_URL;
  try {
    process.env.SITE_URL = "https://olimpo.exemplo";
    assert.equal(await link(demo), `${ORIGEM}/${demo.slug}`);
    assert.equal(await link(real.t), `https://olimpo.exemplo/${real.t.slug}`);
    delete process.env.SITE_URL;
    const barbearia = (await carregarBarbearia(db, { id: real.t.barbeariaId }))!;
    const [outro] = await criarClientes(db, real.t.barbeariaId, ["33922220002"]);
    assert.equal((await camposDoCliente(db, barbearia, outro, "2030-01-07T10:00")).link, `http://localhost:3000/${real.t.slug}`);
  } finally {
    if (antes === undefined) delete process.env.SITE_URL;
    else process.env.SITE_URL = antes;
  }
});
