import assert from "node:assert/strict";
import { test } from "node:test";
import { agendar } from "../../lib/servidor/agendar.ts";
import { admin, criarBarbeariaTeste, criarClientes, diaTeste } from "./ajuda.ts";

const db = admin();
// 40P01: inserts simultâneos podem se esperar na restrição de exclusão e um deles cai como deadlock
const RECUSADO = /^(23P01|40P01)$/;

type T = Awaited<ReturnType<typeof criarBarbeariaTeste>>;

function linha(t: T, clienteId: string, o: { barbeiro?: 0 | 1; inicio?: string; fim?: string } = {}) {
  return {
    barbearia_id: t.barbeariaId,
    barbeiro_id: t.barbeiroIds[o.barbeiro ?? 0],
    cliente_id: clienteId,
    inicio: o.inicio ?? "2030-01-07T10:00:00-03:00",
    fim: o.fim ?? "2030-01-07T10:30:00-03:00",
    servico_ids: [t.servicoIds.corte],
    total: 50,
    origem: "cliente",
    criado_em: "2030-01-01T10:00:00-03:00",
  };
}

test("dois clientes no mesmo horário: um entra, o outro recebe 23P01", async () => {
  const t = await criarBarbeariaTeste(db);
  try {
    const [c1, c2] = await criarClientes(db, t.barbeariaId, ["33911110001", "33911110002"]);
    const r = await Promise.all([
      db.from("agendamentos").insert(linha(t, c1)),
      db.from("agendamentos").insert(linha(t, c2)),
    ]);
    const erros = r.map((x) => x.error).filter(Boolean);
    assert.equal(erros.length, 1);
    assert.match(erros[0]!.code, RECUSADO);
  } finally {
    await t.limpar();
  }
});

test("sobreposição parcial (10:15–10:45) é recusada", async () => {
  const t = await criarBarbeariaTeste(db);
  try {
    const [c1, c2] = await criarClientes(db, t.barbeariaId, ["33911110001", "33911110002"]);
    assert.equal((await db.from("agendamentos").insert(linha(t, c1))).error, null);
    const r = await db
      .from("agendamentos")
      .insert(linha(t, c2, { inicio: "2030-01-07T10:15:00-03:00", fim: "2030-01-07T10:45:00-03:00" }));
    assert.match(r.error!.code, RECUSADO);
  } finally {
    await t.limpar();
  }
});

test("outro barbeiro no mesmo horário entra", async () => {
  const t = await criarBarbeariaTeste(db);
  try {
    const [c1, c2] = await criarClientes(db, t.barbeariaId, ["33911110001", "33911110002"]);
    assert.equal((await db.from("agendamentos").insert(linha(t, c1))).error, null);
    assert.equal((await db.from("agendamentos").insert(linha(t, c2, { barbeiro: 1 }))).error, null);
  } finally {
    await t.limpar();
  }
});

test("depois de cancelar o primeiro, o mesmo horário entra", async () => {
  const t = await criarBarbeariaTeste(db);
  try {
    const [c1, c2] = await criarClientes(db, t.barbeariaId, ["33911110001", "33911110002"]);
    const a = await db.from("agendamentos").insert(linha(t, c1)).select("id").single();
    assert.equal(a.error, null);
    const u = await db.from("agendamentos").update({ status: "cancelado" }).eq("id", a.data!.id);
    assert.equal(u.error, null);
    assert.equal((await db.from("agendamentos").insert(linha(t, c2))).error, null);
  } finally {
    await t.limpar();
  }
});

test("agendar(): dois clientes no mesmo horário", async () => {
  const t = await criarBarbeariaTeste(db);
  try {
    const pedido = (w: string) =>
      agendar(db, {
        barbeariaId: t.barbeariaId, barbeiroId: t.barbeiroIds[0], inicio: `${diaTeste()}T10:00`,
        servicoIds: [t.servicoIds.corte], cliente: { whatsapp: w, nome: "Cliente teste" }, origem: "cliente",
      });
    const r = await Promise.all([pedido("33911110001"), pedido("33911110002")]);
    assert.equal(r.filter((x) => x.ok).length, 1);
    assert.deepEqual(r.find((x) => !x.ok), { ok: false, erro: "ocupado", mensagem: "Esse horário acabou de ser ocupado. Escolha outro." });
  } finally {
    await t.limpar();
  }
});

test('agendar(): dois pedidos "qualquer" no mesmo horário, um para cada barbeiro', async () => {
  const t = await criarBarbeariaTeste(db);
  try {
    const pedido = (w: string) =>
      agendar(db, {
        barbeariaId: t.barbeariaId, barbeiroId: "qualquer", inicio: `${diaTeste()}T10:00`,
        servicoIds: [t.servicoIds.corte], cliente: { whatsapp: w, nome: "Cliente teste" }, origem: "cliente",
      });
    const r = await Promise.all([pedido("33911110001"), pedido("33911110002")]);
    const barbeiros = r.map((x) => (x.ok ? x.agendamento.barbeiroId : x.erro));
    assert.deepEqual(barbeiros.sort(), [...t.barbeiroIds].sort());
    const terceiro = await pedido("33911110003");
    assert.equal(terceiro.ok ? "ok" : terceiro.erro, "ocupado");
  } finally {
    await t.limpar();
  }
});
