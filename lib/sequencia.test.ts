import { test } from "node:test";
import assert from "node:assert/strict";
import { devido, aoEvento, podeIniciar, lembreteDevido, type Seq, proximoEnvio } from "./sequencia.ts";
import type { Passo, PassoLembrete } from "./tipos.ts";

const p = (nome: string, aposDias: number, mimo: string | null = null): Passo => ({ nome, aposDias, modelo: "", mimo });
const sumido = [p("Saudade", 0), p("Horário na mão", 3), p("Última chamada", 7, "pezinho grátis")];
const s0: Seq = { estado: "na_sequencia", passoFeito: 0, iniciadaEm: "2026-12-01", ultimoEnvio: null };

test("dia 0, +3, +7 e encerra sem resposta 7 dias depois", () => {
  assert.deepEqual(devido(s0, sumido, "2026-12-01", 7), { acao: "enviar", passo: 1 });
  const s1 = { ...s0, passoFeito: 1, ultimoEnvio: "2026-12-01" };
  assert.equal(devido(s1, sumido, "2026-12-03", 7), null);
  assert.deepEqual(devido(s1, sumido, "2026-12-04", 7), { acao: "enviar", passo: 2 });
  const s2 = { ...s1, passoFeito: 2, ultimoEnvio: "2026-12-04" };
  assert.equal(devido(s2, sumido, "2026-12-10", 7), null);
  assert.deepEqual(devido(s2, sumido, "2026-12-11", 7), { acao: "enviar", passo: 3 });
  const s3 = { ...s2, passoFeito: 3, ultimoEnvio: "2026-12-11" };
  assert.equal(devido(s3, sumido, "2026-12-17", 7), null);
  assert.deepEqual(devido(s3, sumido, "2026-12-18", 7), { acao: "encerrar" });
});
test("com atraso, só o próximo passo", () => assert.deepEqual(devido(s0, sumido, "2026-12-30", 7), { acao: "enviar", passo: 1 }));
test("fora da sequência não faz nada", () => assert.equal(devido({ ...s0, estado: "respondeu" }, sumido, "2026-12-30", 7), null));
test("eventos param a sequência", () => {
  assert.equal(aoEvento("na_sequencia", "agendou"), "voltou");
  assert.equal(aoEvento("respondeu", "agendou"), "voltou");
  assert.equal(aoEvento("na_sequencia", "respondeu"), "respondeu");
  assert.equal(aoEvento("na_sequencia", "pediu_parar"), "parou");
  assert.equal(aoEvento("na_sequencia", "pago"), "pago");
  assert.equal(aoEvento("na_sequencia", "cancelou_plano"), "encerrada");
  assert.equal(aoEvento("sem_resposta", "agendou"), "sem_resposta");
  // quem respondeu e depois pagou ou cancelou não fica aberto, senão a próxima cobrança não sai
  assert.equal(aoEvento("respondeu", "pago"), "pago");
  assert.equal(aoEvento("respondeu", "cancelou_plano"), "encerrada");
  // "nunca mais entra": vale também para quem já tinha respondido
  assert.equal(aoEvento("respondeu", "pediu_parar"), "parou");
});
test("pausa de 60 dias depois de sem resposta", () => {
  const ult = { estado: "sem_resposta" as const, encerradaEm: "2026-12-18" };
  assert.equal(podeIniciar(ult, "2027-02-15", 60, false), false);
  assert.equal(podeIniciar(ult, "2027-02-16", 60, false), true);
  assert.equal(podeIniciar(null, "2026-12-18", 60, true), false);
  assert.equal(podeIniciar({ estado: "na_sequencia", encerradaEm: null }, "2027-06-01", 60, false), false);
  assert.equal(podeIniciar({ estado: "voltou", encerradaEm: "2026-12-05" }, "2026-12-06", 60, false), true);
});
test("lembrete: 1 dia e 2 horas antes, pulando o que passou", () => {
  const passos: PassoLembrete[] = [
    { nome: "1 dia antes", antesHoras: 24, modelo: "" },
    { nome: "2 horas antes", antesHoras: 2, modelo: "" },
  ];
  assert.equal(lembreteDevido(0, "2026-12-15T11:00", "2026-12-14T10:59", passos), null);
  assert.equal(lembreteDevido(0, "2026-12-15T11:00", "2026-12-14T11:00", passos), 1);
  assert.equal(lembreteDevido(1, "2026-12-15T11:00", "2026-12-15T08:59", passos), null);
  assert.equal(lembreteDevido(1, "2026-12-15T11:00", "2026-12-15T09:00", passos), 2);
  assert.equal(lembreteDevido(0, "2026-12-15T11:00", "2026-12-15T09:30", passos), 2);
  assert.equal(lembreteDevido(0, "2026-12-15T11:00", "2026-12-15T11:00", passos), null);
});
test("lembrete: antecedência que cruza a meia-noite", () => {
  const passos: PassoLembrete[] = [{ nome: "3 horas antes", antesHoras: 3, modelo: "" }];
  assert.equal(lembreteDevido(0, "2026-12-15T01:00", "2026-12-14T21:59", passos), null);
  assert.equal(lembreteDevido(0, "2026-12-15T01:00", "2026-12-14T22:00", passos), 1);
});

test("próximo envio: conta do último envio e usa o horário de envio", () => {
  const passos = [
    { nome: "1", aposDias: 0, modelo: "a", mimo: null },
    { nome: "2", aposDias: 3, modelo: "b", mimo: null },
  ];
  const s = { passoFeito: 0, iniciadaEm: "2030-05-10", ultimoEnvio: null };
  const agora = "2030-05-10T09:00";
  assert.deepEqual(proximoEnvio(s, passos, "10:00", agora), { passo: 1, quando: "2030-05-10T10:00", devido: true });
  const dois = { ...s, passoFeito: 1, ultimoEnvio: "2030-05-10" };
  assert.deepEqual(proximoEnvio(dois, passos, "10:00", agora), { passo: 2, quando: "2030-05-13T10:00", devido: false });
  // atrasado: sai hoje
  assert.deepEqual(proximoEnvio(dois, passos, "10:00", "2030-05-20T09:00"), { passo: 2, quando: "2030-05-20T10:00", devido: true });
  assert.equal(proximoEnvio({ ...dois, passoFeito: 2 }, passos, "10:00", agora), null);
});

test("próximo envio do lembrete: horas antes do atendimento", () => {
  const passos = [
    { nome: "1", antesHoras: 24, modelo: "a" },
    { nome: "2", antesHoras: 2, modelo: "b" },
  ];
  const s = { passoFeito: 0, iniciadaEm: "2030-05-10", ultimoEnvio: null };
  const inicio = "2030-05-12T15:00";
  assert.deepEqual(proximoEnvio(s, passos, "10:00", "2030-05-10T09:00", inicio), { passo: 1, quando: "2030-05-11T15:00", devido: false });
  assert.deepEqual(proximoEnvio(s, passos, "10:00", "2030-05-12T14:00", inicio), { passo: 2, quando: "2030-05-12T14:00", devido: true });
  assert.equal(proximoEnvio(s, passos, "10:00", inicio, inicio), null);
});
