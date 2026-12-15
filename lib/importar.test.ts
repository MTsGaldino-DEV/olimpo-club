import assert from "node:assert/strict";
import { test } from "node:test";
import nextConfig from "../next.config.ts";
import { decodificar, lerClientes, MAX_BYTES } from "./importar.ts";

const HOJE = "2026-12-14";
/** Os bytes como o Excel grava em windows-1252: um byte por letra (serve para os acentos do português). */
const ansi = (texto: string) => Uint8Array.from(texto, (c) => c.charCodeAt(0));

test("decodificar: UTF-8 (com ou sem BOM) e, se não for, windows-1252", () => {
  assert.equal(decodificar(new TextEncoder().encode("João")), "João");
  assert.equal(decodificar(new TextEncoder().encode("﻿nome;whatsapp")), "nome;whatsapp");
  assert.equal(decodificar(ansi("João;Aniversário")), "João;Aniversário");
});

test("arquivo windows-1252 com ; e números em vários formatos", () => {
  const texto = decodificar(
    ansi("Nome;Telefone;Nascimento\r\nJoão da Silva;(33) 99999-0000;05/03/1990\r\nZé;+55 33 98888-0000;\r\n"),
  );
  const r = lerClientes(texto, HOJE);
  assert.deepEqual(r.validos, [
    { nome: "João da Silva", whatsapp: "33999990000", nascimento: "1990-03-05" },
    { nome: "Zé", whatsapp: "33988880000", nascimento: null },
  ]);
  assert.deepEqual(r.invalidos, []);
  assert.equal(r.linhas, 2);
});

test("vírgula, aspas, cabeçalho em outra ordem e data aaaa-mm-dd", () => {
  const r = lerClientes('celular,nascimento,nome\n"33 99999-0001",1988-12-01,"Souza, Ana ""Aninha"""\n', HOJE);
  assert.deepEqual(r.validos, [{ nome: 'Souza, Ana "Aninha"', whatsapp: "33999990001", nascimento: "1988-12-01" }]);
  assert.deepEqual(r.invalidos, []);
});

test("sem cabeçalho: nome, whatsapp, nascimento; vírgula no nome não troca o separador", () => {
  const r = lerClientes("Silva, João;33999990002\nBia;33999990003;5/3/1990", HOJE);
  assert.deepEqual(r.validos, [
    { nome: "Silva, João", whatsapp: "33999990002", nascimento: null },
    { nome: "Bia", whatsapp: "33999990003", nascimento: "1990-03-05" },
  ]);
});

test("o separador vem da primeira linha: vírgulas de outra coluna não o trocam", () => {
  const r = lerClientes(
    "\nnome;whatsapp;endereco\nAna;33999990004;Rua A, 10, Centro, Ipatinga, MG\nBia;33999990005;Rua B, 20, Iguaçu, Ipatinga, MG",
    HOJE,
  );
  assert.deepEqual(r.invalidos, []);
  assert.deepEqual(r.validos, [
    { nome: "Ana", whatsapp: "33999990004", nascimento: null },
    { nome: "Bia", whatsapp: "33999990005", nascimento: null },
  ]);
});

test("linhas inválidas levam o número da linha no arquivo; número repetido entra uma vez", () => {
  const r = lerClientes(
    [
      "nome;whatsapp;nascimento", // 1
      "Ana;33999990004;", // 2
      "Sem Número;;", // 3
      "", // 4
      "Curto;3399999;", // 5
      ";33999990005;", // 6
      "Data;33999990006;31/02/1990", // 7
      "Ana de novo;(33) 99999-0004;", // 8
      "Futuro;33999990007;2030-01-01", // 9
      `${"x".repeat(61)};33999990008;`, // 10
      ";;;", // 11
    ].join("\n"),
    HOJE,
  );
  assert.deepEqual(r.validos, [{ nome: "Ana", whatsapp: "33999990004", nascimento: null }]);
  assert.deepEqual(
    r.invalidos.map((i) => i.linha),
    [3, 5, 6, 7, 9, 10],
  );
  assert.match(r.invalidos[0].motivo, /sem número/i);
  assert.match(r.invalidos[3].motivo, /nascimento/i);
  assert.equal(r.linhas, 8);
});

test("cabeçalho sem a coluna do número: nada entra e o motivo diz o que falta", () => {
  const r = lerClientes("nome;fone\nAna;33999990004", HOJE);
  assert.deepEqual(r.validos, []);
  assert.equal(r.invalidos.length, 1);
  assert.equal(r.invalidos[0].linha, 1);
  assert.match(r.invalidos[0].motivo, /whatsapp/);
});

test("o limite do Next deixa um arquivo de 1 MB chegar à ação, com folga", () => {
  const limite = String(nextConfig.experimental?.serverActions?.bodySizeLimit);
  const mb = Number(limite.replace(/mb$/i, ""));
  assert.ok(mb * 1024 * 1024 >= MAX_BYTES + 64 * 1024, `bodySizeLimit: ${limite}`);
});

test("coluna do nascimento: qualquer título com nasc ou anivers", () => {
  for (const titulo of ["Data de nascimento", "Aniversário", "DT. NASC.", "ANIVERSARIO"]) {
    const r = lerClientes(`nome;whatsapp;${titulo}\nAna;33999990004;05/03/1990`, HOJE);
    assert.equal(r.validos[0]?.nascimento, "1990-03-05", titulo);
  }
});

test("número: vale whatsapp, depois celular, depois telefone, em qualquer ordem de colunas", () => {
  const um = (csv: string) => lerClientes(csv, HOJE).validos[0]?.whatsapp;
  assert.equal(um("nome;telefone;celular;whatsapp\nAna;3333330000;33999990001;33999990002"), "33999990002");
  assert.equal(um("nome;telefone;celular\nAna;3333330000;33999990001"), "33999990001");
});

test("número em notação científica é recusado, com o que fazer", () => {
  const r = lerClientes("nome;whatsapp\nAna;1,19876543E+10\nBia;3,3999E10\nCida;33999990003", HOJE);
  assert.deepEqual(r.validos.map((v) => v.nome), ["Cida"]);
  assert.deepEqual(r.invalidos.map((i) => i.linha), [2, 3]);
  assert.match(r.invalidos[0].motivo, /texto/);
});
