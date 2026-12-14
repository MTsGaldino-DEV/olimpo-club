"use server";

import { revalidatePath } from "next/cache";
import { resetarBarbearia, simularProximoDia } from "@/lib/servidor/demo";
import { donoDaDemo } from "@/lib/servidor/painel";

export async function acaoSimularDia() {
  const { db, barbearia } = await donoDaDemo();
  await simularProximoDia(db, barbearia.id);
  revalidatePath("/painel", "layout");
}

export async function acaoReiniciar() {
  const { db, barbearia } = await donoDaDemo();
  await resetarBarbearia(db, barbearia.id);
  revalidatePath("/painel", "layout");
}
