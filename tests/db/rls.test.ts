import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { admin, criarBarbeariaTeste, criarClientes, publico } from "./ajuda.ts";

const db = admin();
type T = Awaited<ReturnType<typeof criarBarbeariaTeste>>;

const id = randomUUID().slice(0, 8);
const senha = "senha-de-teste-123";
const usuarios: string[] = [];
let a: T, b: T, comoA: SupabaseClient, clienteA: string, clienteB: string;

async function usuario(email: string): Promise<string> {
  const r = await db.auth.admin.createUser({ email, password: senha, email_confirm: true });
  if (r.error || !r.data.user) throw new Error(`createUser: ${r.error?.message}`);
  usuarios.push(r.data.user.id);
  return r.data.user.id;
}

function agendamento(t: T, barbeiroId: string, clienteId: string, hora = "10") {
  return {
    barbearia_id: t.barbeariaId, barbeiro_id: barbeiroId, cliente_id: clienteId,
    inicio: `2030-01-07T${hora}:00:00-03:00`, fim: `2030-01-07T${hora}:30:00-03:00`,
    servico_ids: [t.servicoIds.corte], total: 50, origem: "cliente", criado_em: "2030-01-01T10:00:00-03:00",
  };
}

async function semear(t: T, whatsapp: string): Promise<string> {
  const [cliente] = await criarClientes(db, t.barbeariaId, [whatsapp]);
  const r = await db.from("agendamentos").insert(agendamento(t, t.barbeiroIds[0], cliente));
  assert.equal(r.error, null);
  return cliente;
}

before(async () => {
  const emailA = `a-${id}@teste.local`;
  const donoA = await usuario(emailA);
  const donoB = await usuario(`b-${id}@teste.local`);
  a = await criarBarbeariaTeste(db, { donoId: donoA });
  b = await criarBarbeariaTeste(db, { donoId: donoB });
  clienteA = await semear(a, "33911110001");
  clienteB = await semear(b, "33911110002");
  comoA = publico();
  const login = await comoA.auth.signInWithPassword({ email: emailA, password: senha });
  assert.equal(login.error, null);
});

after(async () => {
  await a?.limpar();
  await b?.limpar();
  for (const u of usuarios) await db.auth.admin.deleteUser(u);
});

test("o dono vê só as linhas da própria barbearia", async () => {
  for (const tabela of ["agendamentos", "clientes"]) {
    const r = await comoA.from(tabela).select("barbearia_id");
    assert.equal(r.error, null);
    assert.ok(r.data!.length > 0);
    assert.ok(r.data!.every((l) => l.barbearia_id === a.barbeariaId), tabela);
  }
});

test("o dono não insere cliente na barbearia alheia", async () => {
  const r = await comoA.from("clientes").insert({
    barbearia_id: b.barbeariaId, nome: "Intruso", whatsapp: "33911119999", criado_em: "2030-01-01T10:00:00-03:00",
  });
  assert.equal(r.error?.code, "42501");
});

test("o dono não agenda com barbeiro ou cliente de outra barbearia", async () => {
  const barbeiro = await comoA.from("agendamentos").insert(agendamento(a, b.barbeiroIds[0], clienteA, "14"));
  assert.equal(barbeiro.error?.code, "23503");
  const cliente = await comoA.from("agendamentos").insert(agendamento(a, a.barbeiroIds[0], clienteB, "15"));
  assert.equal(cliente.error?.code, "23503");
});

test("o mesmo dono não tem uma segunda barbearia", async () => {
  const r = await db.from("barbearias").insert({
    slug: `teste-segunda-${id}`, nome: "Segunda", cor: "#c8902a", expediente: {}, dono_id: usuarios[0],
  });
  // se entrar por engano, não deixa sobra no banco
  if (!r.error) await db.from("barbearias").delete().eq("slug", `teste-segunda-${id}`);
  assert.equal(r.error?.code, "23505");
});

test("anônimo não tem acesso a nenhuma tabela", async () => {
  const anon = publico();
  for (const tabela of [
    "barbearias", "barbeiros", "servicos", "clientes", "planos", "assinaturas",
    "agendamentos", "bloqueios", "automacoes", "sequencias", "conversas", "mensagens",
  ]) {
    const r = await anon.from(tabela).select("id");
    assert.equal(r.error?.code, "42501", tabela);
  }
});

test("o dono altera a própria barbearia e não a alheia", async () => {
  const minha = await comoA.from("barbearias").update({ deslocamento_dias: 3 }).eq("id", a.barbeariaId).select("id");
  assert.equal(minha.error, null);
  assert.equal(minha.data!.length, 1);
  const alheia = await comoA.from("barbearias").update({ deslocamento_dias: 3 }).eq("id", b.barbeariaId).select("id");
  assert.equal(alheia.error, null);
  assert.equal(alheia.data!.length, 0);
  const conferir = await db.from("barbearias").select("deslocamento_dias").eq("id", b.barbeariaId).single();
  assert.equal(conferir.data!.deslocamento_dias, 0);
});

// guarda do "on delete set null (cliente_id)": barbearia_id nunca pode ser anulado junto
test("apagar o cliente anula só a referência na conversa", async () => {
  const [cliente] = await criarClientes(db, a.barbeariaId, ["33911110003"]);
  const c = await db
    .from("conversas")
    .insert({ barbearia_id: a.barbeariaId, cliente_id: cliente, whatsapp: "33911110003" })
    .select("id")
    .single();
  assert.equal(c.error, null);
  assert.equal((await db.from("clientes").delete().eq("id", cliente)).error, null);
  const r = await db.from("conversas").select("cliente_id, barbearia_id").eq("id", c.data!.id).single();
  assert.deepEqual(r.data, { cliente_id: null, barbearia_id: a.barbeariaId });
});
