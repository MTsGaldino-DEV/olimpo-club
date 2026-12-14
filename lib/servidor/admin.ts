// Tela do operador. As funções recebem o cliente de chave secreta, que ignora a RLS: quem chama
// passa antes por `exigirAdmin`, e o que chega do navegador é conferido aqui.
import type { SupabaseClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { automacoesPadrao, EXPEDIENTE_PADRAO, logoDe, senhaProvisoria, slugDe } from "../nova-barbearia.ts";
import { criarClienteServidor } from "../supabase/servidor.ts";
import { achado, dados, todas } from "./carregar.ts";
import { objeto, type Resposta } from "./painel-agenda.ts";

/** O papel está em `app_metadata`, que o próprio usuário não grava. */
export const ehAdmin = (claims: { app_metadata?: object } | null | undefined): boolean =>
  (claims?.app_metadata as { papel?: unknown } | undefined)?.papel === "admin";

export async function exigirAdmin(): Promise<void> {
  const db = await criarClienteServidor();
  if (!ehAdmin((await db.auth.getClaims()).data?.claims)) redirect("/login");
}

/** Telas do sistema: uma barbearia com esse endereço ficaria escondida atrás delas. */
const RESERVADOS = ["admin", "suspensa", "login", "painel", "api"];
const COR = "#c8902a";
const SUMIU = "Barbearia não encontrada.";
const SLUG_EM_USO = "Esse endereço já está em uso.";

export type PedidoNovaBarbearia = { nome: string; slug: string; email: string; cidade: string };
export type ComSenha = { ok: true; senha: string } | { ok: false; mensagem: string };

const negar = (mensagem: string) => ({ ok: false as const, mensagem });
const limpo = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export async function criarBarbearia(db: SupabaseClient, pedido: PedidoNovaBarbearia): Promise<ComSenha> {
  const p = objeto(pedido);
  const [nome, cidade] = [limpo(p.nome), limpo(p.cidade)];
  const slug = limpo(p.slug) || slugDe(nome);
  const email = limpo(p.email).toLowerCase();
  if (!nome || nome.length > 60) return negar("O nome vai de 1 a 60 caracteres.");
  if (cidade.length > 60) return negar("A cidade vai até 60 caracteres.");
  if (!/^[a-z0-9-]{3,40}$/.test(slug)) return negar("O endereço tem de 3 a 40 letras minúsculas, números ou hífens.");
  if (RESERVADOS.includes(slug)) return negar("Esse endereço é usado pelo sistema.");
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return negar("E-mail inválido.");
  if (dados(await db.from("barbearias").select("id").eq("slug", slug).maybeSingle())) return negar(SLUG_EM_USO);

  const senha = senhaProvisoria();
  const conta = await db.auth.admin.createUser({ email, password: senha, email_confirm: true });
  if (conta.error?.code === "email_exists") return negar("Esse e-mail já tem conta.");
  if (conta.error) throw new Error(`createUser: ${conta.error.message}`);
  const donoId = conta.data.user.id;

  try {
    const loja = await db
      .from("barbearias")
      .insert({
        slug,
        nome,
        cidade,
        cor: COR,
        logo_svg: logoDe(nome, COR),
        expediente: EXPEDIENTE_PADRAO,
        demo: false,
        dono_id: donoId,
      })
      .select("id")
      .single();
    // outro cadastro pegou o endereço entre a conferência e a gravação
    if (loja.error?.code === "23505") {
      await desfazer(db, donoId);
      return negar(SLUG_EM_USO);
    }
    const barbeariaId = dados(loja)!.id as string;
    dados(await db.from("automacoes").insert(automacoesPadrao().map((a) => ({ ...a, barbearia_id: barbeariaId }))));
    return { ok: true, senha };
  } catch (erro) {
    await desfazer(db, donoId);
    throw erro;
  }
}

/** Criação pela metade: a barbearia sai primeiro (as automações vão junto), depois a conta. */
async function desfazer(db: SupabaseClient, donoId: string): Promise<void> {
  // a conta é nova: a única barbearia que pode ser dela é a desta criação
  const loja = await db.from("barbearias").delete().eq("dono_id", donoId);
  const conta = await db.auth.admin.deleteUser(donoId);
  const falha = loja.error ?? conta.error;
  if (falha) console.error(`Sobrou cadastro pela metade (conta ${donoId}): ${falha.message}`);
}

export type BarbeariaAdmin = {
  id: string;
  slug: string;
  nome: string;
  demo: boolean;
  ativa: boolean;
  criadoEm: string;
  email: string;
};

export async function listarBarbearias(db: SupabaseClient): Promise<BarbeariaAdmin[]> {
  const lojas = await todas<{ id: string; slug: string; nome: string; demo: boolean; ativa: boolean; criado_em: string; dono_id: string | null }>(
    () => db.from("barbearias").select("id, slug, nome, demo, ativa, criado_em, dono_id").order("criado_em").order("id"),
  );
  // ponytail: uma consulta de conta por barbearia; trocar por uma view quando forem centenas
  return Promise.all(
    lojas.map(async ({ criado_em, dono_id, ...loja }) => {
      const conta = dono_id ? await db.auth.admin.getUserById(dono_id) : null;
      if (conta?.error) throw new Error(`getUserById: ${conta.error.message}`);
      return { ...loja, criadoEm: criado_em, email: conta?.data.user?.email ?? "" };
    }),
  );
}

// a demonstração não se suspende nem troca de senha: o filtro `demo = false` vale no servidor

export async function definirAtiva(db: SupabaseClient, id: string, ativa: boolean): Promise<Resposta> {
  if (typeof id !== "string" || typeof ativa !== "boolean") return negar(SUMIU);
  const mudadas = achado(await db.from("barbearias").update({ ativa }).eq("id", id).eq("demo", false).select("id"));
  return mudadas?.length ? { ok: true } : negar(SUMIU);
}

export async function novaSenha(db: SupabaseClient, id: string): Promise<ComSenha> {
  if (typeof id !== "string") return negar(SUMIU);
  const loja = achado(await db.from("barbearias").select("dono_id").eq("id", id).eq("demo", false).maybeSingle());
  if (!loja?.dono_id) return negar(SUMIU);
  const senha = senhaProvisoria();
  const r = await db.auth.admin.updateUserById(loja.dono_id, { password: senha });
  if (r.error) throw new Error(`updateUserById: ${r.error.message}`);
  return { ok: true, senha };
}
