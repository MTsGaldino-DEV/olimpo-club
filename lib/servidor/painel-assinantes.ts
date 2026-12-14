// Planos e assinantes do painel. Como em painel-agenda.ts: o cliente tem a sessão do dono (vale a RLS),
// a barbearia vem da sessão e o resto chega do navegador, com tipo e posse conferidos aqui.
import type { SupabaseClient } from "@supabase/supabase-js";
import { diaDaAgenda } from "../agenda.ts";
import { addDias } from "../horarios.ts";
import { cicloInicio, usosNoCiclo } from "../plano.ts";
import { addMeses, doBanco, hojeDemo, paraBanco } from "../relogio.ts";
import { aoEvento } from "../sequencia.ts";
import { achado, dados } from "./carregar.ts";
import { objeto, recusa, type Resposta } from "./painel-agenda.ts";

type Barbearia = { id: string; deslocamentoDias: number };
export type PedidoPlano = {
  id?: string;
  nome: string;
  preco: number;
  tipo: "cortes" | "livre";
  cortesMes: number | null;
  servicoIds: string[];
};
export type PedidoAssinatura = { clienteId: string; planoId: string; inicio: string };
export type Assinante = {
  id: string;
  cliente: string;
  planoId: string;
  plano: string;
  cortesMes: number | null; // null: à vontade
  usados: number;
  venceEm: string;
  situacao: "vencido" | "em_dia" | "cancelado";
};

const PLANO_SUMIU = "Plano não encontrado.";
const ASSINATURA_SUMIU = "Assinatura ativa não encontrada.";

export async function gravarPlano(db: SupabaseClient, barbeariaId: string, pedido: unknown): Promise<Resposta> {
  const { id, nome, preco, tipo, cortesMes, servicoIds } = objeto(pedido);
  if (typeof nome !== "string" || !nome.trim() || nome.trim().length > 60) return recusa("O nome vai de 1 a 60 caracteres.");
  if (typeof preco !== "number" || !(preco >= 0.01 && preco <= 99999)) return recusa("Preço inválido.");
  if (tipo !== "cortes" && tipo !== "livre") return recusa("Tipo de plano inválido.");
  const porCortes = tipo === "cortes";
  if (porCortes && !(typeof cortesMes === "number" && Number.isInteger(cortesMes) && cortesMes >= 1 && cortesMes <= 31))
    return recusa("Os cortes por mês vão de 1 a 31.");
  if (!Array.isArray(servicoIds) || !servicoIds.length || !servicoIds.every((s) => typeof s === "string"))
    return recusa("Escolha os serviços incluídos.");
  // `servico_ids` não tem chave estrangeira: a posse é conferida aqui. Combo fica de fora (o plano cobre as partes).
  const meus = achado(
    await db.from("servicos").select("id").eq("barbearia_id", barbeariaId).eq("ativo", true).is("itens", null).in("id", servicoIds),
  );
  if (meus?.length !== servicoIds.length) return recusa("Escolha os serviços incluídos.");

  const linha = { nome: nome.trim(), preco, tipo, cortes_mes: porCortes ? cortesMes : null, servico_ids: servicoIds };
  if (id === undefined) {
    dados(await db.from("planos").insert({ barbearia_id: barbeariaId, ...linha }));
    return { ok: true };
  }
  const mudados =
    typeof id === "string" &&
    achado(await db.from("planos").update(linha).eq("barbearia_id", barbeariaId).eq("id", id).select("id"));
  return mudados && mudados.length ? { ok: true } : recusa(PLANO_SUMIU);
}

export async function criarAssinatura(db: SupabaseClient, barbearia: Barbearia, pedido: unknown): Promise<Resposta> {
  const { clienteId, planoId, inicio } = objeto(pedido);
  const hoje = hojeDemo(barbearia.deslocamentoDias);
  // início no futuro valeria já: o agendamento não olha o `inicio`
  if (!diaDaAgenda(inicio) || inicio > hoje || inicio < addMeses(hoje, -12))
    return recusa("O começo precisa ser de hoje ou dos últimos 12 meses.");
  const meu = async (tabela: string, id: unknown) =>
    typeof id === "string" &&
    !!achado(await db.from(tabela).select("id").eq("barbearia_id", barbearia.id).eq("id", id).maybeSingle());
  if (!(await meu("clientes", clienteId))) return recusa("Escolha um cliente.");
  if (!(await meu("planos", planoId))) return recusa(PLANO_SUMIU);
  const r = await db.from("assinaturas").insert({
    barbearia_id: barbearia.id,
    cliente_id: clienteId,
    plano_id: planoId,
    inicio,
    vence_em: addMeses(inicio, 1),
  });
  if (r.error?.code === "23505") return recusa("Esse cliente já tem um plano ativo.");
  dados(r);
  return { ok: true };
}

async function acharAtiva(db: SupabaseClient, barbeariaId: string, id: unknown): Promise<{ id: string; vence_em: string } | null> {
  if (typeof id !== "string") return null;
  return achado(
    await db
      .from("assinaturas")
      .select("id, vence_em")
      .eq("barbearia_id", barbeariaId)
      .eq("id", id)
      .eq("situacao", "ativa")
      .maybeSingle(),
  );
}

