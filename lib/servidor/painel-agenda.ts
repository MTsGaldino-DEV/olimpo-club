// O que o dono faz na agenda. O cliente tem a sessão dele (vale a RLS) e a barbearia vem da sessão;
// o resto chega do navegador e pode ser qualquer coisa: tipo e posse são conferidos aqui.
import type { SupabaseClient } from "@supabase/supabase-js";
import { diaDaAgenda } from "../agenda.ts";
import { limparWhatsapp } from "../horarios.ts";
import { agoraDemo, doBanco, paraBanco } from "../relogio.ts";
import { agendar, cancelar, type Resultado } from "./agendar.ts";
import { achado, acharCliente, dados } from "./carregar.ts";

export type Resposta = { ok: boolean; mensagem?: string };
export type PedidoBloqueio = { barbeiroId: string | null; dia: string; de: string; ate: string; motivo: string };
export type PedidoEncaixe = {
  clienteId?: string;
  novo?: { nome: string; whatsapp: string };
  barbeiroId: string;
  inicio: string;
  servicoIds: string[];
};
export type ClienteAchado = { id: string; nome: string; whatsapp: string };

export const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
export const recusa = (mensagem: string): Resposta => ({ ok: false, mensagem });
const invalido = (mensagem: string): Resultado => ({ ok: false, erro: "invalido", mensagem });
const NAO_ENCONTRADO = "Agendamento não encontrado.";
export const objeto = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});

export async function criarBloqueio(db: SupabaseClient, barbeariaId: string, pedido: unknown): Promise<Resposta> {
  const { barbeiroId, dia, de, ate, motivo } = objeto(pedido);
  if (!diaDaAgenda(dia)) return recusa("Dia inválido.");
  if (typeof de !== "string" || typeof ate !== "string" || !HORA.test(de) || !HORA.test(ate)) return recusa("Horário inválido.");
  if (ate <= de) return recusa("O fim precisa ser depois do começo.");
  if (typeof motivo !== "string" || motivo.trim().length > 60) return recusa("O motivo vai até 60 caracteres.");
  if (barbeiroId !== null) {
    const barbeiro =
      typeof barbeiroId === "string" &&
      achado(
        await db.from("barbeiros").select("id").eq("barbearia_id", barbeariaId).eq("id", barbeiroId).eq("ativo", true).maybeSingle(),
      );
    if (!barbeiro) return recusa("Barbeiro inválido.");
  }
  dados(
    await db.from("bloqueios").insert({
      barbearia_id: barbeariaId,
      barbeiro_id: barbeiroId,
      inicio: paraBanco(`${dia}T${de}`),
      fim: paraBanco(`${dia}T${ate}`),
      motivo: motivo.trim(),
    }),
  );
  return { ok: true };
}

/**
 * O `ilike` de uma busca por nome ou, se só vierem números e pontuação de telefone, pelo WhatsApp. É um filtro
 * de uma coluna só (nunca `.or()`): vírgula e parêntese digitados não viram sintaxe. Null: nada a buscar.
 */
export function filtroDeBusca(q: unknown): { coluna: "nome" | "whatsapp"; padrao: string; tamanho: number } | null {
  // o PostgREST troca * por % no like, sem escape possível: sai do texto
  const texto = typeof q === "string" ? q.replaceAll("*", "").trim().slice(0, 60) : "";
  const digitos = texto.replace(/\D/g, "");
  if (!texto) return null;
  if (digitos && /^[\d\s()+.-]*$/.test(texto))
    return { coluna: "whatsapp", padrao: `%${limparWhatsapp(digitos) ?? digitos}%`, tamanho: digitos.length };
  // o que foi digitado é texto, não curinga
  return { coluna: "nome", padrao: `%${texto.replace(/[\\%_]/g, "\\$&")}%`, tamanho: texto.length };
}

/** Até 8, a partir de 2 caracteres (ou dígitos). */
export async function procurarClientes(db: SupabaseClient, barbeariaId: string, q: unknown): Promise<ClienteAchado[]> {
  const filtro = filtroDeBusca(q);
  if (!filtro || filtro.tamanho < 2) return [];
  const clientes = db.from("clientes").select("id, nome, whatsapp").eq("barbearia_id", barbeariaId);
  return dados(await clientes.ilike(filtro.coluna, filtro.padrao).order("nome").limit(8)) ?? [];
}

export async function apagarBloqueio(db: SupabaseClient, barbeariaId: string, id: unknown): Promise<Resposta> {
  const apagados =
    typeof id === "string" &&
    achado(await db.from("bloqueios").delete().eq("barbearia_id", barbeariaId).eq("id", id).select("id"));
  return apagados && apagados.length ? { ok: true } : recusa("Bloqueio não encontrado.");
}

export async function criarEncaixe(db: SupabaseClient, barbeariaId: string, pedido: unknown): Promise<Resultado> {
  const { clienteId, novo, barbeiroId, inicio, servicoIds } = objeto(pedido);
  if (typeof barbeiroId !== "string" || typeof inicio !== "string") return invalido("Confira o barbeiro e o horário.");
  if (!Array.isArray(servicoIds) || !servicoIds.every((s) => typeof s === "string")) return invalido("Escolha serviços válidos.");

  let cliente: { id: string } | { whatsapp: string; nome: string };
  if (typeof clienteId === "string" && novo === undefined) cliente = { id: clienteId };
  else {
    const { nome, whatsapp } = objeto(novo);
    if (clienteId !== undefined || typeof nome !== "string" || typeof whatsapp !== "string")
      return invalido("Escolha um cliente ou cadastre um novo.");
    // número já cadastrado: vale o cadastro, o nome digitado não reescreve o que está lá
    const atual = await acharCliente(db, barbeariaId, whatsapp);
    cliente = atual?.nome.trim() ? { id: atual.id } : { whatsapp, nome };
  }
  return agendar(db, { barbeariaId, barbeiroId, inicio, servicoIds, cliente, origem: "encaixe", foraDaGrade: true });
}

export async function cancelarHorario(db: SupabaseClient, barbeariaId: string, id: unknown): Promise<Resposta> {
  if (typeof id !== "string") return recusa(NAO_ENCONTRADO);
  return cancelar(db, { barbeariaId, agendamentoId: id });
}

export async function registrarFalta(
  db: SupabaseClient,
  barbearia: { id: string; deslocamentoDias: number },
  id: unknown,
): Promise<Resposta> {
  if (typeof id !== "string") return recusa(NAO_ENCONTRADO);
  const ag = achado(
    await db
      .from("agendamentos")
      .select("inicio")
      .eq("barbearia_id", barbearia.id)
      .eq("id", id)
      .eq("status", "marcado")
      .maybeSingle(),
  );
  if (!ag) return recusa(NAO_ENCONTRADO);
  if (doBanco(ag.inicio) > agoraDemo(barbearia.deslocamentoDias)) return recusa("Esse horário ainda não passou.");
  const marcados = dados(
    await db
      .from("agendamentos")
      .update({ status: "faltou" })
      .eq("barbearia_id", barbearia.id)
      .eq("id", id)
      .eq("status", "marcado")
      .select("id"),
  );
  return marcados?.length ? { ok: true } : recusa(NAO_ENCONTRADO);
}
