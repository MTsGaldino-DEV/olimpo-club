// Planos e assinantes com a sessão do dono (vale a RLS). Os argumentos podem ser qualquer coisa.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AUTOMACOES } from "../../lib/demo/barbearias.ts";
import { addDias } from "../../lib/horarios.ts";
import { addMeses, agoraDemo, hojeDemo } from "../../lib/relogio.ts";
import { agendar } from "../../lib/servidor/agendar.ts";
import { rodarAutomacoes } from "../../lib/servidor/automacoes.ts";
import { carregarBarbearia } from "../../lib/servidor/carregar.ts";
import {
  carregarAssinantes,
  criarAssinatura,
  encerrarAssinatura,
  gravarPlano,
  pagarAssinatura,
} from "../../lib/servidor/painel-assinantes.ts";
import { carregarAutomacoes, carregarLista } from "../../lib/servidor/painel-clientes.ts";
import { dadosResultados } from "../../lib/servidor/resultados.ts";
import { admin, criarBarbeariaTeste, criarClientes, publico } from "./ajuda.ts";

type Loja = Awaited<ReturnType<typeof criarBarbeariaTeste>>;
const db = admin();
const senha = "senha-de-teste-123";
const hoje = hojeDemo(0);
const usuarios: string[] = [];
let loja: Loja;
let outra: Loja;
let barbearia: { id: string; deslocamentoDias: number };
let clientes: string[];
let alheio: string;
let planoAlheio: string;
let dono: SupabaseClient;

async function unico(r: PromiseLike<{ data: unknown; error: unknown }>): Promise<string> {
  const { data, error } = await r;
  assert.equal(error, null);
  return (data as { id: string }).id;
}

before(async () => {
  const email = `assin-${randomUUID().slice(0, 8)}@teste.local`;
  const r = await db.auth.admin.createUser({ email, password: senha, email_confirm: true });
  assert.equal(r.error, null);
  usuarios.push(r.data.user!.id);
  loja = await criarBarbeariaTeste(db, { donoId: r.data.user!.id });
  outra = await criarBarbeariaTeste(db);
  barbearia = { id: loja.barbeariaId, deslocamentoDias: 0 };
  clientes = await criarClientes(db, loja.barbeariaId, ["33911110001", "33911110002", "33911110003"]);
  [alheio] = await criarClientes(db, outra.barbeariaId, ["33911110001"]);
  planoAlheio = await unico(
    db
      .from("planos")
      .insert({ barbearia_id: outra.barbeariaId, nome: "De fora", preco: 1, tipo: "livre", servico_ids: [outra.servicoIds.corte] })
      .select("id")
      .single(),
  );
  dono = publico();
  assert.equal((await dono.auth.signInWithPassword({ email, password: senha })).error, null);
});

after(async () => {
  await loja?.limpar();
  await outra?.limpar();
  for (const u of usuarios) await db.auth.admin.deleteUser(u);
});

async function linhas(tabela: string, barbeariaId = loja.barbeariaId) {
  const r = await db.from(tabela).select("*").eq("barbearia_id", barbeariaId).order("id");
  assert.equal(r.error, null);
  return r.data!;
}
const assinatura = async (id: string) => (await db.from("assinaturas").select("*").eq("id", id).single()).data!;
const novoPlano = () => ({ nome: "Mensal", preco: 120, tipo: "cortes", cortesMes: 4, servicoIds: [loja.servicoIds.corte] });
const planoId = async () => (await linhas("planos"))[0].id as string;

