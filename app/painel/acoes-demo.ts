"use server";

import { revalidatePath } from "next/cache";
import { resetarBarbearia, simularProximoDia } from "@/lib/servidor/demo";
import { barbeariaDoDono } from "@/lib/servidor/painel";

export async function acaoSimularDia() {
  const { db, barbearia } = await barbeariaDoDono();
  await simularProximoDia(db, barbearia.id);
  revalidatePath("/painel", "layout");
}

export async function acaoReiniciar() {
  const { db, barbearia } = await barbeariaDoDono();
  await resetarBarbearia(db, barbearia.id);
  revalidatePath("/painel", "layout");
}
