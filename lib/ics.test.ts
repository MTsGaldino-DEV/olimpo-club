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
test("UID usa o id do agendamento quando informado", () => {
  const base = { titulo: "Corte", inicio: "2026-12-15T11:00", min: 60, local: "Barbearia" };
  assert.match(ics({ ...base, id: "abc-123" }), /\r\nUID:abc-123@olimpo-club\r\n/);
  assert.match(ics(base), /\r\nUID:20261215T110000-60@olimpo-club\r\n/);
});
test("VTIMEZONE de America/Sao_Paulo antes do evento", () => {
  const t = ics({ titulo: "Corte", inicio: "2026-12-15T11:00", min: 60, local: "Barbearia" });
  const tz = "BEGIN:VTIMEZONE\r\nTZID:America/Sao_Paulo\r\nBEGIN:STANDARD\r\nDTSTART:19700101T000000\r\nTZOFFSETFROM:-0300\r\nTZOFFSETTO:-0300\r\nTZNAME:-03\r\nEND:STANDARD\r\nEND:VTIMEZONE\r\n";
  assert.ok(t.includes(tz));
  assert.ok(t.indexOf("END:VTIMEZONE") < t.indexOf("BEGIN:VEVENT"));
});
