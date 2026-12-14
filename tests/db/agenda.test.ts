// Agenda do painel com a sessão do dono (vale a RLS): leitura por período e tempo real.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { carregarAgenda } from "../../lib/servidor/agenda.ts";
import { assinarMudancas } from "../../lib/tempo-real.ts";
import { admin, criarBarbeariaTeste, criarClientes, publico } from "./ajuda.ts";

type Loja = Awaited<ReturnType<typeof criarBarbeariaTeste>>;
const db = admin();
const senha = "senha-de-teste-123";
const usuarios: string[] = [];
const lojas: Loja[] = [];
const clientes: string[] = [];
let dono: SupabaseClient;

before(async () => {
  const email = `agenda-${randomUUID().slice(0, 8)}@teste.local`;
  const r = await db.auth.admin.createUser({ email, password: senha, email_confirm: true });
  assert.equal(r.error, null);
  usuarios.push(r.data.user!.id);
  lojas.push(await criarBarbeariaTeste(db, { donoId: r.data.user!.id }), await criarBarbeariaTeste(db));
  for (const loja of lojas) clientes.push((await criarClientes(db, loja.barbeariaId, ["33911110001"]))[0]);
  dono = publico();
  assert.equal((await dono.auth.signInWithPassword({ email, password: senha })).error, null);
});

after(async () => {
  for (const loja of lojas) await loja.limpar();
  for (const u of usuarios) await db.auth.admin.deleteUser(u);
});

/** Grava com o cliente admin um horário de 30 min na loja `i`. */
async function marcar(i: number, inicio: string, servicos: ("corte" | "barba")[] = ["corte"]) {
  const loja = lojas[i];
  const r = await db
    .from("agendamentos")
    .insert({
      barbearia_id: loja.barbeariaId,
      barbeiro_id: loja.barbeiroIds[0],
      cliente_id: clientes[i],
      inicio: `${inicio}:00-03:00`,
      fim: new Date(Date.parse(`${inicio}:00-03:00`) + 30 * 60_000).toISOString(),
      servico_ids: servicos.map((s) => loja.servicoIds[s]),
      total: 50,
      origem: "encaixe",
      criado_em: "2030-01-01T10:00:00-03:00",
    })
    .select("id")
    .single();
  assert.equal(r.error, null);
  return r.data!.id as string;
}

test("a agenda traz só o período, em hora de Brasília, com nomes", async () => {
  const dentro = await marcar(0, "2030-03-09T23:30", ["corte", "barba"]); // já é 10/03 em UTC
  await marcar(0, "2030-03-10T09:00"); // fora do período
  await marcar(1, "2030-03-05T09:00"); // de outra barbearia
  const bloqueio = await db.from("bloqueios").insert({
    barbearia_id: lojas[0].barbeariaId,
    inicio: "2030-03-04T12:00:00-03:00",
    fim: "2030-03-04T13:00:00-03:00",
    motivo: "Almoço",
  });
  assert.equal(bloqueio.error, null);

  const agenda = await carregarAgenda(dono, lojas[0].barbeariaId, "2030-03-03", "2030-03-09");
  assert.deepEqual(agenda.agendamentos, [
    {
      id: dentro,
      barbeiroId: lojas[0].barbeiroIds[0],
      inicio: "2030-03-09T23:30",
      fim: "2030-03-10T00:00",
      status: "marcado",
      origem: "encaixe",
      usouPlano: false,
      cliente: "Cliente 1",
      whatsapp: "33911110001",
      total: 50,
      servicos: ["Corte", "Barba"],
    },
  ]);
  assert.deepEqual(agenda.bloqueios.map((b) => [b.barbeiroId, b.inicio, b.fim, b.motivo]), [
    [null, "2030-03-04T12:00", "2030-03-04T13:00", "Almoço"],
  ]);
  assert.deepEqual((await carregarAgenda(dono, lojas[1].barbeariaId, "2030-03-03", "2030-03-09")).agendamentos, []);
});

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("o tempo real entrega ao dono o que muda na barbearia dele, e só dele", { timeout: 60_000 }, async () => {
  const chegaram: string[] = [];
  let pronto!: () => void;
  let falhou!: (e: Error) => void;
  const assinado = new Promise<void>((ok, erro) => ((pronto = ok), (falhou = erro)));
  const desfazer = assinarMudancas(
    dono,
    lojas[0].barbeariaId,
    ["agendamentos", "bloqueios"],
    (m) => chegaram.push(`${m.eventType} ${"id" in m.new ? m.new.id : (m.old as { id?: string }).id}`),
    (status, erro) => (status === "SUBSCRIBED" ? pronto() : erro && falhou(erro)),
  );
  const ate = async (evento: string) => {
    for (let i = 0; i < 100 && !chegaram.includes(evento); i++) await espera(100);
    assert.ok(chegaram.includes(evento), `não chegou ${evento}; chegaram: ${chegaram.join(", ")}`);
  };
  try {
    await assinado;
    const alheio = await marcar(1, "2030-04-01T09:00");
    const id = await marcar(0, "2030-04-01T09:00");
    await ate(`INSERT ${id}`);
    assert.equal((await db.from("agendamentos").update({ status: "cancelado" }).eq("id", id)).error, null);
    await ate(`UPDATE ${id}`);
    assert.equal((await db.from("agendamentos").delete().eq("id", id)).error, null);
    await ate(`DELETE ${id}`);
    const bloqueio = await db
      .from("bloqueios")
      .insert({ barbearia_id: lojas[0].barbeariaId, inicio: "2030-04-01T12:00:00-03:00", fim: "2030-04-01T13:00:00-03:00" })
      .select("id")
      .single();
    assert.equal(bloqueio.error, null);
    await ate(`INSERT ${bloqueio.data!.id}`);
    // a gravação alheia veio antes das três: se a RLS ou o filtro falhassem, já teria chegado
    assert.ok(!chegaram.some((e) => e.includes(alheio)), chegaram.join(", "));
  } finally {
    desfazer();
    await dono.removeAllChannels();
  }
});
