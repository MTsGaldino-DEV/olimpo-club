import assert from "node:assert/strict";
import { test } from "node:test";
import { lerMudanca, lerPedido } from "./pedido.ts";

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

test("mudança: só os campos conferidos, com o número limpo", () => {
  const hostil = { w: "+55 (33) 9 9812-4471", barbeariaId: "outra", whatsapp: "33911110002", agendamentoId: "x", status: "concluido" };
  assert.deepStrictEqual(lerMudanca({ ...hostil, acao: "cancelar", inicio: "2026-12-15T11:00" }), {
    acao: "cancelar",
    whatsapp: "33998124471",
  });
  assert.deepStrictEqual(lerMudanca({ ...hostil, acao: "remarcar", inicio: "2026-12-15T11:00" }), {
    acao: "remarcar",
    whatsapp: "33998124471",
    inicio: "2026-12-15T11:00",
    barbeiroId: undefined,
  });
});

test("mudança: sem número válido ou com tipo errado é recusada (sem número agiria como o dono)", () => {
  for (const c of [null, undefined, "texto", 7, [], {}]) assert.equal(lerMudanca(c), null);
  const bom = { w: "33998124471", acao: "remarcar", inicio: "2026-12-15T11:00" };
  const errados: Record<string, unknown>[] = [
    { w: undefined },
    { w: null },
    { w: "" },
    { w: "123" },
    { w: 33998124471 },
    { w: ["33998124471"] },
    { acao: undefined },
    { acao: "apagar" },
    { inicio: undefined },
    { inicio: 1 },
    { barbeiroId: 1 },
    { barbeiroId: null },
  ];
  for (const e of errados) assert.equal(lerMudanca({ ...bom, ...e }), null, JSON.stringify(e));
});
