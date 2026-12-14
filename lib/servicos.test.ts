import { test } from "node:test";
import assert from "node:assert/strict";
import { alternar, somar, naoCabe, pedidoValido } from "./servicos.ts";
import { S } from "./teste-dados.ts";

test("combo desmarca os itens dele", () => assert.deepEqual(alternar(["corte", "barba", "pezinho"], "combo", S), ["pezinho", "combo"]));
test("item desmarca o combo que o contém", () => assert.deepEqual(alternar(["combo", "pezinho"], "corte", S), ["pezinho", "corte"]));
test("tocar de novo desmarca", () => assert.deepEqual(alternar(["corte"], "corte", S), []));
test("soma", () => assert.deepEqual(somar(["corte", "barba"], S), { min: 60, preco: 95 }));
test("não cabe no horário", () => {
  assert.equal(naoCabe("barbo", ["corte", "barba"], S, 90), true);
  assert.equal(naoCabe("pezinho", ["corte", "barba"], S, 90), false);
  assert.equal(naoCabe("combo", ["corte"], S, 60), false);
});
test("pedido válido", () => {
  assert.equal(pedidoValido(["combo", "corte"], S), false);
  assert.equal(pedidoValido(["x"], S), false);
  assert.equal(pedidoValido([], S), false);
  assert.equal(pedidoValido(["corte", "corte"], S), false);
  assert.equal(pedidoValido(["combo", "pezinho"], S), true);
});
