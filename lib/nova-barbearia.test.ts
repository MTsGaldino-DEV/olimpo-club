import assert from "node:assert/strict";
import { test } from "node:test";
import { automacoesPadrao, EXPEDIENTE_PADRAO, logoDe, senhaProvisoria, slugDe } from "./nova-barbearia.ts";

test("slugDe tira acentos, espaços e pontuação", () => {
  assert.equal(slugDe("Barbearia São João"), "barbearia-sao-joao");
  assert.equal(slugDe("  Zé & Filhos!  "), "ze-filhos");
  assert.equal(slugDe(`${"a".repeat(39)} bcd`), "a".repeat(39)); // corta em 40 sem hífen sobrando
});

test("logoDe tem as iniciais e nunca leva marcação do nome", () => {
  assert.match(logoDe("Barbearia do Porto", "#5fb3c9"), />BP<\/text>/);
  assert.match(logoDe("Navalha", "#5fb3c9"), />N<\/text>/);
  const svg = logoDe("<script>alert(1)</script>", '"/><script>');
  assert.doesNotMatch(svg, /<script/);
  assert.match(svg, /^<svg /);
});

test("senha provisória tem 12 caracteres e muda a cada chamada", () => {
  const senhas = Array.from({ length: 50 }, senhaProvisoria);
  for (const s of senhas) assert.match(s, /^[a-zA-Z0-9]{12}$/);
  assert.equal(new Set(senhas).size, 50);
});

test("expediente padrão: terça a sábado, das 9h às 19h", () => {
  const dia: [number, number] = [540, 1140];
  assert.deepEqual(EXPEDIENTE_PADRAO, { 0: null, 1: null, 2: dia, 3: dia, 4: dia, 5: dia, 6: dia });
});

test("automações padrão: os quatro tipos, nada automático e sem como pagar de exemplo", () => {
  const lista = automacoesPadrao();
  assert.deepEqual(lista.map((a) => a.tipo).sort(), ["aniversario", "lembrete", "plano_vencido", "sumido"]);
  assert.deepEqual(lista.map((a) => a.modo), ["semi", "semi", "semi", "semi"]);
  for (const a of lista) assert.ok(!("comoPagar" in a.config), a.tipo);
  assert.equal(lista.find((a) => a.tipo === "plano_vencido")!.config.horarioEnvio, "10:00");
});
