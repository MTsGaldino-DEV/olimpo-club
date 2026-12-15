import assert from "node:assert/strict";
import { test } from "node:test";
import { linkVendas } from "./vendas.ts";

test("monta o link do WhatsApp com o Brasil na frente e o texto codificado", () => {
  assert.ok(linkVendas("33999990000", "Olá")!.startsWith("https://wa.me/5533999990000?text="));
  assert.equal(linkVendas("(33) 9999-0000", "Oi & tchau"), "https://wa.me/553399990000?text=Oi%20%26%20tchau");
});

test("sem número de 10 ou 11 dígitos não há link", () => {
  for (const numero of [undefined, "", "123", "339999900001", "sem número"]) assert.equal(linkVendas(numero, "x"), null, String(numero));
});

test("o 55 do país na frente não some com o botão", () => {
  assert.equal(linkVendas("+55 33 99999-0000", "Oi"), linkVendas("33999990000", "Oi"));
  assert.equal(linkVendas("553333330000", "Oi"), linkVendas("3333330000", "Oi"));
  // DDD 55 não é o código do país
  assert.ok(linkVendas("55999990000", "Oi")!.startsWith("https://wa.me/5555999990000"));
});
