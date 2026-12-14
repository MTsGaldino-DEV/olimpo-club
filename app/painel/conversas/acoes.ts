"use server"; // a barbearia sai sempre da sessão; os argumentos são conferidos em lib/servidor/conversas.ts

import { revalidatePath } from "next/cache";
import { moverConversa, responderConversa, simularCliente } from "@/lib/servidor/conversas";
import { barbeariaDoDono } from "@/lib/servidor/painel";

// "layout": o contador do menu muda junto
function reler<T extends { ok: boolean }>(r: T): T {
  if (r.ok) revalidatePath("/painel", "layout");
  return r;
}

export async function responder(p: { conversaId: string; texto: string }) {
  const { db, barbearia } = await barbeariaDoDono();
  return reler(await responderConversa(db, barbearia.id, p));
}

export async function mover(conversaId: string, estado: "agente" | "dono" | "fechada") {
  const { db, barbearia } = await barbeariaDoDono();
  return reler(await moverConversa(db, barbearia.id, conversaId, estado));
}

export async function enviarComoCliente(p: { whatsapp: string; texto: string }) {
  const { db, barbearia } = await barbeariaDoDono();
  return reler(await simularCliente(db, barbearia.id, p));
}
