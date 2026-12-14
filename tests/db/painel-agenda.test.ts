// Ações da agenda do painel com a sessão do dono (vale a RLS). Os argumentos podem ser qualquer coisa.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { agoraDemo, doBanco } from "../../lib/relogio.ts";
import { agendar } from "../../lib/servidor/agendar.ts";
import {
  apagarBloqueio,
  cancelarHorario,
  criarBloqueio,
  criarEncaixe,
  procurarClientes,
  registrarFalta,
} from "../../lib/servidor/painel-agenda.ts";
import { admin, criarBarbeariaTeste, criarClientes, diaTeste, publico } from "./ajuda.ts";

type Loja = Awaited<ReturnType<typeof criarBarbeariaTeste>>;
const db = admin();
const senha = "senha-de-teste-123";
const dia = diaTeste();
const usuarios: string[] = [];
let loja: Loja;
let outra: Loja;
let ana: string;
let alheio: string;
let dono: SupabaseClient;

before(async () => {
  const email = `acoes-${randomUUID().slice(0, 8)}@teste.local`;
  const r = await db.auth.admin.createUser({ email, password: senha, email_confirm: true });
  assert.equal(r.error, null);
  usuarios.push(r.data.user!.id);
  loja = await criarBarbeariaTeste(db, { donoId: r.data.user!.id });
  outra = await criarBarbeariaTeste(db);
  [ana] = await criarClientes(db, loja.barbeariaId, ["33911110001"]);
  [alheio] = await criarClientes(db, outra.barbeariaId, ["33911110001"]);
  assert.equal((await db.from("clientes").update({ nome: "Ana Souza" }).eq("id", ana)).error, null);
  dono = publico();
  assert.equal((await dono.auth.signInWithPassword({ email, password: senha })).error, null);
});

after(async () => {
  await loja?.limpar();
  await outra?.limpar();
  for (const u of usuarios) await db.auth.admin.deleteUser(u);
});

async function linhas(tabela: string, barbeariaId: string) {
  const r = await db.from(tabela).select("*").eq("barbearia_id", barbeariaId).order("inicio");
  assert.equal(r.error, null);
  return r.data!;
}

/** Grava com o cliente admin um horário de 30 min do barbeiro 0. */
async function marcar(l: Loja, clienteId: string, inicio: string) {
  const r = await db
    .from("agendamentos")
    .insert({
      barbearia_id: l.barbeariaId,
      barbeiro_id: l.barbeiroIds[0],
      cliente_id: clienteId,
      inicio: `${inicio}:00-03:00`,
      fim: new Date(Date.parse(`${inicio}:00-03:00`) + 30 * 60_000).toISOString(),
      servico_ids: [l.servicoIds.corte],
      total: 50,
      origem: "cliente",
      criado_em: "2020-01-01T10:00:00-03:00",
    })
    .select("id")
    .single();
  assert.equal(r.error, null);
  return r.data!.id as string;
}

const situacao = async (id: string) => (await db.from("agendamentos").select("status").eq("id", id).single()).data!.status;

test("bloquear: grava o intervalo e o cliente deixa de ver o horário", async () => {
  const pedido = { barbeiroId: loja.barbeiroIds[0], dia, de: "15:00", ate: "16:00", motivo: "  Médico " };
  assert.deepEqual(await criarBloqueio(dono, loja.barbeariaId, pedido), { ok: true });
  assert.deepEqual(await criarBloqueio(dono, loja.barbeariaId, { ...pedido, barbeiroId: null, de: "12:00", ate: "13:00" }), { ok: true });
  const gravados = await linhas("bloqueios", loja.barbeariaId);
  assert.deepEqual(
    gravados.map((b) => [b.barbeiro_id, Date.parse(b.inicio), Date.parse(b.fim), b.motivo]),
    [
      [null, Date.parse(`${dia}T12:00:00-03:00`), Date.parse(`${dia}T13:00:00-03:00`), "Médico"],
      [loja.barbeiroIds[0], Date.parse(`${dia}T15:00:00-03:00`), Date.parse(`${dia}T16:00:00-03:00`), "Médico"],
    ],
  );
  const doCliente = await agendar(db, {
    barbeariaId: loja.barbeariaId,
    barbeiroId: loja.barbeiroIds[0],
    inicio: `${dia}T15:00`,
    servicoIds: [loja.servicoIds.corte],
    cliente: { id: ana },
    origem: "cliente",
  });
  assert.equal(!doCliente.ok && doCliente.erro, "ocupado");
});

test("bloquear: recusa intervalo, dia, motivo e barbeiro inválidos, sem gravar", async () => {
  const antes = await linhas("bloqueios", loja.barbeariaId);
  const bom = { barbeiroId: null, dia, de: "09:00", ate: "10:00", motivo: "" };
  const ruins = [
    null,
    "x",
    { ...bom, ate: "09:00" },
    { ...bom, ate: "08:00" },
    { ...bom, de: "9:00" },
    { ...bom, ate: "24:00" },
    { ...bom, dia: "9999-12-31" },
    { ...bom, dia: 20300101 },
    { ...bom, motivo: "x".repeat(61) },
    { ...bom, motivo: null },
    { ...bom, barbeiroId: undefined },
    { ...bom, barbeiroId: "abc" },
    { ...bom, barbeiroId: outra.barbeiroIds[0] },
  ];
  for (const ruim of ruins) {
    const r = await criarBloqueio(dono, loja.barbeariaId, ruim);
    assert.ok(!r.ok && r.mensagem, JSON.stringify(ruim));
  }
  assert.deepEqual(await linhas("bloqueios", loja.barbeariaId), antes);
});

