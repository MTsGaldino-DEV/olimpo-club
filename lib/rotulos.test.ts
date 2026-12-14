import assert from "node:assert/strict";
import { test } from "node:test";
import { diaCurto, duracao, iniciais, quando } from "./rotulos.ts";

test("diaCurto: dia da semana e dd/mm", () => {
  assert.equal(diaCurto("2026-12-15"), "ter 15/12");
});

test("quando: hoje, amanhã e depois com a data", () => {
  assert.equal(quando("2026-12-14", "15:30", "2026-12-14"), "hoje 15:30");
  assert.equal(quando("2027-01-01", "09:00", "2026-12-31"), "amanhã 09:00");
  assert.equal(quando("2026-12-17", "10:00", "2026-12-14"), "qui 17/12 10:00");
});

test("duracao: minutos, horas cheias e quebradas", () => {
  assert.equal(duracao(45), "45 min");
  assert.equal(duracao(60), "1h");
  assert.equal(duracao(75), "1h15");
  assert.equal(duracao(125), "2h05");
});

test("iniciais: até duas, em maiúsculas", () => {
  assert.equal(iniciais("Erivelton"), "E");
  assert.equal(iniciais("joão da silva"), "JD");
});
