// "Reiniciar demonstração": apaga o que é da barbearia e grava os dados de exemplo a partir de hoje.
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEMO } from "../demo/barbearias.ts";
import { gerarDemo } from "../demo/gerar.ts";
import { hojeDemo } from "../relogio.ts";
import { rodarAutomacoes } from "./automacoes.ts";

/** Escrita que falha estoura sempre: seguir adiante deixaria a barbearia pela metade. */
function ok<T>(r: { data: T; error: { message: string } | null }, onde: string): T {
  if (r.error) throw new Error(`${onde}: ${r.error.message}`);
  return r.data;
}

// ponytail: sem transação; se falhar no meio, reiniciar de novo. Virar função SQL se incomodar.
export async function resetarBarbearia(db: SupabaseClient, barbeariaId: string, real: Date = new Date()): Promise<void> {
  const { slug } = ok(await db.from("barbearias").select("slug").eq("id", barbeariaId).single(), "barbearias")!;
  const def = DEMO.find((d) => d.barbearia.slug === slug);
  if (!def) throw new Error(`"${slug}" não é uma barbearia da demonstração`);
  const tabelas = Object.entries(gerarDemo(def, hojeDemo(0, real), 1));

  // de trás para a frente, por causa das chaves estrangeiras
  for (const [tabela] of [...tabelas].reverse()) ok(await db.from(tabela).delete().eq("barbearia_id", barbeariaId), tabela);
  // só as colunas que o dono pode gravar: `slug`, `nota`, `avaliacoes` e `demo` ficam como estão
  const { nome, cidade, endereco, cor, logo_svg, links, expediente, retorno_dias } = def.barbearia;
  const volta = { nome, cidade, endereco, cor, logo_svg, links, expediente, retorno_dias, agente: { mimoMaximo: def.mimo }, deslocamento_dias: 0 };
  ok(await db.from("barbearias").update(volta).eq("id", barbeariaId), "barbearias");
  for (const [tabela, linhas] of tabelas) {
    if (linhas.length === 0) continue;
    ok(await db.from(tabela).insert(linhas.map((l) => ({ ...l, barbearia_id: barbeariaId }))), tabela);
  }
}

export async function simularProximoDia(db: SupabaseClient, barbeariaId: string): Promise<void> {
  const loja = ok(await db.from("barbearias").select("deslocamento_dias").eq("id", barbeariaId).single(), "barbearias")!;
  // ponytail: lê e grava; dois cliques simultâneos somam um dia só (o botão trava enquanto roda)
  const nova = { deslocamento_dias: loja.deslocamento_dias + 1 };
  ok(await db.from("barbearias").update(nova).eq("id", barbeariaId).select("id").single(), "barbearias");
  await rodarAutomacoes(db, barbeariaId, { porData: true });
}
