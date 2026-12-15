import assert from "node:assert/strict";
import { test } from "node:test";
import { assinar, cadastro, idsDoAparelho, ler } from "./aparelho.ts";

const a = "11111111-1111-4111-8111-111111111111";
const b = "22222222-2222-4222-8222-222222222222";

test("lê o que assinou, inclusive lista vazia", () => {
  assert.deepEqual(ler(assinar([a, b], "chave"), "chave"), [a, b]);
  assert.deepEqual(ler(assinar([], "chave"), "chave"), []);
});

test("valor adulterado, de outra chave ou ausente não vale", () => {
  const valor = assinar([a], "chave");
  for (const ruim of [valor.replace(a, b), `${b}.${valor}`, `${valor}x`, valor.slice(0, -1), "ã", a, "", undefined])
    assert.deepEqual(ler(ruim, "chave"), [], ruim);
  assert.deepEqual(ler(valor, "outra"), []);
});

test("guarda só os 20 mais recentes", () => {
  const ids = Array.from({ length: 25 }, (_, i) => `id-${i}`);
  assert.deepEqual(ler(assinar(ids, "chave"), "chave"), ids.slice(5));
});

test("o cadastro fica fora dos 20 horários e não se confunde com um horário", () => {
  const ids = Array.from({ length: 25 }, (_, i) => `id-${i}`);
  const lidos = ler(assinar([cadastro(a), ...ids], "chave"), "chave");
  assert.deepEqual(lidos, [cadastro(a), ...ids.slice(5)]);
  assert.notEqual(cadastro(a), a);
  assert.ok(!lidos.includes(a), "o id do cliente não vale como id de horário");
});

test("sem a chave secreta não há assinatura", () => {
  const antes = process.env.SUPABASE_SECRET_KEY;
  process.env.SUPABASE_SECRET_KEY = "";
  try {
    assert.throws(() => idsDoAparelho(new Request("http://teste"), { id: "1", slug: "a" }), /SUPABASE_SECRET_KEY/);
  } finally {
    if (antes === undefined) delete process.env.SUPABASE_SECRET_KEY;
    else process.env.SUPABASE_SECRET_KEY = antes;
  }
});
