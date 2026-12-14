"use server"; // a barbearia sai sempre da sessão; o argumento é conferido em lib/servidor/painel-agente.ts

import { revalidatePath } from "next/cache";
import type { ConfigAgente } from "@/lib/agente/instrucoes";
import { barbeariaDoDono } from "@/lib/servidor/painel";
import { gravarAgente } from "@/lib/servidor/painel-agente";

export async function salvarAgente(cfg: ConfigAgente) {
  const { db, barbearia } = await barbeariaDoDono();
  const r = await gravarAgente(db, barbearia.id, cfg);
  revalidatePath("/painel/agente");
  return r;
}
