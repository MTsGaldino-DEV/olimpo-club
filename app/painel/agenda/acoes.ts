"use server"; // a barbearia sai sempre da sessão; os argumentos são conferidos em lib/servidor/painel-agenda.ts

import { revalidatePath } from "next/cache";
import { barbeariaDoDono } from "@/lib/servidor/painel";
import {
  apagarBloqueio,
  cancelarHorario,
  criarBloqueio,
  criarEncaixe,
  procurarClientes,
  registrarFalta,
  type PedidoBloqueio,
  type PedidoEncaixe,
} from "@/lib/servidor/painel-agenda";

function reler<T extends { ok: boolean }>(r: T): T {
  if (r.ok) revalidatePath("/painel");
  return r;
}

export async function bloquear(f: PedidoBloqueio) {
  const { db, barbearia } = await barbeariaDoDono();
  return reler(await criarBloqueio(db, barbearia.id, f));
}

export async function removerBloqueio(id: string) {
  const { db, barbearia } = await barbeariaDoDono();
  return reler(await apagarBloqueio(db, barbearia.id, id));
}

export async function buscarClientes(q: string) {
  const { db, barbearia } = await barbeariaDoDono();
  return procurarClientes(db, barbearia.id, q);
}

export async function encaixar(f: PedidoEncaixe) {
  const { db, barbearia } = await barbeariaDoDono();
  return reler(await criarEncaixe(db, barbearia.id, f));
}

export async function cancelarNoPainel(id: string) {
  const { db, barbearia } = await barbeariaDoDono();
  return reler(await cancelarHorario(db, barbearia.id, id));
}

export async function marcarFalta(id: string) {
  const { db, barbearia } = await barbeariaDoDono();
  return reler(await registrarFalta(db, barbearia, id));
}
