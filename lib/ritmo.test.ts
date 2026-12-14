import { test } from "node:test";
import assert from "node:assert/strict";
import { ritmo, ehSumido, textoRitmo } from "./ritmo.ts";

const cfg = { padraoDias: 30, usarRitmo: true };
const a21 = ["2026-09-16", "2026-10-07", "2026-10-28", "2026-11-18"];

test("ritmo de 21 dias", () => {
  const r = ritmo(a21, cfg, "2026-12-14");
  assert.deepEqual(r, { intervalo: 21, limiteDias: 32, viraSumidoEm: "2026-12-20", faltam: 6, usaPadrao: false });
  assert.equal(textoRitmo(r), "Ritmo: a cada 21 dias · vira sumido no dia 32 · faltam 6 dias");
  assert.equal(textoRitmo(ritmo(a21, cfg, "2026-12-23")), "Ritmo: a cada 21 dias · vira sumido no dia 32 · sumido há 3 dias");
});
test("menos de 3 visitas usa o padrão", () => {
  const r = ritmo(["2026-11-01", "2026-11-20"], cfg, "2026-12-14");
  assert.equal(r.usaPadrao, true);
  assert.equal(r.limiteDias, 30);
  assert.equal(r.viraSumidoEm, "2026-12-20");
});
test("mínimo de 21 dias", () => assert.equal(ritmo(["2026-11-20", "2026-11-30", "2026-12-10"], cfg, "2026-12-14").limiteDias, 21));
test("ritmo desligado usa o número fixo", () => assert.equal(ritmo(a21, { padraoDias: 30, usarRitmo: false }, "2026-12-14").limiteDias, 30));
test("sem visitas", () =>
  assert.deepEqual(ritmo([], cfg, "2026-12-14"), { intervalo: null, limiteDias: 30, viraSumidoEm: null, faltam: null, usaPadrao: true }));
test("vira sumido só sem horário marcado", () => {
  const r = ritmo(a21, cfg, "2026-12-20");
  assert.equal(ehSumido(r, false, "2026-12-20"), true);
  assert.equal(ehSumido(r, true, "2026-12-20"), false);
  assert.equal(ehSumido(r, false, "2026-12-19"), false);
});
test("textos: hoje, padrão e sem visitas", () => {
  assert.equal(textoRitmo(ritmo(a21, cfg, "2026-12-20")), "Ritmo: a cada 21 dias · vira sumido no dia 32 · vira sumido hoje");
  assert.equal(
    textoRitmo(ritmo(["2026-11-20"], cfg, "2026-12-14")),
    "Ritmo: padrão de 30 dias · vira sumido no dia 30 · faltam 6 dias",
  );
  assert.equal(textoRitmo(ritmo([], cfg, "2026-12-14")), "Sem visitas ainda");
});
test("ordem do banco e dois serviços no mesmo dia não mudam o ritmo", () => {
  const embaralhado = ["2026-11-18", "2026-09-16", "2026-10-28", "2026-10-07", "2026-10-07"];
  assert.deepEqual(ritmo(embaralhado, cfg, "2026-12-14"), ritmo(a21, cfg, "2026-12-14"));
});
test("singular quando falta ou passou 1 dia", () => {
  assert.equal(textoRitmo(ritmo(a21, cfg, "2026-12-19")), "Ritmo: a cada 21 dias · vira sumido no dia 32 · faltam 1 dia");
  assert.equal(textoRitmo(ritmo(a21, cfg, "2026-12-21")), "Ritmo: a cada 21 dias · vira sumido no dia 32 · sumido há 1 dia");
});
