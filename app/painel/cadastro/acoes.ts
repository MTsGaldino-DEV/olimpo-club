"use server"; // a barbearia sai sempre da sessão; os argumentos são conferidos em lib/servidor/painel-cadastro.ts

import { revalidatePath } from "next/cache";
import { ARQUIVO_GRANDE, decodificar, MAX_BYTES } from "@/lib/importar";
import { barbeariaDoDono } from "@/lib/servidor/painel";
import {
  excluirCliente,
  gravarCliente,
  importarClientes,
  type Importacao,
  type PedidoCliente,
} from "@/lib/servidor/painel-cadastro";

export async function salvarCliente(p: PedidoCliente) {
  const { db, barbearia } = await barbeariaDoDono();
  const r = await gravarCliente(db, barbearia, p);
  // "layout": o nome e o número aparecem também na agenda e nas automações
  if (r.ok) revalidatePath("/painel", "layout");
  return r;
}

// sem revalidar: a ficha apagada viraria "não encontrada" antes de a tela voltar para a lista
export async function apagarCliente(id: string) {
  const { db, barbearia } = await barbeariaDoDono();
  return excluirCliente(db, barbearia.id, id);
}

export async function importar(form: FormData): Promise<{ ok: boolean; mensagem?: string } & Partial<Importacao>> {
  const { db, barbearia } = await barbeariaDoDono();
  const arquivo = form instanceof FormData ? form.get("arquivo") : null;
  if (!(arquivo instanceof File) || !arquivo.size) return { ok: false, mensagem: "Escolha um arquivo CSV com os clientes." };
  if (arquivo.size > MAX_BYTES) return { ok: false, mensagem: ARQUIVO_GRANDE };
  const r = await importarClientes(db, barbearia.id, decodificar(new Uint8Array(await arquivo.arrayBuffer())));
  if (r.novos) revalidatePath("/painel", "layout");
  return { ...r, ok: !r.erro, mensagem: r.erro };
}
