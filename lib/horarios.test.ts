import { test } from "node:test";
import assert from "node:assert/strict";
import {
  horariosLivres,
  folgaApos,
  proximoLivre,
  livresQualquerUm,
  fracaoLivre,
  limparWhatsapp,
  addDias,
  diaSemana,
  situacaoDoDia,
  brl,
} from "./horarios.ts";
import type { Expediente, Ocupado } from "./tipos.ts";

const aberto: [number, number] = [480, 600]; // 08:00–10:00
const exp: Expediente = { 0: null, 1: aberto, 2: aberto, 3: aberto, 4: aberto, 5: aberto, 6: aberto };
const ag = (barbeiroId: string, inicio: string, min = 30): Ocupado => ({ barbeiroId, inicio, min });
const ontem = "2026-12-13T10:00";

test("datas", () => {
  const tzOriginal = process.env.TZ;
  try {
    for (const tz of ["UTC", "Asia/Tokyo", "America/Sao_Paulo"]) {
      process.env.TZ = tz;
      assert.equal(diaSemana("2026-12-13"), 0, tz);
      assert.equal(addDias("2026-12-31", 1), "2027-01-01", tz);
      assert.equal(addDias("2026-03-01", -1), "2026-02-28", tz);
    }
  } finally {
    if (tzOriginal === undefined) delete process.env.TZ;
    else process.env.TZ = tzOriginal;
  }
});

test("domingo fechado", () => assert.deepEqual(horariosLivres(exp, [], "a", "2026-12-13", 30, "2026-12-12T00:00"), []));

test("dia livre", () =>
  assert.deepEqual(horariosLivres(exp, [], "a", "2026-12-14", 30, ontem), ["08:00", "08:30", "09:00", "09:30"]));

test("serviço longo cabe até fechar", () =>
  assert.deepEqual(horariosLivres(exp, [], "a", "2026-12-14", 60, ontem), ["08:00", "08:30", "09:00"]));

test("ocupado bloqueia só o barbeiro", () => {
  const ocup = [ag("a", "2026-12-14T09:00")];
  assert.deepEqual(horariosLivres(exp, ocup, "a", "2026-12-14", 60, ontem), ["08:00"]);
  assert.deepEqual(horariosLivres(exp, ocup, "b", "2026-12-14", 60, ontem), ["08:00", "08:30", "09:00"]);
});

test("hoje só depois de agora", () =>
  assert.deepEqual(horariosLivres(exp, [], "a", "2026-12-14", 30, "2026-12-14T08:40"), ["09:00", "09:30"]));

test("whatsapp", () => {
  assert.equal(limparWhatsapp("(33) 99986-8133"), "33999868133");
  assert.equal(limparWhatsapp("+55 33 99986-8133"), "33999868133");
  assert.equal(limparWhatsapp("(33) 3271-0000"), "3332710000");
  assert.equal(limparWhatsapp("123"), null);
});

test("folga até o próximo ocupado ou o fechamento", () => {
  const ocup = [ag("a", "2026-12-14T09:00")];
  assert.equal(folgaApos(exp, ocup, "a", "2026-12-14", "08:00"), 60);
  assert.equal(folgaApos(exp, ocup, "a", "2026-12-14", "09:30"), 30);
  assert.equal(folgaApos(exp, [], "b", "2026-12-14", "08:00"), 120);
});

test("próximo livre pula o dia fechado", () =>
  assert.deepEqual(proximoLivre(exp, [], "a", "2026-12-12T09:40"), { dia: "2026-12-14", hora: "08:00" }));

test("qualquer um junta os barbeiros", () => {
  const ocup = [ag("a", "2026-12-14T08:00", 120)];
  assert.deepEqual(livresQualquerUm(exp, ocup, ["a", "b"], "2026-12-14", 30, ontem)[0], { hora: "08:00", barbeiroIds: ["b"] });
});

test("fração livre do dia", () => {
  assert.equal(fracaoLivre(exp, [ag("a", "2026-12-14T08:00", 60)], ["a", "b"], "2026-12-14", ontem), 0.75);
  assert.equal(fracaoLivre(exp, [], ["a"], "2026-12-13", ontem), 0);
});

test("situação do dia: aberto até o fechamento ou fechado até o próximo dia aberto", () => {
  const fechada: Expediente = { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null };
  const semana: Expediente = { ...fechada, 2: [540, 1140], 3: [540, 1110] };
  assert.equal(situacaoDoDia(semana, "2026-12-15"), "Aberto hoje até 19h"); // terça
  assert.equal(situacaoDoDia(semana, "2026-12-16"), "Aberto hoje até 18h30");
  assert.equal(situacaoDoDia(semana, "2026-12-14"), "Fechado hoje · abre ter às 09h"); // segunda
  assert.equal(situacaoDoDia(semana, "2026-12-17"), "Fechado hoje · abre ter às 09h"); // dá a volta na semana
  assert.equal(situacaoDoDia(fechada, "2026-12-14"), "Fechado hoje");
});

test("preço: centavos só quando o valor não é inteiro", () => {
  const texto = (v: number) => brl(v).replace(/\s/g, " ");
  assert.deepEqual([40, 39.9, 0.4, 0.1 + 0.2, 39.9 + 0.1, 1200].map(texto), ["R$ 40", "R$ 39,90", "R$ 0,40", "R$ 0,30", "R$ 40", "R$ 1.200"]);
});
