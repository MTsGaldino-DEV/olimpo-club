// Motor das automações de ponta a ponta, uma barbearia de teste por cenário. O dia avança por
// `simularProximoDia`; os horários de lembrete são relativos ao agora de verdade (deslocamento 0).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { AUTOMACOES } from "../../lib/demo/barbearias.ts";
import { addDias } from "../../lib/horarios.ts";
import { agoraDemo, doBanco, hojeDemo, paraBanco } from "../../lib/relogio.ts";
import { remarcar } from "../../lib/servidor/agendar.ts";
import { camposDoCliente, enviarModelo, rodarAutomacoes } from "../../lib/servidor/automacoes.ts";
import { carregarBarbearia, carregarOcupacao } from "../../lib/servidor/carregar.ts";
import { simularProximoDia } from "../../lib/servidor/demo.ts";
import { pagarAssinatura } from "../../lib/servidor/painel-assinantes.ts";
import type { TipoAutomacao } from "../../lib/tipos.ts";
import { admin, criarBarbeariaTeste } from "./ajuda.ts";

const db = admin();
const hoje = hojeDemo(0);
const dia = (n: number) => addDias(hoje, n);
const daquiA = (horas: number) => new Date(Date.now() + horas * 3600_000).toISOString();
const NADA = { enviadas: 0, paraRevisar: 0, encerradas: 0 };

type Loja = Awaited<ReturnType<typeof criarBarbeariaTeste>>;
const lojas: Loja[] = [];
after(async () => {
  for (const l of lojas) await l.limpar();
});

async function gravar(tabela: string, linha: object): Promise<string> {
  const r = await db.from(tabela).insert(linha).select("id").single();
  assert.equal(r.error, null, tabela);
  return r.data!.id as string;
}
async function mudar(tabela: string, id: string, campos: object) {
  assert.equal((await db.from(tabela).update(campos).eq("id", id)).error, null, tabela);
}

async function novaLoja() {
  const loja = await criarBarbeariaTeste(db);
  lojas.push(loja);
  return loja;
}

/** Os modelos de verdade, com o mimo da casa no lugar da marca. */
function automacao(loja: Loja, tipo: TipoAutomacao, o: object = {}) {
  const def = AUTOMACOES.find((a) => a.tipo === tipo)!;
  const passos = def.passos.map((p) => ("mimo" in p && p.mimo ? { ...p, mimo: "pezinho grátis" } : p));
  return gravar("automacoes", { barbearia_id: loja.barbeariaId, tipo, modo: "automatico", config: def.config, passos, ...o });
}

let numero = 0;
function cliente(loja: Loja, o: object = {}) {
  numero++;
  return gravar("clientes", {
    barbearia_id: loja.barbeariaId,
    nome: "Fulano de Tal",
    whatsapp: `3392222${String(numero).padStart(4, "0")}`,
    criado_em: "2020-01-01T10:00:00-03:00",
    ...o,
  });
}

function agendamento(loja: Loja, clienteId: string, inicio: string, o: { barbeiro?: number; status?: string; id?: string } = {}) {
  return {
    ...(o.id && { id: o.id }),
    barbearia_id: loja.barbeariaId,
    barbeiro_id: loja.barbeiroIds[o.barbeiro ?? 0],
    cliente_id: clienteId,
    inicio,
    fim: new Date(Date.parse(inicio) + 30 * 60_000).toISOString(),
    servico_ids: [loja.servicoIds.corte],
    total: 50,
    origem: "cliente",
    status: o.status ?? "marcado",
    criado_em: "2020-01-01T10:00:00-03:00",
  };
}

/** 4 visitas a cada 21 dias, a última há 40: limite de 32 dias, sumido há 8. */
async function sumido(loja: Loja, o: { hora?: string; cliente?: object } = {}) {
  const id = await cliente(loja, o.cliente);
  for (const n of [103, 82, 61, 40])
    await gravar("agendamentos", agendamento(loja, id, paraBanco(`${dia(-n)}T${o.hora ?? "10:00"}`)));
  return id;
}

