import assert from "node:assert/strict";
import { test } from "node:test";
import { achado, dados } from "./carregar.ts";

const malformado = { data: null, error: { code: "22P02", message: "invalid input syntax" } };

test("dados: qualquer erro do banco estoura, inclusive id malformado", () => {
  assert.equal(dados({ data: 1, error: null }), 1);
  assert.throws(() => dados(malformado), /invalid input syntax/);
});

test("achado: só o id malformado conta como não achou", () => {
  assert.equal(achado(malformado), null);
  assert.throws(() => achado({ data: null, error: { code: "23505", message: "duplicada" } }), /duplicada/);
});
