import { test } from "node:test";
import assert from "node:assert/strict";
import { aplicarPlano, cicloInicio, detalheDoPlano, usosNoCiclo } from "./plano.ts";
import { S } from "./teste-dados.ts";
import type { Plano, Assinatura } from "./tipos.ts";

const mensal: Plano = { id: "p", nome: "Mensal", preco: 120, tipo: "cortes", cortesMes: 4, servicoIds: ["corte"] };
const livre: Plano = { ...mensal, tipo: "livre", cortesMes: null };
const ass: Assinatura = { id: "a", clienteId: "c", planoId: "p", inicio: "2026-10-20", venceEm: "2026-12-20", situacao: "ativa" };
const base = { servicos: S, hoje: "2026-12-14" };

test("combo com corte incluso paga só a barba", () => {
  const r = aplicarPlano({ ...base, selecionados: ["combo"], plano: mensal, assinatura: ass, usadosNoCiclo: 1 });
  assert.equal(r.total, 45);
  assert.equal(r.usaPlano, true);
  assert.equal(r.uso, "2 de 4");
  assert.equal(r.aviso, null);
  assert.deepEqual(r.itens, [
    { servicoId: "corte", preco: 0, incluso: true },
    { servicoId: "barba", preco: 45, incluso: false },
  ]);
});
test("cortes acabaram: preço normal com aviso", () => {
  const r = aplicarPlano({ ...base, selecionados: ["combo"], plano: mensal, assinatura: ass, usadosNoCiclo: 4 });
  assert.equal(r.total, 90);
  assert.equal(r.usaPlano, false);
  assert.equal(r.aviso, "Seu plano já usou 4 de 4");
});
test("vencido: preço normal com aviso", () => {
  const r = aplicarPlano({ ...base, selecionados: ["corte"], plano: mensal, assinatura: { ...ass, venceEm: "2026-12-10" }, usadosNoCiclo: 0 });
  assert.equal(r.total, 50);
  assert.equal(r.aviso, "Plano vencido, fale com a barbearia");
});
test("vence hoje ainda está em dia", () =>
  assert.equal(aplicarPlano({ ...base, selecionados: ["corte"], plano: mensal, assinatura: { ...ass, venceEm: "2026-12-14" }, usadosNoCiclo: 0 }).total, 0));
test("à vontade mostra só incluso", () => {
  const r = aplicarPlano({ ...base, selecionados: ["corte"], plano: livre, assinatura: ass, usadosNoCiclo: 30 });
  assert.equal(r.total, 0);
  assert.equal(r.uso, "incluso");
});
test("sem plano e plano cancelado", () => {
  assert.deepEqual(
    aplicarPlano({ ...base, selecionados: ["corte"], plano: null, assinatura: null, usadosNoCiclo: 0 }),
    { itens: [{ servicoId: "corte", preco: 50, incluso: false }], total: 50, usaPlano: false, aviso: null, uso: null },
  );
  assert.equal(aplicarPlano({ ...base, selecionados: ["corte"], plano: mensal, assinatura: { ...ass, situacao: "cancelada" }, usadosNoCiclo: 0 }).total, 50);
});
test("a contagem volta a zero no dia da assinatura", () => {
  assert.equal(cicloInicio("2026-10-20", "2026-12-14"), "2026-11-20");
  assert.equal(cicloInicio("2026-10-20", "2026-12-20"), "2026-12-20");
  assert.equal(cicloInicio("2026-01-31", "2026-03-05"), "2026-02-28");
  assert.equal(cicloInicio("2026-01-31", "2026-03-31"), "2026-03-31");
});

test("detalheDoPlano: o que o plano cobre e o que se paga", () => {
  const texto = (selecionados: string[], plano: Plano, usados: number) =>
    detalheDoPlano(aplicarPlano({ ...base, selecionados, plano, assinatura: ass, usadosNoCiclo: usados }), plano, usados, S);
  assert.equal(texto(["combo"], mensal, 2), "Corte incluso (2 de 4 usados). Você paga só a barba.");
  assert.equal(texto(["corte"], mensal, 0), "Corte incluso (0 de 4 usados). Nada a pagar.");
  assert.equal(texto(["corte", "pezinho", "barba"], livre, 9), "Corte incluso. Você paga só o pezinho e a barba.");
  assert.equal(texto(["corte", "barba"], { ...livre, servicoIds: ["corte", "barba"] }, 0), "Corte e Barba inclusos. Nada a pagar.");
  assert.equal(texto(["barba"], mensal, 1), "Não cobre os serviços escolhidos.");
});

test("uso do ciclo: atendimento de antes do início da assinatura não conta", () => {
  const dias = ["2026-11-20", "2026-12-01", "2026-12-13", "2026-12-14", "2027-01-13", "2027-01-14"];
  assert.equal(usosNoCiclo("2026-12-14", dias, "2026-12-14"), 2);
});
