"use server"; // a barbearia sai sempre da sessão; os argumentos são conferidos em lib/servidor/painel-ajustes.ts

import { revalidatePath } from "next/cache";
import { barbeariaDoDono } from "@/lib/servidor/painel";
import {
  arquivarDoCatalogo,
  gravarBarbeiro,
  gravarDados,
  gravarExpediente,
  gravarServico,
  trocarSenha,
  type PedidoBarbeiro,
  type PedidoDados,
  type PedidoSenha,
  type PedidoServico,
} from "@/lib/servidor/painel-ajustes";
import type { Expediente } from "@/lib/tipos";

// "layout": agenda e assinantes usam os mesmos serviços, barbeiros e horários. Vale também na recusa.
function reler<T>(r: T): T {
  revalidatePath("/painel", "layout");
  return r;
}

export async function salvarServico(s: PedidoServico) {
  const { db, barbearia } = await barbeariaDoDono();
  return reler(await gravarServico(db, barbearia.id, s));
}

export async function arquivarServico(id: string) {
  const { db, barbearia } = await barbeariaDoDono();
  return reler(await arquivarDoCatalogo(db, barbearia.id, id));
}

export async function salvarBarbeiro(b: PedidoBarbeiro) {
  const { db, barbearia } = await barbeariaDoDono();
  return reler(await gravarBarbeiro(db, barbearia, b));
}

export async function salvarExpediente(exp: Expediente) {
  const { db, barbearia } = await barbeariaDoDono();
  return reler(await gravarExpediente(db, barbearia.id, exp));
}

export async function salvarDados(d: PedidoDados) {
  const { db, barbearia } = await barbeariaDoDono();
  return reler(await gravarDados(db, barbearia.id, d));
}

export async function mudarSenha(s: PedidoSenha) {
  const { db, barbearia } = await barbeariaDoDono();
  return trocarSenha(db, barbearia, s);
}
