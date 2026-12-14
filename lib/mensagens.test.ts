import { test } from "node:test";
import assert from "node:assert/strict";
import { preencher, pediuParar, janelaAberta, CAMPOS } from "./mensagens.ts";

test("preenche campos e mantém os desconhecidos", () =>
  assert.equal(
    preencher("E aí, {nome}! O {barbeiro} tem {horario_1}. {xyz}", { nome: "Gustavo", barbeiro: "João", horario_1: "qui 10:00" }),
    "E aí, Gustavo! O João tem qui 10:00. {xyz}",
  ));
test("pedido para parar", () => {
  for (const t of ["PARAR", "pare de mandar", "Sair", "stop", "não quero mais receber", "NÃO QUERO MAIS", "nao quero mais"])
    assert.equal(pediuParar(t), true, t);
  for (const t of ["Para quando tem horário?", "sábado eu paro aí", "parabéns pra mim", "não quero maisena", "sairei"])
    assert.equal(pediuParar(t), false, t);
  assert.equal(pediuParar("vou sair do trabalho às 18h e passo aí"), true); // limite conhecido da regra por palavra
});
test("janela de 24 horas", () => {
  assert.equal(janelaAberta("2026-12-13T10:00", "2026-12-14T09:59"), true);
  assert.equal(janelaAberta("2026-12-13T10:00", "2026-12-14T10:00"), true); // 24 horas exatas: inclusive
  assert.equal(janelaAberta("2026-12-13T10:00", "2026-12-14T10:01"), false);
  assert.equal(janelaAberta("2026-12-31T23:00", "2027-01-01T22:00"), true); // vira o ano
  assert.equal(janelaAberta(null, "2026-12-14T10:00"), false);
});
test("campos de cada modelo", () => {
  assert.deepEqual(CAMPOS.lembrete, ["nome", "barbeiro", "data", "hora", "servicos", "link"]);
  assert.deepEqual(CAMPOS.plano_vencido, ["nome", "plano", "valor", "vencimento", "como_pagar", "link"]);
  assert.deepEqual(CAMPOS.sumido, ["nome", "barbeiro", "ultimo_servico", "dias_sem_vir", "horario_1", "horario_2", "mimo", "validade", "link"]);
  assert.deepEqual(CAMPOS.aniversario, ["nome", "barbeiro", "mimo", "validade", "link"]);
});
test("pedido para parar: espaço especial e acento decomposto", () => {
  assert.equal(pediuParar("não\u00a0quero\u00a0mais"), true); // espaço sem quebra
  assert.equal(pediuParar("nao   quero\tmais"), true);
  assert.equal(pediuParar("na\u0303o quero mais"), true); // "ã" decomposto (NFD)
});
