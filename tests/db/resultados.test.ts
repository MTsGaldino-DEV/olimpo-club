// Resultado das automações com a sessão do dono (vale a RLS). O "agora" é fixo, em 2030.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { paraBanco } from "../../lib/relogio.ts";
import { funil, resumo } from "../../lib/resultados.ts";
import { comparecimento, dadosResultados, inicioDoPeriodo, lerPeriodo, quemVoltou, recorte } from "../../lib/servidor/resultados.ts";
import type { TipoAutomacao } from "../../lib/tipos.ts";
import { admin, criarBarbeariaTeste, publico } from "./ajuda.ts";

type Loja = Awaited<ReturnType<typeof criarBarbeariaTeste>>;
const db = admin();
const senha = "senha-de-teste-123";
const agora = "2030-06-15T12:00";
const usuarios: string[] = [];
const lojas: Loja[] = [];

let loja: Loja;
let outra: Loja;
let dono: SupabaseClient;
const seq: Record<string, string> = {};

after(async () => {
  for (const l of lojas) await l.limpar();
  for (const u of usuarios) await db.auth.admin.deleteUser(u);
});

async function gravar(tabela: string, linha: object): Promise<string> {
  const r = await db.from(tabela).insert(linha).select("id").single();
  assert.equal(r.error, null, `${tabela}: ${r.error?.message}`);
  return r.data!.id as string;
}

const barbearia = () => ({ id: loja.barbeariaId, retornoDias: 7 });
const automacoes = new Map<string, string>();
let numero = 0;

async function cliente(nome: string) {
  const whatsapp = `3394444${String(++numero).padStart(4, "0")}`;
  const id = await gravar("clientes", { barbearia_id: loja.barbeariaId, nome, whatsapp, criado_em: paraBanco("2029-01-01T10:00") });
  const conversa = await gravar("conversas", { barbearia_id: loja.barbeariaId, cliente_id: id, whatsapp });
  return { id, conversa };
}
type Cliente = Awaited<ReturnType<typeof cliente>>;

function agendamento(c: Cliente, criadoEm: string, inicio: string, total: number, status = "marcado") {
  return gravar("agendamentos", {
    barbearia_id: loja.barbeariaId,
    barbeiro_id: loja.barbeiroIds[0],
    cliente_id: c.id,
    inicio: paraBanco(inicio),
    fim: paraBanco(`${inicio.slice(0, 14)}30`),
    servico_ids: [loja.servicoIds.corte],
    total,
    status,
    origem: "cliente",
    criado_em: paraBanco(criadoEm),
  });
}

async function sequencia(
  nome: string,
  tipo: TipoAutomacao,
  c: Cliente,
  envios: { em: string; editada?: boolean; mimo?: string }[],
  o: object = {},
) {
  seq[nome] = await gravar("sequencias", {
    barbearia_id: loja.barbeariaId,
    automacao_id: automacoes.get(tipo),
    cliente_id: c.id,
    passo_feito: envios.length,
    iniciada_em: envios[0].em.slice(0, 10),
    ...o,
  });
  for (const [i, e] of envios.entries())
    await gravar("mensagens", {
      barbearia_id: loja.barbeariaId,
      conversa_id: c.conversa,
      autor: "automacao",
      texto: "Oi",
      em: paraBanco(e.em),
      sequencia_id: seq[nome],
      passo: i + 1,
      editada: !!e.editada,
      mimo: e.mimo ?? null,
    });
}

const resposta = (c: Cliente, em: string) =>
  gravar("mensagens", { barbearia_id: loja.barbeariaId, conversa_id: c.conversa, autor: "cliente", texto: "oi", em: paraBanco(em) });

let a: Cliente;
let marcouA: string;

