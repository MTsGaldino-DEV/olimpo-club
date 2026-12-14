import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { escolherAgente } from "./index.ts";
import { agenteManual } from "./manual.ts";

const antes = process.env.AGENTE_PROVEDOR;
afterEach(() => {
  if (antes === undefined) delete process.env.AGENTE_PROVEDOR;
  else process.env.AGENTE_PROVEDOR = antes;
});

test("sem provedor configurado, o agente é o manual; nome desconhecido estoura", () => {
  delete process.env.AGENTE_PROVEDOR;
  assert.equal(escolherAgente(), agenteManual);
  process.env.AGENTE_PROVEDOR = "manual";
  assert.equal(escolherAgente(), agenteManual);
  process.env.AGENTE_PROVEDOR = "outra-ia";
  assert.throws(() => escolherAgente(), /outra-ia/);
});
