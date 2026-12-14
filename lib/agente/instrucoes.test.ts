import assert from "node:assert/strict";
import { test } from "node:test";
import { addDias } from "../horarios.ts";
import { ritmo } from "../ritmo.ts";
import type { BarbeariaDados } from "../servidor/carregar.ts";
import { S } from "../teste-dados.ts";
import { instrucoes, lerConfig, type ContextoCliente } from "./instrucoes.ts";

const AGORA = "2030-03-12T14:30";
const HOJE = AGORA.slice(0, 10);

const barbearia: BarbeariaDados = {
  id: "loja",
  slug: "loja",
  nome: "Barbearia Exemplo",
  cidade: "Curitiba",
  endereco: "Rua das Tesouras, 10",
  cor: "#c8902a",
  logoSvg: "",
  nota: 5,
  avaliacoes: 0,
  expediente: { 0: null, 1: [540, 1140], 2: [540, 1140], 3: [540, 1140], 4: [540, 1140], 5: [540, 1140], 6: [480, 1020] },
  links: [],
  deslocamentoDias: 0,
  retornoDias: 7,
  demo: true,
  ativa: true,
};
const catalogo = { barbeiros: [{ id: "joao", nome: "João", cor: "#000" }], servicos: S };

const assinante: ContextoCliente = {
  nome: "Marcelo Teste",
  barbeiroDeCostume: "João",
  ultimoServico: "Corte",
  ritmo: ritmo(
    [-57, -36, -15].map((n) => addDias(HOJE, n)),
    { padraoDias: 30, usarRitmo: true },
    HOJE,
  ),
  plano: { nome: "Mensal", uso: "2 de 4" },
  proximos: [{ id: "ag-1", inicio: "2030-03-14T10:00", barbeiro: "João", servicos: ["Corte"] }],
};

test("fixo não muda de uma conversa para outra: nada do cliente nem da data", () => {
  const com = instrucoes(barbearia, lerConfig({}), assinante, catalogo, AGORA);
  const sem = instrucoes(barbearia, lerConfig({}), null, catalogo, "2030-05-01T09:00");
  assert.equal(com.fixo, sem.fixo);
  assert.doesNotMatch(com.fixo, /Marcelo|2030|14:30/);
  for (const trecho of ["Barbearia Exemplo", "João (id: joao)", "Corte (id: corte)", "R$", "Rua das Tesouras", "pezinho grátis"])
    assert.ok(com.fixo.includes(trecho), trecho);
  assert.ok(sem.variavel.includes("sem cadastro"));
});

test("variavel traz o agora, o ritmo, o plano e os horários marcados com id", () => {
  const { variavel } = instrucoes(barbearia, lerConfig({}), assinante, catalogo, AGORA);
  for (const trecho of [
    "2030-03-12",
    "14:30",
    "Marcelo Teste",
    "Ritmo: a cada 21 dias",
    "Plano Mensal: 2 de 4",
    "agendamentoId: ag-1",
    "qui 14/03 10:00",
  ])
    assert.ok(variavel.includes(trecho), trecho);
});

test("o que não pode responder sai do texto e vai para o barbeiro", () => {
  const cfg = lerConfig({ podeResponder: { precos: false, endereco: false, pagamento: false } });
  const { fixo } = instrucoes(barbearia, cfg, assinante, catalogo, AGORA);
  assert.doesNotMatch(fixo, /R\$|Rua das Tesouras/);
  assert.ok(fixo.includes("Corte (id: corte)"), "os ids continuam listados");
  assert.match(fixo, /preço[^\n]*passar_para_barbeiro/);
  assert.match(fixo, /endereço[^\n]*passar_para_barbeiro/);
  assert.match(fixo, /pagamento[^\n]*passar_para_barbeiro/);
});

test("lerConfig completa o que falta com o padrão", () => {
  assert.deepEqual(lerConfig({ jeito: "Formal", podeResponder: { precos: false }, horario: { ate: "18:00" } }), {
    jeito: "Formal",
    mimoMaximo: "pezinho grátis",
    podeResponder: { precos: false, endereco: true, pagamento: true },
    horario: { de: "08:00", ate: "18:00" },
  });
  assert.deepEqual(lerConfig(null).horario, { de: "08:00", ate: "21:00" });
});
