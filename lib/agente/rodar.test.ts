import assert from "node:assert/strict";
import { test } from "node:test";
import type { Chamada, Ferramenta, Modelo, MsgModelo } from "./modelo.ts";
import { rodarAgente } from "./rodar.ts";

type Volta = { texto: string; chamadas: Chamada[] };
const chama = (nome: string, args: unknown = {}, texto = ""): Volta => ({ texto, chamadas: [{ id: nome, nome, args }] });
const diz = (texto: string): Volta => ({ texto, chamadas: [] });

/** Modelo de mentira: devolve o roteiro na ordem (a última resposta se repete) e guarda o que recebeu. */
function falso(roteiro: Volta[]) {
  const recebidas: MsgModelo[][] = [];
  const modelo: Modelo = {
    async gerar({ mensagens }) {
      recebidas.push([...mensagens]);
      return roteiro[Math.min(recebidas.length, roteiro.length) - 1];
    },
  };
  return { modelo, recebidas };
}

const feitas: { nome: string; args: unknown }[] = [];
const ferramenta = (nome: string): Ferramenta => ({
  nome,
  descricao: nome,
  parametros: { type: "object" },
  async executar(args) {
    feitas.push({ nome, args });
    return `ok ${nome}`;
  },
});
const TODAS = ["buscar_horarios", "marcar", "passar_para_barbeiro"].map(ferramenta);
const HISTORICO: MsgModelo[] = [{ papel: "cliente", texto: "oi" }];
const rodar = (modelo: Modelo, ferramentas = TODAS) => rodarAgente(modelo, "sistema", HISTORICO, ferramentas);

test("executa as ferramentas, devolve os resultados ao modelo e termina no texto", async () => {
  feitas.length = 0;
  const args = { barbeiroId: "b", inicio: "2030-01-01T10:00", servicoIds: ["s"] };
  const { modelo, recebidas } = falso([chama("buscar_horarios"), chama("marcar", args), diz("Fechado!")]);
  assert.deepEqual(await rodar(modelo), { texto: "Fechado!", passou: false });
  assert.deepEqual(feitas.filter((f) => f.nome === "marcar"), [{ nome: "marcar", args }]);
  assert.deepEqual(recebidas[2].slice(1), [
    { papel: "agente", ...chama("buscar_horarios") },
    { papel: "ferramenta", id: "buscar_horarios", resultado: "ok buscar_horarios" },
    { papel: "agente", ...chama("marcar", args) },
    { papel: "ferramenta", id: "marcar", resultado: "ok marcar" },
  ]);
  assert.equal(HISTORICO.length, 1, "não altera o histórico recebido");
});

test("para em 5 voltas", async () => {
  const { modelo, recebidas } = falso([chama("buscar_horarios")]);
  assert.deepEqual(await rodar(modelo), { texto: "", passou: true, motivo: "O agente não chegou a uma resposta" });
  assert.equal(recebidas.length, 5);
});

test("erro do modelo passa para o barbeiro", async () => {
  const modelo: Modelo = {
    async gerar() {
      throw new Error("sem rede");
    },
  };
  assert.deepEqual(await rodar(modelo), { texto: "", passou: true, motivo: "Erro do modelo" });
});

test("ferramenta desconhecida ou que estoura volta como erro e o ciclo continua", async () => {
  const quebrada: Ferramenta = {
    ...ferramenta("quebrada"),
    async executar() {
      throw new Error("banco fora");
    },
  };
  const { modelo, recebidas } = falso([chama("xyz"), chama("quebrada"), diz("Certo")]);
  assert.deepEqual(await rodar(modelo, [quebrada]), { texto: "Certo", passou: false });
  const resultados = recebidas[2].flatMap((m) => (m.papel === "ferramenta" ? [m.resultado] : []));
  assert.deepEqual(resultados, ["Erro: ferramenta desconhecida xyz", "Erro: a ferramenta quebrada falhou"]);
});

test("passar_para_barbeiro encerra com o motivo, mesmo que o motivo venha torto", async () => {
  const passar = (args: unknown) => rodar(falso([chama("passar_para_barbeiro", args, "Um instante")]).modelo);
  assert.deepEqual(await passar({ motivo: "Reclamação" }), { texto: "Um instante", passou: true, motivo: "Reclamação" });
  for (const args of [null, {}, { motivo: 7 }, { motivo: "  " }])
    assert.equal((await passar(args)).motivo, "O agente pediu ajuda");
  assert.equal((await passar({ motivo: `a\0b${"x".repeat(500)}` })).motivo, `a b${"x".repeat(197)}`);
});
