// Conversas e simulador com a sessão do dono (vale a RLS), com o agente manual.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { agenteManual } from "../../lib/agente/manual.ts";
import type { Agente, EntradaAgente } from "../../lib/agente/tipos.ts";
import { AUTOMACOES } from "../../lib/demo/barbearias.ts";
import { addDias } from "../../lib/horarios.ts";
import { FORA_DA_JANELA } from "../../lib/mensagens.ts";
import { hojeDemo, paraBanco } from "../../lib/relogio.ts";
import { rodarAutomacoes } from "../../lib/servidor/automacoes.ts";
import {
  carregarCaixa,
  carregarChat,
  carregarContatos,
  carregarConversa,
  contarPrecisaVoce,
  enviarDaBarbearia,
  moverConversa,
  mudarEstado,
  receberMensagem,
  responderConversa,
  simularCliente,
} from "../../lib/servidor/conversas.ts";
import { simularProximoDia } from "../../lib/servidor/demo.ts";
import { admin, criarBarbeariaTeste, criarClientes, publico } from "./ajuda.ts";

type Loja = Awaited<ReturnType<typeof criarBarbeariaTeste>>;
const db = admin();
const senha = "senha-de-teste-123";
const hoje = hojeDemo(0);
const SEM_AGENTE = "Sem agente: responda pelo painel";
const usuarios: string[] = [];
const [NOVO, SUMIDO, PARA, OUTRO] = ["33955550009", "33955550001", "33955550002", "33955550003"];

let loja: Loja;
let outra: Loja;
let dono: SupabaseClient;
let clientes: string[];
let conversaAlheia: string;

async function inserir(tabela: string, linha: object): Promise<void> {
  assert.equal((await db.from(tabela).insert(linha)).error, null, tabela);
}

async function conversa(whatsapp: string) {
  const r = await db
    .from("conversas")
    .select("id, cliente_id, estado, motivo, ultima_do_cliente")
    .eq("barbearia_id", loja.barbeariaId)
    .eq("whatsapp", whatsapp)
    .single();
  assert.equal(r.error, null);
  return r.data!;
}
async function mensagens(conversaId: string) {
  const r = await db.from("mensagens").select("autor, texto").eq("conversa_id", conversaId).order("em");
  assert.equal(r.error, null);
  return r.data!;
}
async function sequencias(clienteId: string) {
  const r = await db.from("sequencias").select("estado, encerrada_em").eq("cliente_id", clienteId);
  assert.equal(r.error, null);
  return r.data!;
}
async function naoChamar(clienteId: string) {
  const r = await db.from("clientes").select("nao_chamar").eq("id", clienteId).single();
  assert.equal(r.error, null);
  return r.data!.nao_chamar;
}
const receber = (whatsapp: string, texto: string, agente: Agente = agenteManual) =>
  receberMensagem(dono, { barbeariaId: loja.barbeariaId, whatsapp, texto }, agente);

before(async () => {
  const email = `conv-${randomUUID().slice(0, 8)}@teste.local`;
  const r = await db.auth.admin.createUser({ email, password: senha, email_confirm: true });
  assert.equal(r.error, null);
  usuarios.push(r.data.user!.id);
  loja = await criarBarbeariaTeste(db, { donoId: r.data.user!.id });
  outra = await criarBarbeariaTeste(db);
  dono = publico();
  assert.equal((await dono.auth.signInWithPassword({ email, password: senha })).error, null);

  clientes = await criarClientes(db, loja.barbeariaId, [SUMIDO, PARA, OUTRO]);
  // os dois primeiros são sumidos: 4 visitas a cada 21 dias, a última há 40
  for (const [i, cliente_id] of clientes.slice(0, 2).entries())
    for (const n of [103, 82, 61, 40]) {
      const inicio = paraBanco(`${addDias(hoje, -n)}T1${i}:00`);
      await inserir("agendamentos", {
        barbearia_id: loja.barbeariaId, barbeiro_id: loja.barbeiroIds[0], cliente_id, inicio,
        fim: new Date(Date.parse(inicio) + 30 * 60_000).toISOString(),
        servico_ids: [loja.servicoIds.corte], total: 50, origem: "cliente", criado_em: inicio,
      });
    }
  const def = AUTOMACOES.find((a) => a.tipo === "sumido")!;
  // horário de envio que ainda não chegou: a resposta não pode ficar antes da pergunta
  await inserir("automacoes", {
    barbearia_id: loja.barbeariaId, tipo: "sumido", modo: "automatico",
    config: { ...def.config, horarioEnvio: "23:59" }, passos: def.passos,
  });
  assert.equal((await rodarAutomacoes(dono, loja.barbeariaId)).enviadas, 2);

  const alheia = await db.from("conversas").insert({ barbearia_id: outra.barbeariaId, whatsapp: NOVO }).select("id").single();
  assert.equal(alheia.error, null);
  conversaAlheia = alheia.data!.id;
});

