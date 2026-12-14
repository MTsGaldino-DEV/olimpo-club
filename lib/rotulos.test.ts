import assert from "node:assert/strict";
import { test } from "node:test";
import { diaCurto, duracao, iniciais, mascaraWhatsapp, quando, whatsappCompleto } from "./rotulos.ts";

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

test("mascaraWhatsapp: formata enquanto digita", () => {
  assert.equal(mascaraWhatsapp(""), "");
  assert.equal(mascaraWhatsapp("33"), "(33");
  assert.equal(mascaraWhatsapp("339"), "(33) 9");
  assert.equal(mascaraWhatsapp("(33) 9 981"), "(33) 9 981");
  assert.equal(mascaraWhatsapp("33998124471"), "(33) 9 9812-4471");
  assert.equal(mascaraWhatsapp("+55 33 99812-4471"), "(33) 9 9812-4471");
  assert.equal(mascaraWhatsapp("3332714455"), "(33) 3271-4455");
  assert.equal(mascaraWhatsapp("339981244719999"), "(33) 9 9812-4471");
});

test("whatsappCompleto: celular com 11 dígitos, fixo com 10", () => {
  assert.equal(whatsappCompleto("(33) 9 9812-4471"), "33998124471");
  assert.equal(whatsappCompleto("(33) 3271-4455"), "3332714455");
  assert.equal(whatsappCompleto("(33) 9 9812-447"), null); // falta um dígito do celular
  assert.equal(whatsappCompleto("(33) 9"), null);
});