before(async () => {
  const email = `resultados-${randomUUID().slice(0, 8)}@teste.local`;
  const r = await db.auth.admin.createUser({ email, password: senha, email_confirm: true });
  assert.equal(r.error, null);
  usuarios.push(r.data.user!.id);
  loja = await criarBarbeariaTeste(db, { donoId: r.data.user!.id });
  lojas.push(loja);
  outra = await criarBarbeariaTeste(db);
  lojas.push(outra);
  dono = publico();
  assert.equal((await dono.auth.signInWithPassword({ email, password: senha })).error, null);
  for (const tipo of ["lembrete", "sumido", "aniversario", "plano_vencido"])
    automacoes.set(tipo, await gravar("automacoes", { barbearia_id: loja.barbeariaId, tipo, passos: [] }));

  // A: sumido e aniversário antes do mesmo horário; vale o envio mais recente
  a = await cliente("Ana Souza");
  await agendamento(a, "2030-04-30T09:00", "2030-05-01T10:00", 50);
  await sequencia("sumidoA", "sumido", a, [{ em: "2030-06-01T10:00" }, { em: "2030-06-04T10:00", editada: true, mimo: "pezinho" }]);
  await sequencia("niverA", "aniversario", a, [{ em: "2030-06-03T10:00" }]);
  await resposta(a, "2030-06-04T11:00");
  marcouA = await agendamento(a, "2030-06-05T09:00", "2030-06-07T10:00", 50);

  // B: lembrete, respondeu, faltou e marcou outro (que não é retorno)
  const b = await cliente("Bruno Lima");
  const faltou = await agendamento(b, "2030-06-01T09:00", "2030-06-11T10:00", 50, "faltou");
  await sequencia("lembreteB", "lembrete", b, [{ em: "2030-06-10T10:00" }], { referencia_id: faltou });
  await resposta(b, "2030-06-10T12:00");
  await agendamento(b, "2030-06-11T13:00", "2030-06-20T10:00", 50);

  // C: cobrança paga
  const c = await cliente("Caio Melo");
  const plano = await gravar("planos", {
    barbearia_id: loja.barbeariaId,
    nome: "Mensal",
    preco: 120,
    tipo: "livre",
    servico_ids: [loja.servicoIds.corte],
  });
  const assinatura = await gravar("assinaturas", {
    barbearia_id: loja.barbeariaId,
    cliente_id: c.id,
    plano_id: plano,
    inicio: "2030-05-02",
    vence_em: "2030-07-02",
  });
  await sequencia("planoC", "plano_vencido", c, [{ em: "2030-06-02T10:00" }], {
    referencia_id: assinatura,
    estado: "pago",
    encerrada_em: "2030-06-03",
  });

  // D: chamado em janeiro, só aparece nos 6 meses
  const d = await cliente("Davi Reis");
  await sequencia("sumidoD", "sumido", d, [{ em: "2030-01-10T10:00" }]);
  await agendamento(d, "2030-01-12T09:00", "2030-01-13T10:00", 40);
});

const ids = (r: { sequenciaId: string }[]) => r.map((x) => x.sequenciaId);

test("início de cada período", () => {
  assert.deepEqual(["7d", "mes", "3m", "6m", ["mes"], undefined].map(lerPeriodo), ["7d", "mes", "3m", "mes", "mes", "mes"]);
  assert.equal(inicioDoPeriodo("7d", "2030-06-15"), "2030-06-09");
  assert.equal(inicioDoPeriodo("mes", "2030-06-15"), "2030-06-01");
  assert.equal(inicioDoPeriodo("3m", "2030-06-15"), "2030-03-15");
  assert.equal(inicioDoPeriodo("6m", "2030-06-15"), "2030-01-01");
});

