// Barbearia do endereço, para o layout e as páginas da área do cliente.
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { carregarBarbearia } from "@/lib/servidor/carregar";
import { criarAdmin } from "@/lib/supabase/admin";

export const barbeariaDoSlug = cache(async (slug: string) => {
  await connection(); // "hoje" e os dados mudam sem novo build
  return (await carregarBarbearia(criarAdmin(), { slug })) ?? notFound();
});