async function sequencias(loja: Loja, clienteId?: string) {
  let q = db.from("sequencias").select("*").eq("barbearia_id", loja.barbeariaId).order("iniciada_em").order("id");
  if (clienteId) q = q.eq("cliente_id", clienteId);
  const r = await q;
  assert.equal(r.error, null);
  return r.data!;
}
async function mensagens(loja: Loja) {
  const r = await db.from("mensagens").select("*").eq("barbearia_id", loja.barbeariaId).order("em").order("passo");
  assert.equal(r.error, null);
  return r.data!;
}
const avancar = async (loja: Loja, vezes: number) => {
  for (let i = 0; i < vezes; i++) await simularProximoDia(db, loja.barbeariaId);
};

test("sumido: 0, +3, +7, encerra sem resposta, pausa de 60 dias; semi e envio programado", async () => {
  const loja = await novaLoja();
  const automacaoId = await automacao(loja, "sumido");
  const id = await sumido(loja);
  const assinante = await sumido(loja, { hora: "11:00" });
  const plano = await gravar("planos", {
    barbearia_id: loja.barbeariaId, nome: "Clube", preco: 100, tipo: "livre", servico_ids: [loja.servicoIds.corte],
  });
  await gravar("assinaturas", {
    barbearia_id: loja.barbeariaId, cliente_id: assinante, plano_id: plano, inicio: hoje, vence_em: dia(400),
  });

  const barbearia = (await carregarBarbearia(db, { id: loja.barbeariaId }))!;
  const campos = await camposDoCliente(db, barbearia, id, `${hoje}T09:00`);
  assert.equal(campos.nome, "Fulano");
  assert.equal(campos.barbeiro, "Barbeiro A");
  assert.equal(campos.ultimo_servico, "Corte");
  assert.equal(campos.dias_sem_vir, "40");
  assert.equal(campos.link, `demo.olimpo.club/${loja.slug}`);
  assert.match(campos.horario_1, /^(dom|seg|ter|qua|qui|sex|sáb) \d\d:\d\d$/);
  assert.notEqual(campos.horario_2, campos.horario_1);

  assert.deepEqual(await rodarAutomacoes(db, loja.barbeariaId), { ...NADA, enviadas: 1 });
  let [seq] = await sequencias(loja);
  assert.deepEqual([seq.cliente_id, seq.estado, seq.passo_feito, seq.iniciada_em, seq.ultimo_envio], [id, "na_sequencia", 1, hoje, hoje]);
  let msgs = await mensagens(loja);
  assert.equal(msgs.length, 1);
  assert.deepEqual([msgs[0].autor, msgs[0].passo, msgs[0].sequencia_id], ["automacao", 1, seq.id]);
  // às 10:00, ou antes disso se o agora da demo ainda não chegou lá
  const em = doBanco(msgs[0].em);
  assert.ok(em.startsWith(hoje) && em <= `${hoje}T10:00`, em);

  await avancar(loja, 2);
  assert.equal((await mensagens(loja)).length, 1);
  await avancar(loja, 1);
  msgs = await mensagens(loja);
  assert.deepEqual([msgs.length, msgs[1].passo], [2, 2]);
  assert.equal(msgs[1].texto.match(/(dom|seg|ter|qua|qui|sex|sáb) \d\d:\d\d/g)?.length, 2, msgs[1].texto);

  await avancar(loja, 7);
  msgs = await mensagens(loja);
  assert.deepEqual([msgs.length, msgs[2].passo, msgs[2].mimo], [3, 3, "pezinho grátis"]);
  assert.ok(msgs[2].texto.includes("pezinho grátis") && !msgs[2].texto.includes("{"), msgs[2].texto);

  assert.deepEqual(await rodarAutomacoes(db, loja.barbeariaId), NADA);
  assert.equal((await mensagens(loja)).length, 3);

  await avancar(loja, 7);
  [seq] = await sequencias(loja);
  assert.deepEqual([seq.estado, seq.encerrada_em], ["sem_resposta", dia(17)]);

  await mudar("automacoes", automacaoId, { modo: "semi" });
  await avancar(loja, 59);
  assert.equal((await sequencias(loja)).length, 1);
  await avancar(loja, 1);
  let todas = await sequencias(loja);
  assert.equal(todas.length, 2);
  const nova = todas[1];
  assert.deepEqual([nova.estado, nova.passo_feito, nova.iniciada_em], ["na_sequencia", 0, dia(77)]);
  assert.deepEqual(
    [nova.rascunho.passo, nova.rascunho.mimo, nova.rascunho.editada, nova.rascunho.programadoPara],
    [1, null, false, null],
  );
  assert.equal((await mensagens(loja)).length, 3);
  assert.deepEqual(await rodarAutomacoes(db, loja.barbeariaId), NADA); // o rascunho não é refeito

  // programado para o futuro espera; na hora, sai o texto do rascunho
  const rascunho = { ...nova.rascunho, texto: "Texto do dono", editada: true };
  await mudar("sequencias", nova.id, { rascunho: { ...rascunho, programadoPara: `${dia(90)}T10:00` } });
  assert.deepEqual(await rodarAutomacoes(db, loja.barbeariaId), NADA);
  await mudar("sequencias", nova.id, { rascunho: { ...rascunho, programadoPara: `${dia(77)}T00:00` } });
  assert.deepEqual(await rodarAutomacoes(db, loja.barbeariaId), { ...NADA, enviadas: 1 });
  msgs = await mensagens(loja);
  assert.deepEqual([msgs.length, msgs[3].texto, msgs[3].editada], [4, "Texto do dono", true]);
  todas = await sequencias(loja);
  assert.deepEqual([todas[1].passo_feito, todas[1].rascunho], [1, null]);

  assert.deepEqual(await sequencias(loja, assinante), []); // naoChamarAssinantes
  const conversas = await db.from("conversas").select("cliente_id").eq("barbearia_id", loja.barbeariaId);
  assert.deepEqual(conversas.data, [{ cliente_id: id }]);
});

