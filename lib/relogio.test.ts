import { test } from "node:test";
import assert from "node:assert/strict";
import { agoraDemo, hojeDemo, instanteDemo, paraBanco, doBanco, diasEntre, addMeses } from "./relogio.ts";

const real = new Date("2026-12-14T02:30:00Z"); // 13/12 às 23:30 em Brasília

test("agora em Brasília, em qualquer fuso do servidor", () => {
  const tzOriginal = process.env.TZ;
  try {
    for (const tz of ["UTC", "Asia/Tokyo", "America/Sao_Paulo"]) {
      process.env.TZ = tz;
      assert.equal(agoraDemo(0, real), "2026-12-13T23:30", tz);
      assert.equal(agoraDemo(1, real), "2026-12-14T23:30", tz);
      assert.equal(hojeDemo(3, real), "2026-12-16", tz);
    }
  } finally {
    if (tzOriginal === undefined) delete process.env.TZ;
    else process.env.TZ = tzOriginal;
  }
});

test("banco ida e volta", () => {
  assert.equal(paraBanco("2026-12-15T11:00"), "2026-12-15T11:00:00-03:00");
  assert.equal(doBanco("2026-12-15T14:00:00+00:00"), "2026-12-15T11:00");
  assert.equal(doBanco("2026-12-15T02:00:00.000Z"), "2026-12-14T23:00");
});

test("dias e meses", () => {
  assert.equal(diasEntre("2026-12-01", "2026-12-14"), 13);
  assert.equal(diasEntre("2026-12-14", "2026-12-01"), -13);
  assert.equal(addMeses("2026-01-31", 1), "2026-02-28");
  assert.equal(addMeses("2026-01-31", 2), "2026-03-31");
  assert.equal(addMeses("2026-11-20", 1), "2026-12-20");
});

test("instanteDemo: o agora da demo com segundos, para ordenar mensagens do mesmo minuto", () => {
  const real = new Date("2026-03-10T12:00:42.500Z");
  assert.equal(instanteDemo(2, real), "2026-03-12T12:00:42.500Z");
  assert.equal(doBanco(instanteDemo(2, real)), agoraDemo(2, real));
});
