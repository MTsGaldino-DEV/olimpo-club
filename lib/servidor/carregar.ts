// Leituras do banco para o servidor. O cliente admin ignora a RLS: toda consulta filtra por barbearia.
import type { SupabaseClient } from "@supabase/supabase-js";
import { cadastro } from "../aparelho.ts";
import { addDias, hhmm, limparWhatsapp, minutos } from "../horarios.ts";
import { cicloInicio, usosNoCiclo } from "../plano.ts";
import { agoraDemo, doBanco, paraBanco } from "../relogio.ts";
import { somar } from "../servicos.ts";
import type { Assinatura, Barbeiro, Expediente, Ocupado, Plano, Servico } from "../tipos.ts";

type Resposta<T> = { data: T; error: { code?: string; message: string } | null };

/** Erro de banco estoura, sempre: numa escrita ou numa lista, engolir viraria dado perdido ou agenda livre. */
export function dados<T>(r: Resposta<T>): T | null {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

/** Só para buscar uma linha por id vindo de fora: id malformado (22P02) conta como "não achou". */
export const achado = <T>(r: Resposta<T>): T | null => (r.error?.code === "22P02" ? null : dados(r));

/**
 * Todas as linhas: o PostgREST corta cada resposta (1000) sem avisar. `consulta` monta a busca do zero a
 * cada página e precisa de ordem estável.
 */
export async function todas<T>(consulta: () => { range(de: number, ate: number): PromiseLike<Resposta<unknown>> }): Promise<T[]> {
  const linhas: T[] = [];
  for (;;) {
    const pagina = dados(await consulta().range(linhas.length, linhas.length + 999)) as T[] | null;
    if (!pagina?.length) return linhas;
    linhas.push(...pagina);
  }
}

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
  /** Demonstração: relógio simulado, avisos, conversas e simulador. */
  demo: boolean;
  /** false: suspensa pelo operador. */
  ativa: boolean;
};

export async function carregarBarbearia(
  db: SupabaseClient,
  filtro: { slug: string } | { id: string },
): Promise<BarbeariaDados | null> {
  const consulta = db
    .from("barbearias")
    .select("id, slug, nome, cidade, endereco, cor, logo_svg, nota, avaliacoes, expediente, links, deslocamento_dias, retorno_dias, demo, ativa");
  const b = achado(await ("slug" in filtro ? consulta.eq("slug", filtro.slug) : consulta.eq("id", filtro.id)).maybeSingle());
  if (!b) return null;
  const { logo_svg, deslocamento_dias, retorno_dias, ...resto } = b;
  return { ...resto, logoSvg: logo_svg, deslocamentoDias: deslocamento_dias, retornoDias: retorno_dias };
}

/** Endereço pelo qual o pedido chegou. */
export const origemDe = (h: Pick<Headers, "get">) =>
  `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host")}`;

// importado só na hora: assim `lib/` continua abrindo no `node --test`
const cabecalhosDoPedido = async (): Promise<Pick<Headers, "get">> => (await import("next/headers.js")).headers();

/**
 * Endereço público de uma barbearia real: `SITE_URL`, definida na hospedagem; sem ela, o endereço do pedido.
 * Fora de um pedido (scripts, testes), o local.
 */
