import assert from "node:assert/strict";
import { test } from "node:test";
import { achado, dados, linkDaBarbearia } from "./carregar.ts";

const malformado = { data: null, error: { code: "22P02", message: "invalid input syntax" } };

test("dados: qualquer erro do banco estoura, inclusive id malformado", () => {
  assert.equal(dados({ data: 1, error: null }), 1);
  assert.throws(() => dados(malformado), /invalid input syntax/);
});

test("achado: só o id malformado conta como não achou", () => {
  assert.equal(achado(malformado), null);
  assert.throws(() => achado({ data: null, error: { code: "23505", message: "duplicada" } }), /duplicada/);
});

test("linkDaBarbearia: SITE_URL, senão a origem do pedido, senão a local", async () => {
  const antes = process.env.SITE_URL;
  const pedido = async () => new Headers({ host: "interno", "x-forwarded-host": "olimpo.exemplo", "x-forwarded-proto": "https" });
  try {
    process.env.SITE_URL = "https://site.exemplo/";
    assert.equal(await linkDaBarbearia("loja", pedido), "https://site.exemplo/loja");
    delete process.env.SITE_URL;
    assert.equal(await linkDaBarbearia("loja", pedido), "https://olimpo.exemplo/loja");
    assert.equal(await linkDaBarbearia("loja", async () => new Headers({ host: "maquina:3000" })), "http://maquina:3000/loja");
    // fora de um pedido (scripts, testes)
    assert.equal(await linkDaBarbearia("loja"), "http://localhost:3000/loja");
  } finally {
    if (antes === undefined) delete process.env.SITE_URL;
    else process.env.SITE_URL = antes;
  }
});
