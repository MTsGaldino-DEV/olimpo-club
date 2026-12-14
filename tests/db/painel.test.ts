// Relógio e reinício da demo com o cliente de sessão do dono (vale a RLS), como o painel usa.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEMO } from "../../lib/demo/barbearias.ts";
import { resetarBarbearia, simularProximoDia } from "../../lib/servidor/demo.ts";
import { admin, criarBarbeariaTeste, criarClientes, publico } from "./ajuda.ts";

const db = admin();
const def = DEMO.find((d) => d.barbearia.slug === "porto")!;
const senha = "senha-de-teste-123";
const usuarios: string[] = [];
const TABELAS = ["barbeiros", "servicos", "clientes", "agendamentos"];

let comoA: SupabaseClient;
let demoId: string;
let donoAnterior: string | null | undefined; // undefined: a barbearia não existia antes do teste
let outra: Awaited<ReturnType<typeof criarBarbeariaTeste>>;

async function usuario(): Promise<{ id: string; email: string }> {
  const email = `painel-${randomUUID().slice(0, 8)}@teste.local`;
  const r = await db.auth.admin.createUser({ email, password: senha, email_confirm: true });
  if (r.error || !r.data.user) throw new Error(`createUser: ${r.error?.message}`);
  usuarios.push(r.data.user.id);
  return { id: r.data.user.id, email };
}

async function loja(id: string) {
  const r = await db.from("barbearias").select("nome, deslocamento_dias").eq("id", id).single();
  assert.equal(r.error, null);
  return r.data!;
}

/** Ids de tudo que a barbearia tem: se o reinício de outra mexer aqui, a lista muda. */
async function linhas(barbeariaId: string) {
  return Promise.all(
    TABELAS.map(async (tabela) => {
      const r = await db.from(tabela).select("id").eq("barbearia_id", barbeariaId).order("id");
      assert.equal(r.error, null);
      return r.data!.map((l) => l.id);
    }),
  );
}

// o reinício só aceita barbearia da demonstração: pega a do banco local emprestada e devolve o dono no fim
before(async () => {
  const donoA = await usuario();
  const donoB = await usuario();
  const atual = await db.from("barbearias").select("id, dono_id").eq("slug", def.barbearia.slug).maybeSingle();
  assert.equal(atual.error, null);
  if (atual.data) {
    donoAnterior = atual.data.dono_id;
    demoId = atual.data.id;
    assert.equal((await db.from("barbearias").update({ dono_id: donoA.id }).eq("id", demoId)).error, null);
  } else {
    const nova = await db.from("barbearias").insert({ ...def.barbearia, dono_id: donoA.id }).select("id").single();
    assert.equal(nova.error, null);
    demoId = nova.data!.id;
  }
  outra = await criarBarbeariaTeste(db, { donoId: donoB.id });
  const [cliente] = await criarClientes(db, outra.barbeariaId, ["33911110001"]);
  const ag = await db.from("agendamentos").insert({
    barbearia_id: outra.barbeariaId, barbeiro_id: outra.barbeiroIds[0], cliente_id: cliente,
    inicio: "2030-01-07T10:00:00-03:00", fim: "2030-01-07T10:30:00-03:00",
    servico_ids: [outra.servicoIds.corte], total: 50, origem: "cliente", criado_em: "2030-01-01T10:00:00-03:00",
  });
  assert.equal(ag.error, null);
  assert.equal((await db.from("barbearias").update({ deslocamento_dias: 3 }).eq("id", outra.barbeariaId)).error, null);
  comoA = publico();
  assert.equal((await comoA.auth.signInWithPassword({ email: donoA.email, password: senha })).error, null);
});

after(async () => {
  if (demoId) {
    const r =
      donoAnterior === undefined
        ? await db.from("barbearias").delete().eq("id", demoId)
        : await db.from("barbearias").update({ dono_id: donoAnterior }).eq("id", demoId);
    assert.equal(r.error, null);
  }
  await outra?.limpar();
  for (const u of usuarios) await db.auth.admin.deleteUser(u);
});

test("o dono simula dias e reinicia a própria barbearia, sem tocar em outra", async () => {
  const antes = await linhas(outra.barbeariaId);
  const inicial = (await loja(demoId)).deslocamento_dias;
  await simularProximoDia(comoA, demoId);
  await simularProximoDia(comoA, demoId);
  assert.equal((await loja(demoId)).deslocamento_dias, inicial + 2);

  const [intruso] = await criarClientes(db, demoId, ["33977770000"]);
  await resetarBarbearia(comoA, demoId);

  assert.equal((await loja(demoId)).deslocamento_dias, 0);
  const [barbeiros, , clientes, agendamentos] = await linhas(demoId);
  assert.equal(barbeiros.length, def.barbeiros.length);
  assert.ok(clientes.length > 0 && !clientes.includes(intruso));
  assert.ok(agendamentos.length > 0);
  assert.deepEqual(await linhas(outra.barbeariaId), antes);
  assert.equal((await loja(outra.barbeariaId)).deslocamento_dias, 3);
});

test("o reinício deixa o agente oferecer só o mimo que a barbearia vende", async () => {
  await resetarBarbearia(comoA, demoId);
  const r = await db.from("barbearias").select("agente").eq("id", demoId).single();
  assert.deepEqual(r.data?.agente, { mimoMaximo: def.mimo });
});

test("o dono não simula nem reinicia a barbearia alheia", async () => {
  const antes = await linhas(outra.barbeariaId);
  await assert.rejects(simularProximoDia(comoA, outra.barbeariaId));
  // "barbearias: ...": a RLS nem deixa ler; sem a regex, o "não é da demonstração" também passaria
  await assert.rejects(resetarBarbearia(comoA, outra.barbeariaId), /barbearias:/);
  assert.deepEqual(await linhas(outra.barbeariaId), antes);
  assert.deepEqual(await loja(outra.barbeariaId), { nome: "Barbearia de teste", deslocamento_dias: 3 });
});