export async function linkDaBarbearia(slug: string, cabecalhos = cabecalhosDoPedido) {
  let origem = process.env.SITE_URL?.replace(/\/+$/, "");
  if (!origem) origem = await cabecalhos().then(origemDe, () => "http://localhost:3000");
  return `${origem}/${slug}`;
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
  // paginado: linha cortada seria horário tomado oferecido como livre
  const noIntervalo = (tabela: string) =>
    db
      .from(tabela)
      .select("id, barbeiro_id, inicio, fim")
      .eq("barbearia_id", barbeariaId)
      .lt("inicio", paraBanco(`${addDias(ate, 1)}T00:00`))
      .gt("fim", paraBanco(`${de}T00:00`))
      .order("id");
  const marcados = () => {
    const q = noIntervalo("agendamentos").neq("status", "cancelado");
    return ignorarId ? q.neq("id", ignorarId) : q;
  };
  type Linha = { barbeiro_id: string | null; inicio: string; fim: string };
  const [agendamentos, bloqueios, barbeiros] = await Promise.all([
    todas<Linha>(marcados),
    todas<Linha>(() => noIntervalo("bloqueios")),
    db.from("barbeiros").select("id").eq("barbearia_id", barbeariaId).eq("ativo", true),
  ]);
  const todos = (dados(barbeiros) ?? []).map((b) => b.id as string);
  return [...agendamentos, ...bloqueios].flatMap((l) =>
    (l.barbeiro_id ? [l.barbeiro_id] : todos).flatMap((id) =>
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
 * O aparelho pode ver nome e plano do número? Só se foi ele que criou o cadastro: senão bastaria marcar com o
 * número dos outros.
 * ponytail: cadastro feito pelo painel ou importado nunca é reconhecido; só com código no WhatsApp.
 */
export async function cadastroDoAparelho(db: SupabaseClient, barbeariaId: string, whatsapp: string, ids: string[]) {
  const cliente = await acharCliente(db, barbeariaId, whatsapp);
  return !!cliente && ids.includes(cadastro(cliente.id));
}

/** Soma dos serviços do horário, sem plano: o que vê quem não é o aparelho do cadastro. Inclui serviço desativado. */
export async function precoDeTabela(db: SupabaseClient, barbeariaId: string, agendamentoId: string): Promise<number> {
  const [agendamento, servicos] = await Promise.all([
    db.from("agendamentos").select("servico_ids").eq("barbearia_id", barbeariaId).eq("id", agendamentoId).single(),
    db.from("servicos").select("id, preco, min").eq("barbearia_id", barbeariaId),
  ]);
  return somar(dados(agendamento)!.servico_ids, dados(servicos) as Servico[]).preco;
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
  const dias = (dados(usos) ?? []).map((u) => doBanco(u.inicio).slice(0, 10));
  const usadosNoCiclo = usosNoCiclo(assinatura.inicio, dias, ciclo);
  return { plano: dados(plano) as unknown as Plano | null, assinatura, usadosNoCiclo };
}

/**
 * Horários `marcado` do cliente que ainda não começaram, do mais próximo ao mais distante.
 * Número sem cadastro: lista vazia. Barbeiro e serviços desativados continuam com nome.
 */
export async function carregarProximos(
  db: SupabaseClient,
  barbearia: { id: string; deslocamentoDias: number },
  whatsapp: string,
): Promise<
  { id: string; inicio: string; min: number; barbeiroId: string; barbeiro: string; servicos: string[]; total: number; tabela: number }[]
> {
  const cliente = await acharCliente(db, barbearia.id, whatsapp);
  if (!cliente) return [];
  const daLoja = (tabela: string, colunas: string) => db.from(tabela).select(colunas).eq("barbearia_id", barbearia.id);
  const [agendamentos, barbeiros, servicos] = await Promise.all([
    db
      .from("agendamentos")
      .select("id, barbeiro_id, inicio, fim, total, servico_ids")
      .eq("barbearia_id", barbearia.id)
      .eq("cliente_id", cliente.id)
      .eq("status", "marcado")
      .gt("inicio", paraBanco(agoraDemo(barbearia.deslocamentoDias)))
      .order("inicio"),
    daLoja("barbeiros", "id, nome"),
    daLoja("servicos", "id, nome, preco, min"),
  ]);
  const catalogo = (dados(servicos) ?? []) as unknown as Servico[];
  const equipe = (dados(barbeiros) ?? []) as unknown as Barbeiro[];
  const nome = new Map([...equipe, ...catalogo].map((l) => [l.id, l.nome]));
  return (dados(agendamentos) ?? []).map((a) => ({
    id: a.id,
    inicio: doBanco(a.inicio),
    min: (Date.parse(a.fim) - Date.parse(a.inicio)) / 60_000,
    barbeiroId: a.barbeiro_id,
    barbeiro: nome.get(a.barbeiro_id)!,
    servicos: (a.servico_ids as string[]).map((id) => nome.get(id)!),
    total: Number(a.total),
    tabela: somar(a.servico_ids, catalogo).preco,
  }));
}