test("plano: cria, edita e passa a valer como 'à vontade' sem cortes por mês", async () => {
  assert.deepEqual(await gravarPlano(dono, loja.barbeariaId, { ...novoPlano(), nome: "  Mensal " }), { ok: true });
  const [p] = await linhas("planos");
  assert.deepEqual([p.nome, Number(p.preco), p.tipo, p.cortes_mes, p.servico_ids], ["Mensal", 120, "cortes", 4, [loja.servicoIds.corte]]);

  const edicao = { id: p.id, nome: "Clube", preco: 99.9, tipo: "livre", cortesMes: 4, servicoIds: [loja.servicoIds.corte, loja.servicoIds.barba] };
  assert.deepEqual(await gravarPlano(dono, loja.barbeariaId, edicao), { ok: true });
  const depois = await linhas("planos");
  assert.equal(depois.length, 1);
  assert.deepEqual([depois[0].nome, Number(depois[0].preco), depois[0].tipo, depois[0].cortes_mes], ["Clube", 99.9, "livre", null]);
  assert.deepEqual(await gravarPlano(dono, loja.barbeariaId, { ...novoPlano(), id: p.id }), { ok: true });
});

test("plano: recusa valor inválido, combo e id de outra barbearia, sem gravar", async () => {
  const antes = await linhas("planos");
  const deFora = await linhas("planos", outra.barbeariaId);
  const bom = novoPlano();
  const ruins = [
    null,
    "x",
    { ...bom, nome: "   " },
    { ...bom, nome: "x".repeat(61) },
    { ...bom, nome: 1 },
    { ...bom, preco: 0 },
    { ...bom, preco: -1 },
    { ...bom, preco: 0.001 }, // numeric(8,2) gravaria 0,00
    { ...bom, preco: "120" },
    { ...bom, preco: NaN },
    { ...bom, preco: 1e9 },
    { ...bom, tipo: "outro" },
    { ...bom, cortesMes: 0 },
    { ...bom, cortesMes: 2.5 },
    { ...bom, cortesMes: null },
    { ...bom, cortesMes: 32 },
    { ...bom, servicoIds: [] },
    { ...bom, servicoIds: "corte" },
    { ...bom, servicoIds: ["abc"] },
    { ...bom, servicoIds: [randomUUID()] },
    { ...bom, servicoIds: [loja.servicoIds.combo] },
    { ...bom, servicoIds: [loja.servicoIds.corte, outra.servicoIds.corte] },
    { ...bom, servicoIds: [loja.servicoIds.corte, loja.servicoIds.corte] },
    { ...bom, id: planoAlheio },
    { ...bom, id: "abc" },
    { ...bom, id: 1 },
  ];
  for (const ruim of ruins) {
    const r = await gravarPlano(dono, loja.barbeariaId, ruim);
    assert.ok(!r.ok && r.mensagem, JSON.stringify(ruim));
  }
  assert.deepEqual(await linhas("planos"), antes);
  assert.deepEqual(await linhas("planos", outra.barbeariaId), deFora);
});

test("assinatura: vence um mês depois do início, uma ativa por cliente, só da própria barbearia", async () => {
  const plano = await planoId();
  const bom = { clienteId: clientes[0], planoId: plano, inicio: hoje };
  const ruins = [
    null,
    { ...bom, clienteId: alheio },
    { ...bom, clienteId: "abc" },
    { ...bom, clienteId: 1 },
    { ...bom, planoId: planoAlheio },
    { ...bom, planoId: "abc" },
    { ...bom, inicio: addDias(hoje, 1) },
    { ...bom, inicio: addDias(addMeses(hoje, -12), -1) },
    { ...bom, inicio: "2026-13-01" },
    { ...bom, inicio: 20260101 },
  ];
  for (const ruim of ruins) {
    const r = await criarAssinatura(dono, barbearia, ruim);
    assert.ok(!r.ok && r.mensagem, JSON.stringify(ruim));
  }
  assert.deepEqual(await linhas("assinaturas"), []);

  assert.deepEqual(await criarAssinatura(dono, barbearia, bom), { ok: true });
  const [a] = await linhas("assinaturas");
  assert.deepEqual([a.inicio, a.vence_em, a.situacao], [hoje, addMeses(hoje, 1), "ativa"]);
  assert.deepEqual(await criarAssinatura(dono, barbearia, bom), { ok: false, mensagem: "Esse cliente já tem um plano ativo." });
  assert.equal((await linhas("assinaturas")).length, 1);
});

