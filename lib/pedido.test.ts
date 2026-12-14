import assert from "node:assert/strict";
import { test } from "node:test";
import { lerPedido } from "./pedido.ts";

const corpo = {
  barbeiroId: "b1",
  inicio: "2026-12-15T11:00",
  servicoIds: ["s1", "s2"],
  whatsapp: "33998124471",
  nome: "Lucas",
  nascimento: "1996-03-12",
  lembretes: true,
};

test("monta o pedido só com os campos conferidos", () => {
  // o que vier a mais (cliente, origem, foraDaGrade) é ignorado
  const hostil = { ...corpo, cliente: { id: "x" }, origem: "encaixe", foraDaGrade: true, barbeariaId: "outra" };
  assert.deepStrictEqual(lerPedido(hostil), {
    barbeiroId: "b1",
    inicio: "2026-12-15T11:00",
    servicoIds: ["s1", "s2"],
    cliente: { whatsapp: "33998124471", nome: "Lucas", nascimento: "1996-03-12", lembretes: true },
  });
});

test("nome e nascimento são opcionais", () => {
  const p = lerPedido({ ...corpo, nome: undefined, nascimento: undefined, lembretes: false });
  assert.deepStrictEqual(p?.cliente, { whatsapp: "33998124471", nome: undefined, nascimento: undefined, lembretes: false });
});

test("corpo ou campo de tipo errado é recusado", () => {
  for (const c of [null, undefined, "texto", 7, [], {}]) assert.equal(lerPedido(c), null);
  const errados: Record<string, unknown>[] = [
    { barbeiroId: 1 },
    { inicio: ["2026-12-15T11:00"] },
    { servicoIds: "s1" },
    { servicoIds: ["s1", 2] },
    { whatsapp: 33998124471 },
    { whatsapp: undefined },
    { nome: 1 },
    { nome: "Lu\u0000cas" }, // o banco não aceita: seria erro 500
    { nome: "Lu\ud800cas" }, // metade de um par: também vira erro 500
    { nascimento: null },
    { lembretes: "sim" },
    { lembretes: undefined },
  ];
  for (const e of errados) assert.equal(lerPedido({ ...corpo, ...e }), null, JSON.stringify(e));
});

test("emoji no nome passa", () => {
  assert.ok(lerPedido({ ...corpo, nome: "Lucas 💈" }));
});
