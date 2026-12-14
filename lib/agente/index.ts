// O único ponto que o resto do sistema importa. Trocar de provedor mexe só nesta pasta.
import { agenteManual } from "./manual.ts";
import type { Agente } from "./tipos.ts";

export type { Agente, EntradaAgente } from "./tipos.ts";

export function escolherAgente(): Agente {
  const nome = process.env.AGENTE_PROVEDOR || "manual";
  if (nome === "manual") return agenteManual;
  throw new Error(`Provedor de agente desconhecido: ${nome}`);
}