test("lembrete: só quem aceita; horário cancelado encerra a sequência e não lembra", async () => {
  const loja = await novaLoja();
  await automacao(loja, "lembrete");
  const [a, b, c, d] = [await cliente(loja), await cliente(loja, { lembretes: false }), await cliente(loja), await cliente(loja)];
  const agA = await gravar("agendamentos", agendamento(loja, a, daquiA(23)));
  await gravar("agendamentos", agendamento(loja, b, daquiA(23), { barbeiro: 1 }));
  await gravar("agendamentos", agendamento(loja, c, daquiA(21), { status: "cancelado" }));
  const agD = await gravar("agendamentos", agendamento(loja, d, daquiA(20), { barbeiro: 1 }));

  assert.deepEqual(await rodarAutomacoes(db, loja.barbeariaId), { ...NADA, enviadas: 2 });
  const msgs = await mensagens(loja);
  assert.deepEqual(msgs.map((m) => m.passo), [1, 1]);
  assert.ok(msgs.every((m) => m.texto.includes("Corte") && !m.texto.includes("{")), msgs[0].texto);
  assert.deepEqual([...(await sequencias(loja)).map((s) => s.referencia_id)].sort(), [agA, agD].sort());
  assert.deepEqual(await rodarAutomacoes(db, loja.barbeariaId), NADA);

  // a uma hora dos dois: A cancelou, D segue marcado
  const perto = (horas: number) => ({ inicio: daquiA(horas), fim: daquiA(horas + 0.5) });
  await mudar("agendamentos", agA, { ...perto(1), status: "cancelado" });
  await mudar("agendamentos", agD, perto(1));
  assert.deepEqual(await rodarAutomacoes(db, loja.barbeariaId), { ...NADA, enviadas: 1, encerradas: 1 });
  assert.equal((await mensagens(loja)).length, 3);
  const [seqA] = await sequencias(loja, a);
  assert.deepEqual([seqA.estado, seqA.encerrada_em, seqA.passo_feito], ["encerrada", hoje, 1]);
  assert.equal((await sequencias(loja, d))[0].passo_feito, 2);
});