test("todas: um agendamento conta uma vez, lembrete não gera retorno e o plano pago vale o preço", async () => {
  const d = await dadosResultados(dono, barbearia(), null, "mes", agora);
  assert.equal(d.envios.length, 5);
  assert.deepEqual(d.agendou, [
    {
      sequenciaId: seq.sumidoA,
      clienteId: a.id,
      agendamentoId: marcouA,
      passo: 2,
      dias: 0,
      valor: 50,
      em: "2030-06-05T09:00",
    },
  ]);
  assert.deepEqual(ids(d.pagos), [seq.planoC]);
  assert.deepEqual([d.pagos[0].valor, d.pagos[0].dias, d.pagos[0].plano, d.pagos[0].passo], [120, 1, "Mensal", 1]);
  assert.deepEqual([...d.respondidas].sort(), [seq.sumidoA, seq.lembreteB].sort());
  assert.equal(resumo(d.envios, [...d.agendou, ...d.pagos]).faturamento, 170);
  const voltaveis = recorte(d, "sumido", "aniversario");
  assert.deepEqual(funil(voltaveis.envios, voltaveis.respondidas, voltaveis.agendou, voltaveis.ags, agora), {
    enviadas: 2,
    responderam: 1,
    agendaram: 1,
    compareceram: 1,
  });
});

test("uma automação: os mesmos números do recorte de todas", async () => {
  const todas = await dadosResultados(dono, barbearia(), null, "mes", agora);
  for (const tipo of ["lembrete", "sumido", "aniversario", "plano_vencido"] as const)
    assert.deepEqual(await dadosResultados(dono, barbearia(), tipo, "mes", agora), recorte(todas, tipo), tipo);
  assert.deepEqual(recorte(todas, "aniversario").agendou, []); // ficou com o sumido
  assert.deepEqual(recorte(todas, "lembrete").respondidas, [seq.lembreteB]);
});

test("período: 7 dias deixa só o lembrete; 6 meses alcança janeiro", async () => {
  const semana = await dadosResultados(dono, barbearia(), null, "7d", agora);
  assert.deepEqual(ids(semana.envios), [seq.lembreteB]);
  assert.deepEqual([semana.agendou, semana.pagos], [[], []]);
  const seis = await dadosResultados(dono, barbearia(), "sumido", "6m", agora);
  assert.deepEqual(seis.agendou.map((r) => r.valor), [40, 50]);
});

test("comparecimento dos lembrados e quem voltou", async () => {
  const d = await dadosResultados(dono, barbearia(), null, "mes", agora);
  assert.deepEqual(comparecimento(recorte(d, "lembrete").envios, d.ags, agora), {
    lembrados: 1,
    vieram: 0,
    faltaram: 1,
    cancelaram: 0,
    aVir: 0,
  });
  const voltou = await quemVoltou(dono, loja.barbeariaId, d);
  assert.deepEqual(
    voltou.map((v) => [v.nome, v.diasSumido, v.editada, v.mimo, v.com, v.valor]),
    [
      ["Ana Souza", 31, true, "pezinho", "Barbeiro A · Corte", 50],
      ["Caio Melo", null, false, null, "Mensal", 120],
    ],
  );
});

test("outra barbearia não aparece", async () => {
  const d = await dadosResultados(dono, { id: outra.barbeariaId, retornoDias: 7 }, null, "6m", agora);
  assert.deepEqual([d.envios, d.ags], [[], []]);
});

test("passa das 1000 linhas do PostgREST", async () => {
  // cancelados não entram na regra de sobreposição
  const linha = {
    barbearia_id: loja.barbeariaId,
    barbeiro_id: loja.barbeiroIds[1],
    cliente_id: a.id,
    inicio: paraBanco("2030-06-02T10:00"),
    fim: paraBanco("2030-06-02T10:30"),
    servico_ids: [loja.servicoIds.corte],
    total: 1,
    status: "cancelado",
    origem: "painel",
    criado_em: paraBanco("2030-06-02T09:00"),
  };
  assert.equal((await db.from("agendamentos").insert(Array(1100).fill(linha))).error, null);
  const d = await dadosResultados(dono, barbearia(), null, "mes", agora);
  assert.ok(d.ags.length > 1100, String(d.ags.length));
});
