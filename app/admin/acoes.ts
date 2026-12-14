"use server"; // cada ação confere o operador; a chave secreta só é usada depois disso

import { revalidatePath } from "next/cache";
import { criarBarbearia, definirAtiva, exigirAdmin, novaSenha, type PedidoNovaBarbearia } from "@/lib/servidor/admin";
import { criarAdmin } from "@/lib/supabase/admin";

export async function criar(pedido: PedidoNovaBarbearia) {
  await exigirAdmin();
  const r = await criarBarbearia(criarAdmin(), pedido);
  revalidatePath("/admin");
  return r;
}

export async function mudarSituacao(id: string, ativa: boolean) {
  await exigirAdmin();
  const r = await definirAtiva(criarAdmin(), id, ativa);
  revalidatePath("/admin");
  return r;
}

export async function gerarSenha(id: string) {
  await exigirAdmin();
  return novaSenha(criarAdmin(), id);
}