test("buscar clientes: por nome ou número, só os da barbearia, até 8", async () => {
  const achada = [{ id: ana, nome: "Ana Souza", whatsapp: "33911110001" }];
  assert.deepEqual(await procurarClientes(dono, loja.barbeariaId, " souz "), achada);
  assert.deepEqual(await procurarClientes(dono, loja.barbeariaId, "(33) 9 1111-0001"), achada);
  assert.deepEqual(await procurarClientes(dono, loja.barbeariaId, "+55 33 91111-0001"), achada);
  // curinga digitado não vira "todos"
  for (const q of ["%%", "__", "**", "a", "", "()", null, 33, ["ana"]])
    assert.deepEqual(await procurarClientes(dono, loja.barbeariaId, q), [], String(q));
  await criarClientes(db, loja.barbeariaId, Array.from({ length: 9 }, (_, i) => `3392222000${i}`));
  assert.equal((await procurarClientes(dono, loja.barbeariaId, "cliente")).length, 8);
});

test("encaixar: qualquer minuto, fora da grade, com cliente da busca ou novo", async () => {
  const base = { barbeiroId: loja.barbeiroIds[1], servicoIds: [loja.servicoIds.corte] };
  const comBusca = await criarEncaixe(dono, loja.barbeariaId, { ...base, clienteId: ana, inicio: `${dia}T07:13` });
  assert.equal(comBusca.ok, true);
  const novo = { nome: "Beto Lima", whatsapp: "(33) 9 3333-0000" };
  const comNovo = await criarEncaixe(dono, loja.barbeariaId, { ...base, novo, inicio: `${dia}T21:00` });
  assert.equal(comNovo.ok, true);
  const gravados = await linhas("agendamentos", loja.barbeariaId);
  assert.deepEqual(gravados.map((a) => [a.origem, a.barbeiro_id]), [
    ["encaixe", loja.barbeiroIds[1]],
    ["encaixe", loja.barbeiroIds[1]],
  ]);
  assert.equal((await procurarClientes(dono, loja.barbeariaId, "beto")).length, 1);

  // tomado: a mensagem é a de sempre, e tentar de novo com o mesmo cliente novo continua possível
  const tomado = { ...base, novo: { nome: "Caio", whatsapp: "33944440000" }, inicio: `${dia}T07:20` };
  for (let i = 0; i < 2; i++)
    assert.deepEqual(await criarEncaixe(dono, loja.barbeariaId, tomado), {
      ok: false,
      erro: "ocupado",
      mensagem: "Esse horário acabou de ser ocupado. Escolha outro.",
    });
});

test("encaixar: recusa id alheio e argumento errado", async () => {
  const antes = await linhas("agendamentos", loja.barbeariaId);
  const bom = { clienteId: ana, barbeiroId: loja.barbeiroIds[0], inicio: `${dia}T09:00`, servicoIds: [loja.servicoIds.corte] };
  const ruins = [
    null,
    { ...bom, clienteId: alheio },
    { ...bom, clienteId: "abc" },
    { ...bom, clienteId: undefined },
    { ...bom, clienteId: 1 },
    { ...bom, novo: { nome: "Dois", whatsapp: "33955550000" } },
    { ...bom, barbeiroId: outra.barbeiroIds[0] },
    { ...bom, barbeiroId: "qualquer" },
    { ...bom, inicio: 9 },
    { ...bom, inicio: "9999-12-31T09:00" },
    { ...bom, servicoIds: "corte" },
    { ...bom, servicoIds: [outra.servicoIds.corte] },
    { ...bom, servicoIds: [] },
    { ...bom, clienteId: undefined, novo: { nome: "Zé", whatsapp: "12" } },
  ];
  for (const ruim of ruins) {
    const r = await criarEncaixe(dono, loja.barbeariaId, ruim);
    assert.ok(!r.ok && r.erro === "invalido", JSON.stringify(ruim));
  }
  assert.deepEqual(await linhas("agendamentos", loja.barbeariaId), antes);
});

