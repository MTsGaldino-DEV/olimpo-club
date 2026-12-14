// lib/resultados.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { retornos, funil, porPasso, comparar, porMes, resumo, numerosDoMes, type Envio, type Ag } from "./resultados.ts";

const e = (sequenciaId: string, clienteId: string, passo: number, em: string, editada = false, comMimo = false): Envio =>
  ({ sequenciaId, clienteId, passo, em, editada, comMimo });
const envios = [
  e("s1", "c1", 1, "2026-12-01T10:00"), e("s1", "c1", 2, "2026-12-04T10:00"), e("s1", "c1", 3, "2026-12-11T10:00", true, true),
  e("s2", "c2", 1, "2026-12-01T10:00", true),
  e("s3", "c3", 1, "2026-11-20T10:00"),
];
const ags: Ag[] = [
  { id: "g1", clienteId: "c1", criadoEm: "2026-12-05T15:00", inicio: "2026-12-08T10:00", total: 90, status: "marcado" },
  { id: "g0", clienteId: "c2", criadoEm: "2026-12-03T09:00", inicio: "2026-12-04T10:00", total: 50, status: "cancelado" },
  { id: "g2", clienteId: "c2", criadoEm: "2026-12-09T09:00", inicio: "2026-12-10T10:00", total: 50, status: "marcado" },
  { id: "g3", clienteId: "c3", criadoEm: "2026-11-26T12:00", inicio: "2026-11-28T10:00", total: 50, status: "faltou" },
];
const rets = retornos(envios, ags, 7);

test("retorno até 7 dias depois de uma mensagem", () =>
  assert.deepEqual(rets, [
    { sequenciaId: "s1", clienteId: "c1", agendamentoId: "g1", passo: 2, dias: 1, valor: 90, em: "2026-12-05T15:00" },
    { sequenciaId: "s3", clienteId: "c3", agendamentoId: "g3", passo: 1, dias: 6, valor: 50, em: "2026-11-26T12:00" },
  ]));
test("funil", () => assert.deepEqual(funil(envios, ["s2"], rets, ags, "2026-12-14T12:00"), { enviadas: 3, responderam: 3, agendaram: 2, compareceram: 1 }));
test("por passo", () => assert.deepEqual(porPasso(envios, rets), [
  { passo: 1, de: 3, voltaram: 1 }, { passo: 2, de: 1, voltaram: 1 }, { passo: 3, de: 1, voltaram: 0 },
]));
test("editadas e mimo", () => assert.deepEqual(comparar(envios, rets), {
  editadas: { de: 2, voltaram: 1 }, padrao: { de: 1, voltaram: 1 }, comMimo: { de: 1, voltaram: 1 }, semMimo: { de: 2, voltaram: 1 },
}));
test("por mês", () => assert.deepEqual(porMes(rets, ["2026-11", "2026-12"]), [50, 90]));
test("resumo", () => assert.deepEqual(resumo(envios, rets), { mensagens: 5, clientesAgendaram: 2, faturamento: 140, tempoMedioDias: 3.5 }));
test("números do mês", () => assert.deepEqual(numerosDoMes(ags, "2026-12", "2026-12-14T12:00"), { faturamento: 140, atendimentos: 2, ticketMedio: 70, faltas: 0 }));

test("limites do prazo, mesmo instante e sem retornos", () => {
  const env = [e("a", "c9", 1, "2026-12-01T10:00")];
  const ag = (id: string, criadoEm: string): Ag => ({ id, clienteId: "c9", criadoEm, inicio: "2026-12-20T10:00", total: 40, status: "marcado" });
  assert.equal(retornos(env, [ag("x", "2026-12-08T10:00")], 7).length, 1); // exatamente 7 dias: dentro
  assert.equal(retornos(env, [ag("x", "2026-12-08T10:01")], 7).length, 0); // 1 minuto depois: fora
  assert.equal(retornos(env, [ag("x", "2026-12-01T09:59")], 7).length, 0); // antes do envio: não conta
  assert.equal(retornos(env, [ag("x", "2026-12-01T10:00")], 7)[0].dias, 0); // mesmo instante
  assert.equal(resumo(env, []).tempoMedioDias, null);
  assert.equal(numerosDoMes([], "2026-12", "2026-12-14T12:00").ticketMedio, 0);
});

test("um agendamento é retorno uma vez só, da sequência com o envio mais recente", () => {
  const env = [e("sA", "c9", 1, "2026-12-01T10:00"), e("sB", "c9", 1, "2026-12-03T10:00")];
  const g9: Ag = { id: "g9", clienteId: "c9", criadoEm: "2026-12-04T09:00", inicio: "2026-12-10T10:00", total: 80, status: "marcado" };
  const r = retornos(env, [g9], 7);
  assert.equal(r.length, 1);
  assert.equal(r[0].sequenciaId, "sB");
  assert.equal(resumo(env, r).faturamento, 80);
  // empate no envio: fica a primeira sequência da entrada
  const empate = [e("sA", "c9", 1, "2026-12-03T10:00"), e("sB", "c9", 1, "2026-12-03T10:00")];
  assert.deepEqual(retornos(empate, [g9], 7).map((x) => x.sequenciaId), ["sA"]);
});
