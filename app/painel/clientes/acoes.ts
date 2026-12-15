"use server"; // a barbearia sai sempre da sessão; os argumentos são conferidos em lib/servidor/painel-clientes.ts

import { revalidatePath } from "next/cache";
import { rodarAutomacoes } from "@/lib/servidor/automacoes";
import { barbeariaDoDono } from "@/lib/servidor/painel";
import {
  editarMensagem,
  enviarJa,
  gravarAutomacao,
  gravarRetorno,
  naoChamarMais,
  programarEnvio,
  pularPasso,
  voltarMensagem,
} from "@/lib/servidor/painel-clientes";
import type { Modo, Passo, PassoLembrete, TipoAutomacao } from "@/lib/tipos";

// "layout": a lista, a ficha e o contador de conversas mudam juntos. Vale também na recusa: ela quase
// sempre quer dizer que a tela ficou para trás.
function reler<T>(r: T): T {
  revalidatePath("/painel", "layout");
  return r;
}

export async function salvarAutomacao(
  tipo: TipoAutomacao,
  a: { ligada: boolean; modo: Modo; passos: (Passo | PassoLembrete)[]; config: Record<string, unknown> },
) {
  const { db, barbearia } = await barbeariaDoDono();
  return reler(await gravarAutomacao(db, barbearia.id, tipo, a));
}

export async function salvarRetornoDias(n: number) {
  const { db, barbearia } = await barbeariaDoDono();
  return reler(await gravarRetorno(db, barbearia.id, n));
}

// `passo`: o que a ficha mostrava. Se a sequência andou, a ação é recusada.
export async function editarRascunho(
  sequenciaId: string,
  r: { passo: number; texto: string; mimo: string | null; horarios: string[] },
) {
  const { db, barbearia } = await barbeariaDoDono();
  return reler(await editarMensagem(db, barbearia, sequenciaId, r));
}

export async function voltarAoPadrao(sequenciaId: string, passo: number) {
  const { db, barbearia } = await barbeariaDoDono();
  return reler(await voltarMensagem(db, barbearia, sequenciaId, passo));
}

export async function enviarAgora(sequenciaId: string, passo: number) {
  const { db, barbearia } = await barbeariaDoDono();
  return reler(await enviarJa(db, barbearia, sequenciaId, passo));
}

export async function agendarEnvio(sequenciaId: string, quando: string, passo: number) {
  const { db, barbearia } = await barbeariaDoDono();
  return reler(await programarEnvio(db, barbearia, sequenciaId, quando, passo));
}

export async function pular(sequenciaId: string, passo: number) {
  const { db, barbearia } = await barbeariaDoDono();
  return reler(await pularPasso(db, barbearia, sequenciaId, passo));
}

export async function naoChamar(sequenciaId: string) {
  const { db, barbearia } = await barbeariaDoDono();
  return reler(await naoChamarMais(db, barbearia, sequenciaId));
}

export async function rodarAgora() {
  const { db, barbearia } = await barbeariaDoDono();
  return reler({ ok: true, ...(await rodarAutomacoes(db, barbearia.id)) });
}