after(async () => {
  await loja?.limpar();
  await outra?.limpar();
  for (const u of usuarios) await db.auth.admin.deleteUser(u);
});

test("número novo cria conversa sem cliente, que fica esperando o dono", async () => {
  const { conversaId } = await receber("+55 (33) 9 5555-0009", "Tem horário hoje?");
  const c = await conversa(NOVO);
  assert.deepEqual([c.id, c.cliente_id, c.estado, c.motivo], [conversaId, null, "precisa_voce", SEM_AGENTE]);
  assert.ok(c.ultima_do_cliente);
  assert.deepEqual(await mensagens(conversaId), [{ autor: "cliente", texto: "Tem horário hoje?" }]);
});

test("resposta de quem está na sequência: respondeu, depois da mensagem da automação", async () => {
  const { conversaId } = await receber(SUMIDO, "Para quando tem horário?");
  assert.deepEqual(await sequencias(clientes[0]), [{ estado: "respondeu", encerrada_em: null }]);
  assert.deepEqual(await naoChamar(clientes[0]), []);
  assert.equal((await conversa(SUMIDO)).cliente_id, clientes[0]);
  assert.deepEqual((await mensagens(conversaId)).map((m) => m.autor), ["automacao", "cliente"]);
});

test("PARAR: a sequência para e o cliente não entra de novo", async () => {
  await receber(PARA, "PARAR");
  assert.deepEqual(await sequencias(clientes[1]), [{ estado: "parou", encerrada_em: hoje }]);
  assert.deepEqual(await naoChamar(clientes[1]), ["sumido"]);
  await rodarAutomacoes(dono, loja.barbeariaId);
  assert.equal((await sequencias(clientes[1])).length, 1);
});

test("com a janela aberta a barbearia responde; dois dias depois, não", async () => {
  const { id } = await conversa(SUMIDO);
  const enviar = (texto: string) => enviarDaBarbearia(dono, { conversaId: id, texto, autor: "barbearia" });
  assert.deepEqual(await enviar("Amanhã às 10 pode ser?"), { ok: true });
  assert.deepEqual((await mensagens(id)).at(-1), { autor: "barbearia", texto: "Amanhã às 10 pode ser?" });
  assert.equal((await enviar("   ")).ok, false);

  await simularProximoDia(dono, loja.barbeariaId);
  await simularProximoDia(dono, loja.barbeariaId);
  const antes = await mensagens(id);
  assert.deepEqual(await enviar("Ainda quer?"), {
    ok: false,
    mensagem: "Fora da janela de 24 horas. No WhatsApp oficial, só dá para mandar um modelo aprovado.",
  });
  assert.equal(FORA_DA_JANELA, "Fora da janela de 24 horas. No WhatsApp oficial, só dá para mandar um modelo aprovado.");
  assert.deepEqual(await mensagens(id), antes);
});

test("o agente só é chamado em 'agente'; fechada reabre pedindo o dono", async () => {
  const chamadas: EntradaAgente[] = [];
  const espia: Agente = {
    async responder(e) {
      chamadas.push(e);
    },
  };
  const { conversaId } = await receber(OUTRO, "Oi", espia);
  assert.deepEqual(chamadas.map((c) => [c.barbeariaId, c.conversaId]), [[loja.barbeariaId, conversaId]]);
  assert.match(chamadas[0].agora, /^\d{4}-\d\d-\d\dT\d\d:\d\d$/);

  await mudarEstado(dono, conversaId, "dono");
  await receber(OUTRO, "Alguém aí?", espia);
  assert.equal((await conversa(OUTRO)).estado, "dono");
  assert.deepEqual((await mensagens(conversaId)).map((m) => m.texto), ["Oi", "Alguém aí?"]);

  await mudarEstado(dono, conversaId, "precisa_voce", "Pediu uma pessoa");
  await receber(OUTRO, "?", espia);
  const parada = await conversa(OUTRO);
  assert.deepEqual([parada.estado, parada.motivo], ["precisa_voce", "Pediu uma pessoa"]);

  await mudarEstado(dono, conversaId, "fechada");
  await receber(OUTRO, "Voltei", espia);
  const reaberta = await conversa(OUTRO);
  assert.deepEqual([reaberta.estado, reaberta.motivo], ["precisa_voce", "Voltou a escrever"]);
  assert.equal(chamadas.length, 1);
});

test("agente que falha não deixa a conversa sem dono", async (t) => {
  t.mock.method(console, "error", () => {});
  const { conversaId } = await receber("33955550008", "Oi", {
    async responder() {
      throw new Error("provedor fora do ar");
    },
  });
  const c = await conversa("33955550008");
  assert.deepEqual([c.estado, c.motivo], ["precisa_voce", "O agente falhou: responda pelo painel"]);
  assert.equal((await mensagens(conversaId)).length, 1);
});

