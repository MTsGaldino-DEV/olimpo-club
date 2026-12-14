// Leituras do banco para o servidor. O cliente admin ignora a RLS: toda consulta filtra por barbearia.
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDias, hhmm, limparWhatsapp, minutos } from "../horarios.ts";
import { cicloInicio } from "../plano.ts";
import { doBanco, paraBanco } from "../relogio.ts";
import type { Assinatura, Barbeiro, Expediente, Ocupado, Plano, Servico } from "../tipos.ts";

type Resposta<T> = { data: T; error: { code?: string; message: string } | null };

/** Erro de banco estoura, sempre: numa escrita ou numa lista, engolir viraria dado perdido ou agenda livre. */
export function dados<T>(r: Resposta<T>): T | null {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

/** Só para buscar uma linha por id vindo de fora: id malformado (22P02) conta como "não achou". */
export const achado = <T>(r: Resposta<T>): T | null => (r.error?.code === "22P02" ? null : dados(r));

export type BarbeariaDados = {
  id: string;
  slug: string;
  nome: string;
  cidade: string;
  endereco: string;
  cor: string;
  logoSvg: string;
  nota: number;
  avaliacoes: number;
  expediente: Expediente;
  links: { rotulo: string; url: string }[];
  deslocamentoDias: number;
  retornoDias: number;
};

export async function carregarBarbearia(
  db: SupabaseClient,
  filtro: { slug: string } | { id: string },
): Promise<BarbeariaDados | null> {
  const consulta = db
    .from("barbearias")
    .select("id, slug, nome, cidade, endereco, cor, logo_svg, nota, avaliacoes, expediente, links, deslocamento_dias, retorno_dias");
  const b = achado(await ("slug" in filtro ? consulta.eq("slug", filtro.slug) : consulta.eq("id", filtro.id)).maybeSingle());
  if (!b) return null;
  const { logo_svg, deslocamento_dias, retorno_dias, ...resto } = b;
  return { ...resto, logoSvg: logo_svg, deslocamentoDias: deslocamento_dias, retornoDias: retorno_dias };
}

const COLUNAS_PLANO = "id, nome, preco, tipo, cortesMes:cortes_mes, servicoIds:servico_ids";

export async function carregarCatalogo(
  db: SupabaseClient,
  barbeariaId: string,
): Promise<{ barbeiros: Barbeiro[]; servicos: Servico[]; planos: Plano[] }> {
  const ativos = (tabela: string, colunas: string, ordem: string) =>
    db.from(tabela).select(colunas).eq("barbearia_id", barbeariaId).eq("ativo", true).order(ordem);
  const [barbeiros, servicos, planos] = await Promise.all([
    ativos("barbeiros", "id, nome, cor", "ordem"),
    ativos("servicos", "id, nome, tipo, preco, min, itens", "ordem"),
    ativos("planos", COLUNAS_PLANO, "preco"), // planos não têm coluna `ordem`
  ]);
  return {
    barbeiros: (dados(barbeiros) ?? []) as unknown as Barbeiro[],
    servicos: (dados(servicos) ?? []) as unknown as Servico[],
    planos: (dados(planos) ?? []) as unknown as Plano[],
  };
}

/** Um intervalo local vira um `Ocupado` por dia, recortado em [de, ate]: as regras de horário olham dia a dia. */
function porDia(barbeiroId: string, inicio: string, fim: string, de: string, ate: string): Ocupado[] {
  const partes: Ocupado[] = [];
  const primeiro = inicio.slice(0, 10) > de ? inicio.slice(0, 10) : de;
  for (let dia = primeiro; dia <= ate && `${dia}T00:00` < fim; dia = addDias(dia, 1)) {
    const a = inicio.startsWith(dia) ? minutos(inicio.slice(11)) : 0;
    const b = fim.startsWith(dia) ? minutos(fim.slice(11)) : 1440;
    partes.push({ barbeiroId, inicio: `${dia}T${hhmm(a)}`, min: b - a });
  }
  return partes;
}

/** `de` e `ate` são dias "YYYY-MM-DD", inclusive. */
export async function carregarOcupacao(
  db: SupabaseClient,
  barbeariaId: string,
  de: string,
  ate: string,
  ignorarId?: string,
): Promise<Ocupado[]> {
  // ponytail: o PostgREST corta em 1000 linhas; paginar se um intervalo longo passar disso.
  const noIntervalo = (tabela: string) =>
    db
      .from(tabela)
      .select("id, barbeiro_id, inicio, fim")
      .eq("barbearia_id", barbeariaId)
      .lt("inicio", paraBanco(`${addDias(ate, 1)}T00:00`))
      .gt("fim", paraBanco(`${de}T00:00`));
  let marcados = noIntervalo("agendamentos").neq("status", "cancelado");
  if (ignorarId) marcados = marcados.neq("id", ignorarId);
  const [agendamentos, bloqueios, barbeiros] = await Promise.all([
    marcados,
    noIntervalo("bloqueios"),
    db.from("barbeiros").select("id").eq("barbearia_id", barbeariaId).eq("ativo", true),
  ]);
  const todos = (dados(barbeiros) ?? []).map((b) => b.id as string);
  return [...(dados(agendamentos) ?? []), ...(dados(bloqueios) ?? [])].flatMap((l) =>
    (l.barbeiro_id ? [l.barbeiro_id as string] : todos).flatMap((id) =>
      porDia(id, doBanco(l.inicio), doBanco(l.fim), de, ate),
    ),
  );
}

export async function acharCliente(
  db: SupabaseClient,
  barbeariaId: string,
  whatsapp: string,
): Promise<{ id: string; nome: string; nascimento: string | null } | null> {
  const numero = limparWhatsapp(whatsapp);
  if (!numero) return null;
  return dados(
    await db.from("clientes").select("id, nome, nascimento").eq("barbearia_id", barbeariaId).eq("whatsapp", numero).maybeSingle(),
  );
}

/**
 * `dia` é o dia do atendimento, não o de hoje: a cota é a do ciclo que contém esse dia.
 * Plano vencido não se decide aqui: `aplicarPlano` recebe o hoje da demo.
 */
export async function planoDoCliente(
  db: SupabaseClient,
  barbeariaId: string,
  clienteId: string,
  dia: string,
): Promise<{ plano: Plano | null; assinatura: Assinatura | null; usadosNoCiclo: number }> {
  const assinatura = dados(
    await db
      .from("assinaturas")
      .select("id, clienteId:cliente_id, planoId:plano_id, inicio, venceEm:vence_em, situacao")
      .eq("barbearia_id", barbeariaId)
      .eq("cliente_id", clienteId)
      .eq("situacao", "ativa")
      .maybeSingle(),
  ) as Assinatura | null;
  if (!assinatura) return { plano: null, assinatura: null, usadosNoCiclo: 0 };
  const ciclo = cicloInicio(assinatura.inicio, dia);
  const [plano, usos] = await Promise.all([
    db.from("planos").select(COLUNAS_PLANO).eq("barbearia_id", barbeariaId).eq("id", assinatura.planoId).maybeSingle(),
    db
      .from("agendamentos")
      .select("inicio")
      .eq("barbearia_id", barbeariaId)
      .eq("cliente_id", clienteId)
      .eq("usou_plano", true)
      .neq("status", "cancelado")
      .gte("inicio", paraBanco(`${ciclo}T00:00`)),
  ]);
  const usadosNoCiclo = (dados(usos) ?? []).filter(
    (u) => cicloInicio(assinatura.inicio, doBanco(u.inicio).slice(0, 10)) === ciclo,
  ).length;
  return { plano: dados(plano) as unknown as Plano | null, assinatura, usadosNoCiclo };
}