test("plano vencido: uma cobrança por vencimento; pago ou cancelado para até quem respondeu", async () => {
  const loja = await novaLoja();
  await automacao(loja, "plano_vencido");
  const plano = await gravar("planos", {
    barbearia_id: loja.barbeariaId, nome: "Clube", preco: 99.9, tipo: "livre", servico_ids: [loja.servicoIds.corte],
  });
  const assinar = async (o: object = {}) => {
    const clienteId = await cliente(loja, o);
    const assinaturaId = await gravar("assinaturas", {
      barbearia_id: loja.barbeariaId, cliente_id: clienteId, plano_id: plano, inicio: dia(-31), vence_em: dia(-1),
    });
    return { clienteId, assinaturaId };
  };
  const [a, b, c, parou] = [await assinar(), await assinar(), await assinar(), await assinar({ nao_chamar: ["plano_vencido"] })];
  const da = async (x: { clienteId: string }) => sequencias(loja, x.clienteId);

  assert.deepEqual(await rodarAutomacoes(db, loja.barbeariaId), { ...NADA, enviadas: 3 });
  assert.deepEqual(await da(parou), []);
  const [msg] = await mensagens(loja);
  const vencimento = `${dia(-1).slice(8)}/${dia(-1).slice(5, 7)}`;
  for (const trecho of ["Clube", "99,90", vencimento, "Pix ou dinheiro na barbearia"])
    assert.ok(msg.texto.includes(trecho), msg.texto);
  assert.equal((await da(a))[0].referencia_id, a.assinaturaId);

  for (const x of [a, b]) await mudar("sequencias", (await da(x))[0].id, { estado: "respondeu" });
  // pelo painel
  assert.deepEqual(await pagarAssinatura(db, { id: loja.barbeariaId, deslocamentoDias: 0 }, a.assinaturaId), { ok: true });
  assert.deepEqual([(await da(a))[0].estado, (await da(a))[0].encerrada_em], ["pago", hoje]);
  // por fora do painel: o motor percebe
  await mudar("assinaturas", b.assinaturaId, { situacao: "cancelada" });
  // sem resposta: o mesmo vencimento não é cobrado de novo
  await mudar("sequencias", (await da(c))[0].id, { estado: "sem_resposta", encerrada_em: hoje });
  assert.deepEqual(await rodarAutomacoes(db, loja.barbeariaId), { ...NADA, encerradas: 1 });
  assert.equal((await da(b))[0].estado, "encerrada");
  assert.equal((await da(c)).length, 1);

  // vencimento seguinte de quem pagou: cobra de novo
  await mudar("assinaturas", a.assinaturaId, { vence_em: hoje });
  assert.deepEqual(await rodarAutomacoes(db, loja.barbeariaId), { ...NADA, enviadas: 1 });
  assert.deepEqual((await da(a)).map((s) => s.estado).sort(), ["na_sequencia", "pago"]);
  // e pago sem passar pelo painel também para
  await mudar("assinaturas", a.assinaturaId, { vence_em: dia(30) });
  assert.deepEqual(await rodarAutomacoes(db, loja.barbeariaId), { ...NADA, encerradas: 1 });
  assert.deepEqual((await da(a)).map((s) => s.estado), ["pago", "pago"]);
});

test("respondeu sem agendar encerra depois do prazo; automação desligada não envia nem cria", async () => {
  const loja = await novaLoja();
  const automacaoId = await automacao(loja, "sumido");
  const a = await sumido(loja);
  await rodarAutomacoes(db, loja.barbeariaId);
  const [seq] = await sequencias(loja);
  await mudar("sequencias", seq.id, { estado: "respondeu" });

  await avancar(loja, 6);
  assert.equal((await sequencias(loja))[0].encerrada_em, null);
  await avancar(loja, 1);
  const [fechada] = await sequencias(loja);
  assert.deepEqual([fechada.estado, fechada.encerrada_em], ["respondeu", dia(7)]);
  await avancar(loja, 59);
  assert.equal((await sequencias(loja)).length, 1);
  await avancar(loja, 1); // 60 dias depois: pode chamar de novo
  assert.equal((await sequencias(loja)).length, 2);

  await mudar("automacoes", automacaoId, { ligada: false });
  const b = await sumido(loja, { hora: "11:00" });
  const antes = await sequencias(loja, a);
  await avancar(loja, 10);
  assert.deepEqual(await rodarAutomacoes(db, loja.barbeariaId), NADA);
  assert.deepEqual(await sequencias(loja, a), antes);
  assert.deepEqual(await sequencias(loja, b), []);
  assert.equal((await mensagens(loja)).length, 2);
});

