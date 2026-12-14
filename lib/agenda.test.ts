import { test } from "node:test";
import assert from "node:assert/strict";
import { diasDoMes, faixaHoras, lerFiltro, posicao, semanaDe, tituloDia, tituloSemana, urlAgenda } from "./agenda.ts";

const hoje = "2026-12-14"; // segunda
const ids = ["a", "b", "c"];
const padrao = { visao: "semana", dia: hoje, barbeiros: ids, origem: null, situacao: null } as const;

test("filtro da URL: padrões quando falta ou é inválido", () => {
  assert.deepEqual(lerFiltro({}, hoje, ids), padrao);
  assert.deepEqual(lerFiltro({ visao: "mes", dia: "2026-02-31", b: "x,y", origem: "z", situacao: "" }, hoje, ids), padrao);
  assert.deepEqual(lerFiltro({ visao: ["dia", "lista"], dia: ["2026-12-20"] }, hoje, ids), padrao);
});

test("filtro da URL: valores válidos; barbeiro desconhecido é ignorado e a ordem é a do cadastro", () => {
  assert.deepEqual(lerFiltro({ visao: "lista", dia: "2027-01-05", b: "c,x,a", origem: "agente", situacao: "faltou" }, hoje, ids), {
    visao: "lista",
    dia: "2027-01-05",
    barbeiros: ["a", "c"],
    origem: "agente",
    situacao: "faltou",
  });
});

test("filtro da URL: só aceita dia entre 2000 e 2100", () => {
  for (const dia of ["1000-01-01", "1999-12-31", "2101-01-01", "9999-12-31"]) assert.equal(lerFiltro({ dia }, hoje, ids).dia, hoje, dia);
  for (const dia of ["2000-01-01", "2100-12-31"]) assert.equal(lerFiltro({ dia }, hoje, ids).dia, dia);
});

test("URL da agenda: omite o que é padrão e volta igual", () => {
  assert.equal(urlAgenda(padrao, hoje, ids), "/painel?visao=semana");
  const f = lerFiltro({ visao: "dia", dia: "2026-12-20", b: "b,c", origem: "cliente", situacao: "marcado" }, hoje, ids);
  const url = urlAgenda(f, hoje, ids);
  assert.equal(url, "/painel?visao=dia&dia=2026-12-20&b=b,c&origem=cliente&situacao=marcado");
  assert.deepEqual(lerFiltro(Object.fromEntries(new URLSearchParams(url.split("?")[1])), hoje, ids), f);
  // sem nenhum marcado, volta a mostrar todos
  assert.equal(urlAgenda({ ...padrao, barbeiros: [] }, hoje, ids), "/painel?visao=semana");
});

test("semana de domingo a sábado", () => {
  const dias = semanaDe("2026-12-14");
  assert.deepEqual([dias.length, dias[0], dias[6]], [7, "2026-12-13", "2026-12-19"]);
  assert.equal(semanaDe("2026-12-13")[0], "2026-12-13");
  assert.equal(semanaDe("2027-01-02")[0], "2026-12-27");
});

test("dias do mini calendário: semanas inteiras que cobrem o mês", () => {
  const dez = diasDoMes("2026-12-14");
  assert.deepEqual([dez.length, dez[0], dez[34]], [35, "2026-11-29", "2027-01-02"]);
  const fev = diasDoMes("2026-02-10"); // começa no domingo e tem 28 dias
  assert.deepEqual([fev.length, fev[0], fev[27]], [28, "2026-02-01", "2026-02-28"]);
  assert.equal(diasDoMes("2026-08-01").length, 42);
});

const exp = { 0: null, 1: [540, 1140] as [number, number], 6: [480, 1020] as [number, number] };
const ag = (inicio: string, fim: string) => ({ inicio, fim });

test("grade de horas: do menor abrir ao maior fechar, esticada pelo que estiver fora", () => {
  assert.deepEqual(faixaHoras(exp, []), [480, 1140]);
  assert.deepEqual(faixaHoras(exp, [ag("2026-12-14T07:30", "2026-12-14T08:00"), ag("2026-12-14T19:00", "2026-12-14T19:50")]), [420, 1200]);
  assert.deepEqual(faixaHoras({ 0: null }, []), [540, 1080]);
});

test("grade de horas: bloqueio de um dia estica; o de vários dias ou do dia inteiro, não", () => {
  assert.deepEqual(faixaHoras(exp, [], [ag("2026-12-14T19:00", "2026-12-14T20:00")]), [480, 1200]);
  assert.deepEqual(faixaHoras(exp, [], [ag("2026-12-14T07:00", "2026-12-14T08:00")]), [420, 1140]);
  assert.deepEqual(faixaHoras(exp, [], [ag("2026-12-14T22:00", "2026-12-15T00:00")]), [480, 1440]);
  const longos = [
    ag("2026-12-13T00:00", "2026-12-16T00:00"),
    ag("2026-12-14T00:00", "2026-12-15T00:00"),
    ag("2026-12-12T22:00", "2026-12-14T07:00"),
  ];
  assert.deepEqual(faixaHoras(exp, [], longos), [480, 1140]);
  // continua desenhado, recortado na grade
  assert.deepEqual(posicao(longos[0], "2026-12-14", [480, 1140]), { topo: 0, altura: 660 });
});

test("posição na coluna do dia, recortada na grade", () => {
  const faixa: [number, number] = [540, 1140];
  assert.deepEqual(posicao(ag("2026-12-14T10:00", "2026-12-14T10:50"), "2026-12-14", faixa), { topo: 60, altura: 50 });
  // bloqueio de vários dias: ocupa a grade toda no dia do meio
  assert.deepEqual(posicao(ag("2026-12-13T00:00", "2026-12-16T00:00"), "2026-12-14", faixa), { topo: 0, altura: 600 });
  assert.deepEqual(posicao(ag("2026-12-13T12:00", "2026-12-14T10:00"), "2026-12-14", faixa), { topo: 0, altura: 60 });
  assert.equal(posicao(ag("2026-12-13T10:00", "2026-12-13T11:00"), "2026-12-14", faixa), null);
  assert.equal(posicao(ag("2026-12-14T07:00", "2026-12-14T08:00"), "2026-12-14", faixa), null);
});

test("títulos do período", () => {
  assert.deepEqual(tituloSemana("2026-12-13", "2026-12-19"), ["13 – 19 de dezembro", "2026"]);
  assert.deepEqual(tituloSemana("2026-11-29", "2026-12-05"), ["29 de novembro – 5 de dezembro", "2026"]);
  assert.deepEqual(tituloSemana("2026-12-27", "2027-01-02"), ["27 de dezembro – 2 de janeiro", "2026 – 2027"]);
  assert.deepEqual(tituloDia("2026-12-15"), ["Terça-feira, 15 de dezembro", "2026"]);
});