test("cancelar e marcar falta: só da própria barbearia; falta só de horário que já passou", async () => {
  const passado = await marcar(loja, ana, "2020-01-06T10:00");
  const futuro = await marcar(loja, ana, `${dia}T11:00`);
  const deFora = await marcar(outra, alheio, "2020-01-06T10:00");
  const barbearia = { id: loja.barbeariaId, deslocamentoDias: 0 };

  for (const id of [deFora, "abc", null, 7]) {
    assert.equal((await registrarFalta(dono, barbearia, id)).ok, false, String(id));
    assert.equal((await cancelarHorario(dono, loja.barbeariaId, id)).ok, false, String(id));
  }
  assert.equal(await situacao(deFora), "marcado");

  assert.deepEqual(await registrarFalta(dono, barbearia, futuro), { ok: false, mensagem: "Esse horário ainda não passou." });
  assert.equal(await situacao(futuro), "marcado");
  assert.deepEqual(await registrarFalta(dono, barbearia, passado), { ok: true });
  assert.equal(await situacao(passado), "faltou");
  assert.equal((await cancelarHorario(dono, loja.barbeariaId, passado)).ok, false);

  assert.deepEqual(await cancelarHorario(dono, loja.barbeariaId, futuro), { ok: true });
  assert.equal(await situacao(futuro), "cancelado");
});

test("remover bloqueio: só da própria barbearia, com mensagem para id que não existe", async () => {
  const novo = async (l: Loja) => {
    const r = await db
      .from("bloqueios")
      .insert({ barbearia_id: l.barbeariaId, inicio: "2030-05-06T12:00:00-03:00", fim: "2030-05-06T13:00:00-03:00" })
      .select("id")
      .single();
    assert.equal(r.error, null);
    return r.data!.id as string;
  };
  const meu = await novo(loja);
  const deFora = await novo(outra);
  const existe = async (id: string) => (await db.from("bloqueios").select("id").eq("id", id)).data!.length === 1;
  const recusa = { ok: false, mensagem: "Bloqueio não encontrado." };

  for (const id of [deFora, "abc", "", null, 7, [meu]])
    assert.deepEqual(await apagarBloqueio(dono, loja.barbeariaId, id), recusa, String(id));
  // nem dizendo que é da outra barbearia: a RLS não deixa
  assert.deepEqual(await apagarBloqueio(dono, outra.barbeariaId, deFora), recusa);
  assert.ok((await existe(deFora)) && (await existe(meu)));

  assert.deepEqual(await apagarBloqueio(dono, loja.barbeariaId, meu), { ok: true });
  assert.equal(await existe(meu), false);
  assert.deepEqual(await apagarBloqueio(dono, loja.barbeariaId, meu), recusa);
});

test("encaixar no minuto atual da demo vale; para o site e o agente, já passou", async () => {
  const pedido = { barbeariaId: loja.barbeariaId, barbeiroId: loja.barbeiroIds[0], servicoIds: [loja.servicoIds.corte] };
  /** Repete se o minuto virar no meio do pedido. */
  async function noMinuto<T>(acao: (agora: string) => Promise<T>): Promise<T> {
    for (;;) {
      const agora = agoraDemo(0);
      const r = await acao(agora);
      if (agoraDemo(0) === agora) return r;
    }
  }
  for (const origem of ["cliente", "agente"] as const) {
    const r = await noMinuto((inicio) => agendar(db, { ...pedido, inicio, cliente: { id: ana }, origem, foraDaGrade: true }));
    assert.equal(!r.ok && r.mensagem, "Esse horário já passou.", origem);
  }
  const atrasado = new Date(Date.parse(`${agoraDemo(0)}:00-03:00`) - 60_000).toISOString();
  const passado = await criarEncaixe(dono, loja.barbeariaId, { ...pedido, clienteId: ana, inicio: doBanco(atrasado) });
  assert.equal(!passado.ok && passado.mensagem, "Esse horário já passou.");

  let inicio = "";
  const r = await criarEncaixe(dono, loja.barbeariaId, { ...pedido, clienteId: ana, inicio: (inicio = agoraDemo(0)) });
  // se o minuto virou entre ler o relógio e gravar, a recusa é legítima
  if (inicio === agoraDemo(0)) assert.equal(r.ok, true, JSON.stringify(r));
});

test("encaixar como cliente novo um número já cadastrado usa o cadastro, sem trocar o nome", async () => {
  const base = { barbeiroId: loja.barbeiroIds[1], servicoIds: [loja.servicoIds.corte] };
  const cliente = async (id: string) => (await db.from("clientes").select("nome").eq("id", id).single()).data!.nome;
  const encaixar = async (hora: string, novo: { nome: string; whatsapp: string }) => {
    const r = await criarEncaixe(dono, loja.barbeariaId, { ...base, novo, inicio: `${dia}T${hora}` });
    assert.ok(r.ok, JSON.stringify(r));
    return (await db.from("agendamentos").select("cliente_id").eq("id", r.agendamento.id).single()).data!.cliente_id;
  };
  assert.equal(await encaixar("10:00", { nome: "Outra pessoa", whatsapp: "33911110001" }), ana);
  assert.equal(await encaixar("10:30", { nome: "ana souza", whatsapp: "(33) 9 1111-0001" }), ana);
  assert.equal(await cliente(ana), "Ana Souza");

  // cadastro sem nome: o nome digitado entra
  const [semNome] = await criarClientes(db, loja.barbeariaId, ["33966660000"]);
  assert.equal((await db.from("clientes").update({ nome: "" }).eq("id", semNome)).error, null);
  assert.equal(await encaixar("11:30", { nome: "Davi", whatsapp: "33966660000" }), semNome);
  assert.equal(await cliente(semNome), "Davi");
});