test("aniversário: parabéns com mimo e validade, uma vez no ano", async () => {
  const loja = await novaLoja();
  await automacao(loja, "aniversario");
  await cliente(loja, { nascimento: `1992${hoje.slice(4)}` });
  await cliente(loja, { nascimento: `1992${dia(1).slice(4)}` });

  assert.deepEqual(await rodarAutomacoes(db, loja.barbeariaId), { ...NADA, enviadas: 1 });
  const [msg] = await mensagens(loja);
  const validade = `${dia(15).slice(8)}/${dia(15).slice(5, 7)}`;
  assert.ok(msg.texto.includes("pezinho grátis") && msg.texto.includes(validade), msg.texto);
  // mesmo quem já voltou não recebe outro parabéns
  await mudar("sequencias", (await sequencias(loja))[0].id, { estado: "voltou" });
  assert.deepEqual(await rodarAutomacoes(db, loja.barbeariaId), NADA);
  assert.equal((await sequencias(loja)).length, 1);
});

test("histórico com mais de 1000 linhas não é cortado: quem veio há pouco não é sumido", async () => {
  const loja = await novaLoja();
  await automacao(loja, "sumido");
  const id = await sumido(loja);
  const velhos = Array.from({ length: 1000 }, () =>
    agendamento(loja, id, paraBanco(`${dia(-150)}T10:00`), { status: "cancelado", id: `0${randomUUID().slice(1)}` }),
  );
  assert.equal((await db.from("agendamentos").insert(velhos)).error, null);
  // o id põe a visita recente no fim da lista, depois do corte de 1000
  const recente = agendamento(loja, id, paraBanco(`${dia(-2)}T10:00`), { id: `f${randomUUID().slice(1)}` });
  await gravar("agendamentos", recente);
  assert.deepEqual(await rodarAutomacoes(db, loja.barbeariaId), NADA);
  assert.deepEqual(await sequencias(loja), []);
});

async function assinar(loja: Loja, clienteId: string) {
  const plano = await gravar("planos", {
    barbearia_id: loja.barbeariaId, nome: "Clube", preco: 100, tipo: "livre", servico_ids: [loja.servicoIds.corte],
  });
  await gravar("assinaturas", {
    barbearia_id: loja.barbeariaId, cliente_id: clienteId, plano_id: plano, inicio: hoje, vence_em: dia(400),
  });
}

test("quem vira assinante no meio da sequência de sumido para de receber", async () => {
  const loja = await novaLoja();
  const automacaoId = await automacao(loja, "sumido");
  const id = await sumido(loja);
  await rodarAutomacoes(db, loja.barbeariaId);
  await assinar(loja, id);

  // com a opção desligada, segue normalmente
  const config = AUTOMACOES.find((a) => a.tipo === "sumido")!.config;
  await mudar("automacoes", automacaoId, { config: { ...config, naoChamarAssinantes: false } });
  await avancar(loja, 3);
  assert.equal((await mensagens(loja)).length, 2);

  await mudar("automacoes", automacaoId, { config });
  assert.deepEqual(await rodarAutomacoes(db, loja.barbeariaId), { ...NADA, encerradas: 1 });
  await avancar(loja, 7);
  assert.equal((await mensagens(loja)).length, 2);
  const [seq] = await sequencias(loja);
  assert.deepEqual([seq.estado, seq.encerrada_em, seq.rascunho], ["encerrada", dia(3), null]);
});

