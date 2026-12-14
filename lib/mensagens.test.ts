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
});
test("pedido para parar: palavra curta só vale como mensagem inteira", () => {
  for (const t of ["sair", "PARE!", "Parar, por favor.", "por favor, pare", "Stop.", "Sáir"]) assert.equal(pediuParar(t), true, t);
  for (const t of ["vou sair às 18h, tem horário?", "vou sair do trabalho e passo aí", "pare aí que eu já chego", "o bus stop fica onde?"])
    assert.equal(pediuParar(t), false, t);
  assert.equal(pediuParar("não quero mais o das 10h, tem outro?"), false);
});
test("pedido para parar: a frase explícita vale no meio do texto", () => {
  for (const t of ["oi, não quero mais receber isso", "cara, para de mandar mensagem", "Por favor parem de me enviar", "quero parar de receber"])
    assert.equal(pediuParar(t), true, t);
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
test("pedido para parar: os jeitos comuns de pedir", () => {
  for (const t of [
    "não quero mais mensagens", "não quero mais essas mensagens", "não quero mais mensagem", "pode parar", "quero sair da lista",
    "não me mande mais mensagem", "não me manda mais", "não me enviem mais nada", "parar obrigado", "PARAR PFV", "pare, obrigada",
  ])
    assert.equal(pediuParar(t), true, t);
  for (const t of ["vou sair às 18h, tem horário?", "pode parar na porta?", "obrigado", "me manda mais um horário"])
    assert.equal(pediuParar(t), false, t);
});
test("pedido para parar: \"mais tarde\" e \"mais cedo\" são sobre o horário", () => {
  for (const t of ["não me manda mais tarde, pode ser 10h?", "não me manda mais cedo, saio às 11h", "nao me envie mais tarde que 18h"])
    assert.equal(pediuParar(t), false, t);
  for (const t of ["não me manda mais", "não me mande mais. Mais tarde eu vejo", "não me manda mais nada"]) assert.equal(pediuParar(t), true, t);
});