/** Sequência `na_sequencia` (ou no estado pedido) apontando para a assinatura. */
async function sequencia(tipo: "plano_vencido" | "sumido", clienteId: string, referenciaId: string | null, estado = "na_sequencia") {
  const automacao = await unico(
    db
      .from("automacoes")
      .upsert({ barbearia_id: loja.barbeariaId, tipo, passos: [] }, { onConflict: "barbearia_id,tipo" })
      .select("id")
      .single(),
  );
  return unico(
    db
      .from("sequencias")
      .insert({
        barbearia_id: loja.barbeariaId,
        automacao_id: automacao,
        cliente_id: clienteId,
        referencia_id: referenciaId,
        estado,
        iniciada_em: hoje,
        rascunho: { texto: "oi" },
      })
      .select("id")
      .single(),
  );
}
const lerSequencia = async (id: string) =>
  (await db.from("sequencias").select("estado, encerrada_em, rascunho").eq("id", id).single()).data!;

test("marcar como pago: soma um mês ao vencimento e encerra só a cobrança dessa assinatura", async () => {
  const [a] = await linhas("assinaturas");
  assert.equal((await db.from("assinaturas").update({ inicio: "2026-01-31", vence_em: "2026-01-31" }).eq("id", a.id)).error, null);
  const cobranca = await sequencia("plano_vencido", clientes[0], a.id);
  const sumido = await sequencia("sumido", clientes[0], null);
  const outraCobranca = await sequencia("plano_vencido", clientes[1], randomUUID());

  for (const id of ["abc", null, 7, randomUUID(), [a.id]])
    assert.equal((await pagarAssinatura(dono, barbearia, id)).ok, false, String(id));
  assert.equal((await pagarAssinatura(dono, { id: outra.barbeariaId, deslocamentoDias: 0 }, a.id)).ok, false);
  assert.equal((await assinatura(a.id)).vence_em, "2026-01-31");

  assert.deepEqual(await pagarAssinatura(dono, barbearia, a.id), { ok: true });
  assert.equal((await assinatura(a.id)).vence_em, "2026-02-28");
  assert.deepEqual(await lerSequencia(cobranca), { estado: "pago", encerrada_em: hoje, rascunho: null });
  for (const id of [sumido, outraCobranca]) assert.equal((await lerSequencia(id)).estado, "na_sequencia");
});

test("cancelar plano: não volta a cobrar, não aceita pagamento e libera nova assinatura", async () => {
  const [a] = await linhas("assinaturas");
  const cobranca = await sequencia("plano_vencido", clientes[0], a.id);
  assert.equal((await encerrarAssinatura(dono, { id: outra.barbeariaId, deslocamentoDias: 0 }, a.id)).ok, false);
  assert.equal((await encerrarAssinatura(dono, barbearia, "abc")).ok, false);
  assert.deepEqual(await encerrarAssinatura(dono, barbearia, a.id), { ok: true });
  assert.equal((await assinatura(a.id)).situacao, "cancelada");
  assert.deepEqual(await lerSequencia(cobranca), { estado: "encerrada", encerrada_em: hoje, rascunho: null });
  assert.equal((await encerrarAssinatura(dono, barbearia, a.id)).ok, false);
  assert.equal((await pagarAssinatura(dono, barbearia, a.id)).ok, false);
  assert.equal((await assinatura(a.id)).vence_em, a.vence_em);
  assert.deepEqual(await criarAssinatura(dono, barbearia, { clienteId: clientes[0], planoId: a.plano_id, inicio: hoje }), { ok: true });
});