test("remarcar renova os lembretes: o horário novo recebe os dois de novo", async () => {
  const loja = await novaLoja();
  await mudar("barbearias", loja.barbeariaId, {
    expediente: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [0, 1440]])),
  });
  await automacao(loja, "lembrete");
  const id = await cliente(loja);
  const ag = await gravar("agendamentos", agendamento(loja, id, daquiA(20)));
  await rodarAutomacoes(db, loja.barbeariaId);
  const [primeira] = await sequencias(loja);

  /** Horário da grade (de 30 em 30 min) a partir de daqui a `horas`, em texto local. */
  const naGrade = (horas: number) =>
    doBanco(new Date(Math.ceil((Date.now() + horas * 3600_000) / 1_800_000) * 1_800_000).toISOString());
  const mudarHorario = async (horas: number) => {
    const r = await remarcar(db, { barbeariaId: loja.barbeariaId, agendamentoId: ag, inicio: naGrade(horas) });
    assert.ok(r.ok, JSON.stringify(r));
  };

  await mudarHorario(22);
  assert.deepEqual(await rodarAutomacoes(db, loja.barbeariaId), { ...NADA, enviadas: 1 });
  let todas = await sequencias(loja);
  assert.equal(todas.length, 2);
  const antiga = todas.find((s) => s.id === primeira.id)!;
  assert.deepEqual([antiga.estado, antiga.encerrada_em, antiga.passo_feito], ["encerrada", hoje, 1]);

  // respondeu ao lembrete e remarcou: a resposta fica registrada e o horário novo é lembrado
  const segunda = todas.find((s) => s.id !== primeira.id)!;
  await mudar("sequencias", segunda.id, { estado: "respondeu" });
  await mudarHorario(1);
  assert.deepEqual(await rodarAutomacoes(db, loja.barbeariaId), { ...NADA, enviadas: 1 });
  todas = await sequencias(loja);
  assert.equal(todas.find((s) => s.id === segunda.id)!.estado, "respondeu");
  assert.deepEqual((await mensagens(loja)).map((m) => m.passo).sort(), [1, 1, 2]);
});

test("rascunho não editado é refeito na hora de enviar", async () => {
  const loja = await novaLoja();
  const automacaoId = await automacao(loja, "sumido", { modo: "semi" });
  const um = await sumido(loja);
  const outro = await sumido(loja, { hora: "11:00" });
  await rodarAutomacoes(db, loja.barbeariaId);
  const velho = async (clienteId: string, programadoPara: string | null) => {
    const [s] = await sequencias(loja, clienteId);
    await mudar("sequencias", s.id, { rascunho: { ...s.rascunho, texto: "horário velho", programadoPara } });
  };
  // um agendado pelo dono, o outro esperando quando o modo passa para automático
  await velho(um, `${hoje}T00:00`);
  await velho(outro, null);
  assert.deepEqual(await rodarAutomacoes(db, loja.barbeariaId), { ...NADA, enviadas: 1 });
  await mudar("automacoes", automacaoId, { modo: "automatico" });
  assert.deepEqual(await rodarAutomacoes(db, loja.barbeariaId), { ...NADA, enviadas: 1 });
  const msgs = await mensagens(loja);
  assert.equal(msgs.length, 2);
  assert.ok(msgs.every((m) => m.texto.startsWith("E aí, Fulano!")), msgs.map((m) => m.texto).join(" | "));
});

