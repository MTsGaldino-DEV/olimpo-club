import { execSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { addDias } from "../../lib/horarios.ts";
import { hojeDemo } from "../../lib/relogio.ts";

/** A barbearia de teste abre todos os dias e não tem deslocamento: daqui a 7 dias sempre serve. */
export const diaTeste = () => addDias(hojeDemo(0), 7);

// Lê URL e chaves do Supabase local (nunca do .env, que tem as chaves da nuvem).
export function local(): { url: string; secret: string; publishable: string } {
  let saida: string;
  try {
    saida = execSync("npx supabase status -o json", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    throw new Error('Rode "npx supabase start" antes de "npm run test:db"');
  }
  const ini = saida.indexOf("{");
  const fim = saida.lastIndexOf("}");
  if (ini < 0 || fim < ini) throw new Error('Rode "npx supabase start" antes de "npm run test:db"');
  const s = JSON.parse(saida.slice(ini, fim + 1));
  const url = s.API_URL;
  const secret = s.SECRET_KEY ?? s.SERVICE_ROLE_KEY;
  const publishable = s.PUBLISHABLE_KEY ?? s.ANON_KEY;
  if (!url || !secret || !publishable) throw new Error('Rode "npx supabase start" antes de "npm run test:db"');
  return { url, secret, publishable };
}

const opcoes = { auth: { persistSession: false, autoRefreshToken: false } };

export function admin(): SupabaseClient {
  const { url, secret } = local();
  return createClient(url, secret, opcoes);
}

export function publico(): SupabaseClient {
  const { url, publishable } = local();
  return createClient(url, publishable, opcoes);
}

function ok<T>(r: { data: T; error: { message: string } | null }, onde: string): NonNullable<T> {
  if (r.error || r.data === null) throw new Error(`${onde}: ${r.error?.message ?? "sem dados"}`);
  return r.data as NonNullable<T>;
}

/** De demonstração por padrão (muitos testes mexem no relógio); `demo: false` para barbearia real. */
export async function criarBarbeariaTeste(db: SupabaseClient, o: { donoId?: string; demo?: boolean } = {}) {
  const slug = `teste-${randomUUID().slice(0, 8)}`;
  const expediente = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [480, 1200]]));
  const barbearia = ok(
    await db
      .from("barbearias")
      .insert({ slug, nome: "Barbearia de teste", cor: "#c8902a", expediente, demo: o.demo ?? true, dono_id: o.donoId ?? null })
      .select("id")
      .single(),
    "barbearias",
  );
  const barbeiros = ok(
    await db
      .from("barbeiros")
      .insert([
        { barbearia_id: barbearia.id, nome: "Barbeiro A", cor: "#4f7cf3", ordem: 0 },
        { barbearia_id: barbearia.id, nome: "Barbeiro B", cor: "#e5484d", ordem: 1 },
      ])
      .select("id, ordem"),
    "barbeiros",
  ).sort((a, b) => a.ordem - b.ordem);
  const simples = ok(
    await db
      .from("servicos")
      .insert([
        { barbearia_id: barbearia.id, nome: "Corte", tipo: "corte", preco: 50, min: 30, ordem: 0 },
        { barbearia_id: barbearia.id, nome: "Barba", tipo: "barba", preco: 35, min: 20, ordem: 1 },
      ])
      .select("id, tipo"),
    "servicos",
  );
  const corte = simples.find((s) => s.tipo === "corte")!.id;
  const barba = simples.find((s) => s.tipo === "barba")!.id;
  const combo = ok(
    await db
      .from("servicos")
      .insert({ barbearia_id: barbearia.id, nome: "Combo", tipo: "combo", preco: 75, min: 50, itens: [corte, barba], ordem: 2 })
      .select("id")
      .single(),
    "servicos (combo)",
  ).id;
  return {
    barbeariaId: barbearia.id as string,
    slug,
    barbeiroIds: [barbeiros[0].id, barbeiros[1].id] as [string, string],
    servicoIds: { corte, barba, combo } as Record<"corte" | "barba" | "combo", string>,
    async limpar() {
      const r = await db.from("barbearias").delete().eq("id", barbearia.id);
      if (r.error) throw new Error(`limpar: ${r.error.message}`);
    },
  };
}

export async function criarClientes(db: SupabaseClient, barbeariaId: string, whatsapps: string[]): Promise<string[]> {
  const linhas = whatsapps.map((w, i) => ({
    barbearia_id: barbeariaId,
    nome: `Cliente ${i + 1}`,
    whatsapp: w,
    criado_em: "2030-01-01T10:00:00-03:00",
  }));
  const r = ok(await db.from("clientes").insert(linhas).select("id, whatsapp"), "clientes");
  return whatsapps.map((w) => r.find((c) => c.whatsapp === w)!.id);
}
