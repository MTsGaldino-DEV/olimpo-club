// "Reiniciar demonstração": apaga o que é da barbearia e grava os dados de exemplo a partir de hoje.
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEMO } from "../demo/barbearias.ts";
import { gerarDemo } from "../demo/gerar.ts";
import { hojeDemo } from "../relogio.ts";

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
  ok(await db.from("barbearias").update({ ...def.barbearia, agente: {}, deslocamento_dias: 0 }).eq("id", barbeariaId), "barbearias");
  for (const [tabela, linhas] of tabelas) {
    if (linhas.length === 0) continue;
    ok(await db.from(tabela).insert(linhas.map((l) => ({ ...l, barbearia_id: barbeariaId }))), tabela);
  }
}