test("texto com {campo} sobrando não sai: fica para revisar", async () => {
  const loja = await novaLoja();
  await automacao(loja, "sumido", { passos: [{ nome: "Saudade", aposDias: 0, modelo: "Oi {nome}, use {cupom}", mimo: null }] });
  const id = await sumido(loja);

  for (let i = 0; i < 2; i++)
    assert.deepEqual(await rodarAutomacoes(db, loja.barbeariaId), { ...NADA, paraRevisar: 1 });
  assert.deepEqual(await mensagens(loja), []);
  let [seq] = await sequencias(loja);
  assert.deepEqual([seq.passo_feito, seq.rascunho.texto, seq.rascunho.programadoPara], [0, "Oi Fulano, use {cupom}", null]);

  // nem o que o dono editou e agendou: volta para a revisão
  const editado = { ...seq.rascunho, texto: "Oi {nome}", editada: true, programadoPara: `${hoje}T00:00` };
  await mudar("sequencias", seq.id, { rascunho: editado });
  assert.deepEqual(await rodarAutomacoes(db, loja.barbeariaId), { ...NADA, paraRevisar: 1 });
  [seq] = await sequencias(loja);
  assert.deepEqual([seq.rascunho.texto, seq.rascunho.programadoPara], ["Oi {nome}", null]);

  await assert.rejects(
    enviarModelo(db, {
      barbeariaId: loja.barbeariaId, sequenciaId: seq.id, clienteId: id,
      passo: 1, texto: "Oi {nome}", mimo: null, editada: true, em: `${hoje}T10:00`,
    }),
  );
  assert.deepEqual(await mensagens(loja), []);
});

test("ocupação com mais de 1000 linhas não perde bloqueio: horário tomado não é oferecido", async () => {
  const loja = await novaLoja();
  const bloqueio = (barbeiro: number) => ({
    barbearia_id: loja.barbeariaId,
    barbeiro_id: loja.barbeiroIds[barbeiro],
    inicio: paraBanco(`${dia(1)}T10:00`),
    fim: paraBanco(`${dia(1)}T11:00`),
  });
  assert.equal((await db.from("bloqueios").insert(Array.from({ length: 1000 }, () => bloqueio(1)))).error, null);
  await gravar("bloqueios", bloqueio(0)); // o 1001º: depois do corte
  const ocupados = await carregarOcupacao(db, loja.barbeariaId, hoje, dia(13));
  assert.equal(ocupados.length, 1001);
  assert.ok(ocupados.some((o) => o.barbeiroId === loja.barbeiroIds[0]));
});

test("o envio não fica com hora à frente do agora da demo: a resposta do cliente vem depois", async () => {
  const envio = async (horarioEnvio: string) => {
    const loja = await novaLoja();
    const config = AUTOMACOES.find((a) => a.tipo === "sumido")!.config;
    await automacao(loja, "sumido", { config: { ...config, horarioEnvio } });
    await sumido(loja);
    await rodarAutomacoes(db, loja.barbeariaId);
    return doBanco((await mensagens(loja))[0].em);
  };
  const antes = agoraDemo(0);
  const tarde = await envio("23:59"); // horário que ainda não chegou: vale o agora
  assert.ok(tarde >= antes && tarde <= agoraDemo(0), tarde);
  assert.equal(await envio("00:00"), `${hoje}T00:00`); // já passou: vale o configurado
});

test("agendado: simular o dia envia pela data, sem esperar a hora; rodar sem simular compara a hora", async (t) => {
  // meio-dia: às 23:59 o envio marcado para `hoje` já teria chegado
  t.mock.timers.enable({ apis: ["Date"], now: new Date(paraBanco(`${hoje}T12:00`)) });
  const loja = await novaLoja();
  await automacao(loja, "sumido", { modo: "semi" });
  const um = await sumido(loja);
  const outro = await sumido(loja, { hora: "11:00" });
  await rodarAutomacoes(db, loja.barbeariaId);
  const agendar = async (clienteId: string, programadoPara: string) => {
    const [s] = await sequencias(loja, clienteId);
    await mudar("sequencias", s.id, { rascunho: { ...s.rascunho, programadoPara } });
  };
  await agendar(um, `${hoje}T23:59`);
  await agendar(outro, `${dia(2)}T23:59`);

  assert.deepEqual(await rodarAutomacoes(db, loja.barbeariaId), NADA);
  await avancar(loja, 1);
  assert.equal((await mensagens(loja)).length, 1);
  await avancar(loja, 1);
  const msgs = await mensagens(loja);
  assert.equal(msgs.length, 2);
  // a hora gravada nunca passa do agora da demo
  assert.ok(doBanco(msgs[1].em) <= agoraDemo(2), msgs[1].em);
});