test("painel: confere tipo e posse; quem responde assume a conversa", async () => {
  await receber(NOVO, "E aí?");
  const { id } = await conversa(NOVO);
  const b = loja.barbeariaId;
  for (const pedido of [null, {}, { conversaId: 1, texto: "oi" }, { conversaId: "x", texto: "oi" }, { conversaId: id, texto: 2 }])
    assert.equal((await responderConversa(dono, b, pedido)).ok, false, JSON.stringify(pedido));
  // nem com o cliente admin, que ignora a RLS
  assert.equal((await responderConversa(db, b, { conversaId: conversaAlheia, texto: "oi" })).ok, false);
  assert.equal((await moverConversa(db, b, conversaAlheia, "fechada")).ok, false);
  assert.equal((await moverConversa(dono, b, id, "precisa_voce")).ok, false);
  assert.equal((await moverConversa(dono, b, id, {})).ok, false);
  assert.equal(await carregarConversa(db, b, conversaAlheia), null);
  assert.equal(await carregarConversa(dono, b, "x"), null);
  assert.deepEqual(await mensagens(conversaAlheia), []);

  assert.deepEqual(await responderConversa(dono, b, { conversaId: id, texto: " Opa " }), { ok: true });
  const c = await conversa(NOVO);
  assert.deepEqual([c.estado, c.motivo], ["dono", null]);
  assert.equal((await mensagens(id)).at(-1)!.texto, "Opa");
  assert.deepEqual(await moverConversa(dono, b, id, "agente"), { ok: true });
  assert.equal((await conversa(NOVO)).estado, "agente");
});

test("simulador: confere o que foi digitado", async () => {
  const b = loja.barbeariaId;
  for (const pedido of [null, { whatsapp: "3395", texto: "oi" }, { whatsapp: NOVO, texto: "  " }, { whatsapp: NOVO, texto: "a".repeat(1001) }, { whatsapp: 1, texto: "oi" }])
    assert.equal((await simularCliente(dono, b, pedido)).ok, false, JSON.stringify(pedido));
  await assert.rejects(simularCliente(dono, outra.barbeariaId, { whatsapp: NOVO, texto: "oi" }));
  assert.deepEqual(await simularCliente(dono, b, { whatsapp: "(33) 9 5555-0007", texto: "Oi" }), { ok: true });
  assert.equal((await conversa("33955550007")).estado, "precisa_voce");
});

test("caixa, conversa, contatos e contador", async () => {
  const b = loja.barbeariaId;
  const precisa = await carregarCaixa(dono, b, "precisa", 1);
  assert.equal(precisa.total, precisa.itens.length);
  assert.equal(await contarPrecisaVoce(dono, b), precisa.total);
  // a última a receber mensagem vem primeiro
  assert.deepEqual(
    [precisa.itens[0].whatsapp, precisa.itens[0].nome, precisa.itens[0].ultima?.texto],
    ["33955550007", null, "Oi"],
  );
  assert.ok(precisa.itens.every((c) => c.estado === "precisa_voce"));
  // com várias mensagens, a prévia é a última
  assert.equal(precisa.itens.find((c) => c.whatsapp === SUMIDO)!.ultima!.texto, "Amanhã às 10 pode ser?");
  assert.ok((await carregarCaixa(dono, b, "conversando", 1)).itens.some((c) => c.whatsapp === NOVO));
  assert.deepEqual((await carregarCaixa(dono, b, "fechadas", 1)).itens, []);

  const { id } = await conversa(SUMIDO);
  const aberta = (await carregarConversa(dono, b, id))!;
  assert.deepEqual([aberta.nome, aberta.whatsapp, aberta.janela, aberta.temMais], ["Cliente 1", SUMIDO, false, false]);
  assert.deepEqual(aberta.mensagens.map((m) => m.autor), ["automacao", "cliente", "barbearia"]);
  assert.match(aberta.mensagens[0].em, /^\d{4}-\d\d-\d\dT\d\d:\d\d$/);

  const chat = await carregarChat(dono, b, SUMIDO);
  assert.deepEqual([chat.nome, chat.mensagens.length], ["Cliente 1", 3]);
  assert.deepEqual(await carregarChat(dono, b, "33955550006"), { nome: null, mensagens: [], temMais: false });

  const contatos = await carregarContatos(dono, b, "");
  assert.equal(contatos[0].whatsapp, "33955550007");
  assert.equal(new Set(contatos.map((c) => c.whatsapp)).size, contatos.length);
  assert.ok([SUMIDO, PARA, OUTRO, NOVO].every((w) => contatos.some((c) => c.whatsapp === w)));
  assert.deepEqual((await carregarContatos(dono, b, "Cliente 2")).map((c) => c.whatsapp), [PARA]);
});
