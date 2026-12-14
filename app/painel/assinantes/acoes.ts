"use server"; // a barbearia sai sempre da sessão; os argumentos são conferidos em lib/servidor/painel-assinantes.ts

import { revalidatePath } from "next/cache";
import { barbeariaDoDono } from "@/lib/servidor/painel";
import {
  criarAssinatura,
  encerrarAssinatura,
  gravarPlano,
  pagarAssinatura,
  type PedidoAssinatura,
  type PedidoPlano,
} from "@/lib/servidor/painel-assinantes";

// "layout": o primeiro plano faz "Assinantes" aparecer no menu
function reler<T extends { ok: boolean }>(r: T): T {
  if (r.ok) revalidatePath("/painel", "layout");
  return r;
}

export async function salvarPlano(p: PedidoPlano) {
  const { db, barbearia } = await barbeariaDoDono();
  return reler(await gravarPlano(db, barbearia.id, p));
}

export async function novaAssinatura(f: PedidoAssinatura) {
  const { db, barbearia } = await barbeariaDoDono();
  return reler(await criarAssinatura(db, barbearia, f));
}

export async function marcarPago(assinaturaId: string) {
  const { db, barbearia } = await barbeariaDoDono();
  return reler(await pagarAssinatura(db, barbearia, assinaturaId));
}

export async function cancelarAssinatura(assinaturaId: string) {
  const { db, barbearia } = await barbeariaDoDono();
  return reler(await encerrarAssinatura(db, barbearia, assinaturaId));
}
