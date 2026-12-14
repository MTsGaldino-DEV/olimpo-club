// Porta de entrada das páginas e ações do painel: sessão do dono (vale a RLS) e a barbearia dele.
import { redirect } from "next/navigation";
import { cache } from "react";
import { agoraDemo } from "../relogio.ts";
import { criarClienteServidor } from "../supabase/servidor.ts";
import { carregarBarbearia, dados } from "./carregar.ts";

/** A barbearia sai sempre da sessão, nunca de um id vindo do navegador. Sem sessão, vai para o login. */
export const barbeariaDoDono = cache(async () => {
  const db = await criarClienteServidor();
  const dono = (await db.auth.getClaims()).data?.claims.sub;
  if (!dono) redirect("/login");
  const minha = dados(await db.from("barbearias").select("id").eq("dono_id", dono).maybeSingle());
  const barbearia = minha && (await carregarBarbearia(db, { id: minha.id }));
  if (!barbearia) redirect("/login");
  const planos = await db.from("planos").select("id").eq("barbearia_id", barbearia.id).eq("ativo", true).limit(1);
  return { db, barbearia, agora: agoraDemo(barbearia.deslocamentoDias), temPlano: dados(planos)!.length > 0 };
});
