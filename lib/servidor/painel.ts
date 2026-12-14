// Porta de entrada das páginas e ações do painel: sessão do dono (vale a RLS) e a barbearia dele.
import { redirect } from "next/navigation";
import { cache } from "react";
import { agoraDemo } from "../relogio.ts";
import { criarClienteServidor } from "../supabase/servidor.ts";
import { carregarBarbearia, dados } from "./carregar.ts";

/**
 * A barbearia sai sempre da sessão, nunca de um id vindo do navegador. Sem sessão vai para o login;
 * o operador vai para a tela dele e o dono suspenso, para `/suspensa`.
 */
export const barbeariaDoDono = cache(async () => {
  const db = await criarClienteServidor();
  const sessao = (await db.auth.getClaims()).data?.claims;
  if (!sessao) redirect("/login");
  if (sessao.app_metadata?.papel === "admin") redirect("/admin");
  const minha = dados(await db.from("barbearias").select("id").eq("dono_id", sessao.sub).maybeSingle());
  const barbearia = minha && (await carregarBarbearia(db, { id: minha.id }));
  if (!barbearia) redirect("/login?erro=sem-barbearia");
  if (!barbearia.ativa) redirect("/suspensa");
  const planos = await db.from("planos").select("id").eq("barbearia_id", barbearia.id).eq("ativo", true).limit(1);
  return { db, barbearia, agora: agoraDemo(barbearia.deslocamentoDias), temPlano: dados(planos)!.length > 0 };
});

/** Porta do que só existe na demonstração (páginas e ações): em barbearia real, volta para a agenda. */
export async function donoDaDemo() {
  const dono = await barbeariaDoDono();
  if (!dono.barbearia.demo) redirect("/painel");
  return dono;
}
