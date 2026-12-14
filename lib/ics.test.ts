import { test } from "node:test";
import assert from "node:assert/strict";
import { ics } from "./ics.ts";

test("evento com início e fim no fuso de Brasília", () => {
  const t = ics({ titulo: "Corte com Erivelton", inicio: "2026-12-15T11:00", min: 60, local: "Barbearia Navalha" });
  assert.match(t, /DTSTART;TZID=America\/Sao_Paulo:20261215T110000\r\n/);
  assert.match(t, /DTEND;TZID=America\/Sao_Paulo:20261215T120000\r\n/);
  assert.match(t, /SUMMARY:Corte com Erivelton\r\n/);
  assert.match(t, /^BEGIN:VCALENDAR\r\n/);
  assert.match(t, /END:VCALENDAR\r\n$/);
});
test("fim cruza a meia-noite e o texto é escapado", () => {
  const t = ics({ titulo: "Corte, barba; fim", inicio: "2026-12-31T23:30", min: 60, local: "Rua A, 10" });
  assert.match(t, /DTEND;TZID=America\/Sao_Paulo:20270101T003000\r\n/);
  assert.match(t, /SUMMARY:Corte\\, barba\\; fim\r\n/);
  assert.match(t, /LOCATION:Rua A\\, 10\r\n/);
});