export async function pagarAssinatura(db: SupabaseClient, barbearia: Barbearia, id: unknown): Promise<Resposta> {
  const ativa = await acharAtiva(db, barbearia.id, id);
  if (!ativa) return recusa(ASSINATURA_SUMIU);
  const pagas = dados(
    await db
      .from("assinaturas")
      .update({ vence_em: addMeses(ativa.vence_em, 1) })
      .eq("barbearia_id", barbearia.id)
      .eq("id", ativa.id)
      .eq("situacao", "ativa")
      .eq("vence_em", ativa.vence_em) // dois cliques ao mesmo tempo não somam dois meses
      .select("id"),
  );
  if (!pagas?.length) return recusa("Essa assinatura acabou de mudar. Confira o vencimento.");
  await avisarCobranca(db, barbearia, ativa.id, "pago");
  return { ok: true };
}

export async function encerrarAssinatura(db: SupabaseClient, barbearia: Barbearia, id: unknown): Promise<Resposta> {
  const ativa = await acharAtiva(db, barbearia.id, id);
  if (!ativa) return recusa(ASSINATURA_SUMIU);
  dados(await db.from("assinaturas").update({ situacao: "cancelada" }).eq("barbearia_id", barbearia.id).eq("id", ativa.id));
  await avisarCobranca(db, barbearia, ativa.id, "cancelou_plano");
  return { ok: true };
}

/**
 * Sequência de plano vencido desta assinatura, ainda na sequência ou já respondida (ver `aoEvento`).
 * A assinatura já está gravada: falha aqui só vai para o log, senão o "tente de novo" somaria outro mês.
 */
async function avisarCobranca(db: SupabaseClient, barbearia: Barbearia, assinaturaId: string, evento: "pago" | "cancelou_plano") {
  const r = await db
    .from("sequencias")
    .update({ estado: aoEvento("na_sequencia", evento), encerrada_em: hojeDemo(barbearia.deslocamentoDias), rascunho: null })
    .eq("barbearia_id", barbearia.id)
    .eq("referencia_id", assinaturaId) // só plano_vencido aponta para assinatura
    .in("estado", ["na_sequencia", "respondeu"]);
  if (r.error) console.error("avisarCobranca:", r.error.message);
}

const ORDEM = { vencido: 0, em_dia: 1, cancelado: 2 };

/** Vencidos primeiro, depois quem vence antes. "Uso no mês" é o do ciclo que contém `hoje`, como no agendamento. */
export async function carregarAssinantes(db: SupabaseClient, barbeariaId: string, hoje: string): Promise<Assinante[]> {
  // ponytail: o PostgREST corta em 1000 linhas (assinaturas, com as canceladas, e usos de dois meses); paginar se passar.
  const [assinaturas, usos] = await Promise.all([
    db
      .from("assinaturas")
      .select("id, cliente_id, plano_id, inicio, vence_em, situacao, clientes(nome), planos(nome, tipo, cortes_mes)")
      .eq("barbearia_id", barbeariaId),
    // um ciclo que contém hoje começou há no máximo 31 dias e acaba em no máximo 31
    db
      .from("agendamentos")
      .select("cliente_id, inicio")
      .eq("barbearia_id", barbeariaId)
      .eq("usou_plano", true)
      .neq("status", "cancelado")
      .gte("inicio", paraBanco(`${addDias(hoje, -31)}T00:00`))
      .lt("inicio", paraBanco(`${addDias(hoje, 32)}T00:00`)),
  ]);
  const porCliente = new Map<string, string[]>();
  for (const u of dados(usos) ?? []) {
    const dias = porCliente.get(u.cliente_id) ?? [];
    porCliente.set(u.cliente_id, [...dias, doBanco(u.inicio).slice(0, 10)]);
  }
  type Linha = {
    id: string;
    cliente_id: string;
    plano_id: string;
    inicio: string;
    vence_em: string;
    situacao: "ativa" | "cancelada";
    clientes: { nome: string };
    planos: { nome: string; tipo: "cortes" | "livre"; cortes_mes: number | null };
  };
  return ((dados(assinaturas) ?? []) as unknown as Linha[])
    .map((a): Assinante => ({
      id: a.id,
      cliente: a.clientes.nome,
      planoId: a.plano_id,
      plano: a.planos.nome,
      cortesMes: a.planos.cortes_mes,
      usados: usosNoCiclo(a.inicio, porCliente.get(a.cliente_id) ?? [], cicloInicio(a.inicio, hoje)),
      venceEm: a.vence_em,
      situacao: a.situacao === "cancelada" ? "cancelado" : hoje > a.vence_em ? "vencido" : "em_dia",
    }))
    .sort((a, b) => ORDEM[a.situacao] - ORDEM[b.situacao] || a.venceEm.localeCompare(b.venceEm) || a.cliente.localeCompare(b.cliente));
}