test("lista: uso do ciclo de hoje, situação e vencidos primeiro", async () => {
  const plano = await planoId();
  const inicio = addMeses(hoje, -2);
  assert.deepEqual(await criarAssinatura(dono, barbearia, { clienteId: clientes[1], planoId: plano, inicio }), { ok: true });
  const marcar = async (dia: string, hora: string, o: { status?: string; usou_plano?: boolean } = {}) => {
    const r = await db.from("agendamentos").insert({
      barbearia_id: loja.barbeariaId,
      barbeiro_id: loja.barbeiroIds[0],
      cliente_id: clientes[1],
      inicio: `${dia}T${hora}:00-03:00`,
      fim: new Date(Date.parse(`${dia}T${hora}:00-03:00`) + 30 * 60_000).toISOString(),
      servico_ids: [loja.servicoIds.corte],
      total: 0,
      usou_plano: true,
      origem: "cliente",
      criado_em: "2020-01-01T10:00:00-03:00",
      ...o,
    });
    assert.equal(r.error, null);
  };
  await marcar(hoje, "09:00"); // começo do ciclo de hoje: conta
  await marcar(addDias(hoje, 3), "09:00"); // futuro no mesmo ciclo: conta
  await marcar(hoje, "10:00", { status: "faltou" }); // falta gasta o corte
  await marcar(hoje, "11:00", { status: "cancelado" });
  await marcar(hoje, "12:00", { usou_plano: false });
  await marcar(addDias(hoje, -1), "09:00"); // ciclo anterior
  await marcar(addMeses(hoje, 1), "09:00"); // próximo ciclo

  const lista = await carregarAssinantes(dono, loja.barbeariaId, hoje);
  assert.deepEqual(
    lista.map((a) => [a.cliente, a.plano, a.usados, a.cortesMes, a.situacao]),
    [
      ["Cliente 2", "Mensal", 3, 4, "vencido"],
      ["Cliente 1", "Mensal", 0, 4, "em_dia"],
      ["Cliente 1", "Mensal", 0, 4, "cancelado"],
    ],
  );
  assert.equal(lista[0].venceEm, addMeses(inicio, 1));
  assert.deepEqual(await carregarAssinantes(dono, outra.barbeariaId, hoje), []);
});

test("plano vencido: marcar horário não encerra a cobrança, e pagar depois conta como recuperado", async () => {
  const d = AUTOMACOES.find((a) => a.tipo === "plano_vencido")!;
  const automacao = await db
    .from("automacoes")
    .upsert(
      { barbearia_id: loja.barbeariaId, tipo: "plano_vencido", modo: "automatico", passos: d.passos, config: d.config },
      { onConflict: "barbearia_id,tipo" },
    );
  assert.equal(automacao.error, null);
  const [cliente] = await criarClientes(db, loja.barbeariaId, ["33955550001"]);
  const assinaturaId = await unico(
    db
      .from("assinaturas")
      .insert({ barbearia_id: loja.barbeariaId, cliente_id: cliente, plano_id: await planoId(), inicio: addMeses(hoje, -2), vence_em: addDias(hoje, -1) })
      .select("id")
      .single(),
  );
  const daCliente = async () =>
    (await db.from("sequencias").select("estado, passo_feito").eq("cliente_id", cliente)).data;

  await rodarAutomacoes(dono, loja.barbeariaId);
  assert.deepEqual(await daCliente(), [{ estado: "na_sequencia", passo_feito: 1 }]);
  const marcado = await agendar(db, {
    barbeariaId: loja.barbeariaId,
    barbeiroId: loja.barbeiroIds[1],
    inicio: `${addDias(hoje, 9)}T10:00`,
    servicoIds: [loja.servicoIds.corte],
    cliente: { id: cliente },
    origem: "cliente",
  });
  assert.ok(marcado.ok);
  await rodarAutomacoes(dono, loja.barbeariaId);
  assert.deepEqual(await daCliente(), [{ estado: "na_sequencia", passo_feito: 1 }]);
  const b = (await carregarBarbearia(dono, { id: loja.barbeariaId }))!;
  const cobranca = (await carregarAutomacoes(dono, b.id)).find((a) => a.tipo === "plano_vencido")!;
  const lista = await carregarLista(dono, b, cobranca, "sequencia", 1);
  assert.ok(lista.linhas.some((l) => l.clienteId === cliente && l.proximo));

  assert.deepEqual(await pagarAssinatura(dono, barbearia, assinaturaId), { ok: true });
  assert.deepEqual(await daCliente(), [{ estado: "pago", passo_feito: 1 }]);
  const r = await dadosResultados(dono, b, "plano_vencido", "mes", agoraDemo(0));
  assert.deepEqual(r.pagos.map((p) => p.clienteId), [cliente]);
});
