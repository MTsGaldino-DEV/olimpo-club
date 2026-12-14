import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { admin, criarBarbeariaTeste, criarClientes, publico } from "./ajuda.ts";

const db = admin();

async function usuario(email: string, senha: string): Promise<string> {
  const r = await db.auth.admin.createUser({ email, password: senha, email_confirm: true });
  if (r.error || !r.data.user) throw new Error(`createUser: ${r.error?.message}`);
  return r.data.user.id;
}

async function semear(t: Awaited<ReturnType<typeof criarBarbeariaTeste>>, whatsapp: string) {
  const [cliente] = await criarClientes(db, t.barbeariaId, [whatsapp]);
  const r = await db.from("agendamentos").insert({
    barbearia_id: t.barbeariaId, barbeiro_id: t.barbeiroIds[0], cliente_id: cliente,
    inicio: "2030-01-07T10:00:00-03:00", fim: "2030-01-07T10:30:00-03:00",
    servico_ids: [t.servicoIds.corte], total: 50, origem: "cliente", criado_em: "2030-01-01T10:00:00-03:00",
  });
  assert.equal(r.error, null);
}

test("cada dono vê e altera só a própria barbearia; anônimo não vê nada", async () => {
  const id = randomUUID().slice(0, 8);
  const senha = "senha-de-teste-123";
  const emailA = `a-${id}@teste.local`;
  const emailB = `b-${id}@teste.local`;
  const donoA = await usuario(emailA, senha);
  const donoB = await usuario(emailB, senha);
  const a = await criarBarbeariaTeste(db, { donoId: donoA });
  const b = await criarBarbeariaTeste(db, { donoId: donoB });
  try {
    await semear(a, "33911110001");
    await semear(b, "33911110002");

    const comoA = publico();
    const login = await comoA.auth.signInWithPassword({ email: emailA, password: senha });
    assert.equal(login.error, null);

    // 1. select devolve só linhas de A
    for (const tabela of ["agendamentos", "clientes"]) {
      const r = await comoA.from(tabela).select("barbearia_id");
      assert.equal(r.error, null);
      assert.ok(r.data!.length > 0);
      assert.ok(r.data!.every((l) => l.barbearia_id === a.barbeariaId), tabela);
    }

    // 2. insert em clientes de B é recusado pela RLS
    const ins = await comoA.from("clientes").insert({
      barbearia_id: b.barbeariaId, nome: "Intruso", whatsapp: "33911119999", criado_em: "2030-01-01T10:00:00-03:00",
    });
    assert.equal(ins.error?.code, "42501");

    // 3. anônimo: lista vazia, sem erro
    const anon = publico();
    for (const tabela of ["barbearias", "servicos", "clientes"]) {
      const r = await anon.from(tabela).select("id");
      assert.equal(r.error, null, tabela);
      assert.deepEqual(r.data, [], tabela);
    }

    // 4. update na própria barbearia funciona; na de B não altera linha
    const minha = await comoA.from("barbearias").update({ deslocamento_dias: 3 }).eq("id", a.barbeariaId).select("id");
    assert.equal(minha.error, null);
    assert.equal(minha.data!.length, 1);
    const alheia = await comoA.from("barbearias").update({ deslocamento_dias: 3 }).eq("id", b.barbeariaId).select("id");
    assert.equal(alheia.error, null);
    assert.equal(alheia.data!.length, 0);
    const conferir = await db.from("barbearias").select("deslocamento_dias").eq("id", b.barbeariaId).single();
    assert.equal(conferir.data!.deslocamento_dias, 0);
  } finally {
    await a.limpar();
    await b.limpar();
    await db.auth.admin.deleteUser(donoA);
    await db.auth.admin.deleteUser(donoB);
  }
});
