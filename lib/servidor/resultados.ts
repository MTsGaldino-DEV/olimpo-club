// Resultado das automações no painel: lê envios, respostas, agendamentos e planos recuperados do período.
// Como em painel-agenda.ts: o cliente tem a sessão do dono (vale a RLS) e a barbearia vem da sessão.
// Os cálculos são os de ../resultados.ts.
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDias } from "../horarios.ts";
import { addMeses, diasEntre, doBanco, paraBanco } from "../relogio.ts";
import { retornos, type Ag, type Envio, type Retorno } from "../resultados.ts";
import type { TipoAutomacao } from "../tipos.ts";
import { dados, todas, type BarbeariaDados } from "./carregar.ts";

export const PERIODOS = { "7d": "7 dias", mes: "Este mês", "3m": "3 meses" } as const;
export type Periodo = keyof typeof PERIODOS;
/** Do endereço da página; o que não for um período vira "3 meses" (no começo do mês, "Este mês" viria quase vazio). */
export const lerPeriodo = (v: unknown): Periodo => (Object.keys(PERIODOS) as Periodo[]).find((p) => p === v) ?? "3m";

export type EnvioPainel = Envio & { tipo: TipoAutomacao; referenciaId: string | null; mimo: string | null };
/** Plano recuperado, no formato de um retorno para os mesmos cálculos: sem agendamento, `valor` é o preço do plano. */
export type Pago = Retorno & { plano: string };
export type Resultados = {
  envios: EnvioPainel[];
  ags: Ag[];
  /** Sequências (todas entre as de `envios`) cujo cliente escreveu de volta. */
  respondidas: string[];
  agendou: Retorno[];
  pagos: Pago[];
};

/** Primeiro dia do período. "6m" é o do gráfico: o mês atual e os cinco anteriores. */
export function inicioDoPeriodo(periodo: Periodo | "6m", hoje: string): string {
  if (periodo === "7d") return addDias(hoje, -6);
  if (periodo === "3m") return addMeses(hoje, -3);
  return `${addMeses(hoje, periodo === "6m" ? -5 : 0).slice(0, 7)}-01`;
}

/** Só o que é das automações pedidas. Os agendamentos continuam todos. */
export function recorte(d: Resultados, ...tipos: TipoAutomacao[]): Resultados {
  const envios = d.envios.filter((e) => tipos.includes(e.tipo));
  const ids = new Set(envios.map((e) => e.sequenciaId));
  return {
    envios,
    ags: d.ags,
    respondidas: d.respondidas.filter((id) => ids.has(id)),
    agendou: d.agendou.filter((r) => ids.has(r.sequenciaId)),
    pagos: d.pagos.filter((r) => ids.has(r.sequenciaId)),
  };
}

type Mensagem = {
  conversa_id: string;
  autor: "automacao" | "cliente";
  em: string;
  sequencia_id: string | null;
  passo: number;
  editada: boolean;
  mimo: string | null;
  sequencias: {
    cliente_id: string;
    referencia_id: string | null;
    estado: string;
    encerrada_em: string | null;
    automacoes: { tipo: TipoAutomacao };
  } | null;
};
type Marcacao = { id: string; cliente_id: string; criado_em: string; inicio: string; total: number; status: Ag["status"] };

/**
 * O que saiu no período e o que veio disso. Com `tipo = null`, todas as automações; com um tipo, o recorte do
 * mesmo cálculo, para a aba e a visão geral mostrarem os mesmos números.
 */
export async function dadosResultados(
  db: SupabaseClient,
  barbearia: Pick<BarbeariaDados, "id" | "retornoDias">,
  tipo: TipoAutomacao | null,
  periodo: Periodo | "6m",
  agora: string,
): Promise<Resultados> {
  const hoje = agora.slice(0, 10);
  const inicio = inicioDoPeriodo(periodo, hoje);
  const desde = paraBanco(`${inicio}T00:00`);
  // as faltas são do mês inteiro, mesmo num período menor
  const mes = `${hoje.slice(0, 7)}-01`;
  const atendidosDesde = paraBanco(`${inicio < mes ? inicio : mes}T00:00`);

  const [mensagens, marcacoes] = await Promise.all([
    todas<Mensagem>(() =>
      db
        .from("mensagens")
        .select(
          "conversa_id, autor, em, sequencia_id, passo, editada, mimo, sequencias(cliente_id, referencia_id, estado, encerrada_em, automacoes(tipo))",
        )
        .eq("barbearia_id", barbearia.id)
        .in("autor", ["automacao", "cliente"])
        .gte("em", desde)
        .order("id"),
    ),
    todas<Marcacao>(() =>
      db
        .from("agendamentos")
        .select("id, cliente_id, criado_em, inicio, total, status")
        .eq("barbearia_id", barbearia.id)
        .or(`criado_em.gte."${desde}",inicio.gte."${atendidosDesde}"`)
        .order("id"),
    ),
  ]);
  const ags = marcacoes.map(
    (m): Ag => ({
      id: m.id,
      clienteId: m.cliente_id,
      criadoEm: doBanco(m.criado_em),
      inicio: doBanco(m.inicio),
      total: Number(m.total),
      status: m.status,
    }),
  );

  // a resposta conta para a última mensagem de automação da conversa antes dela, dentro do prazo de retorno
  mensagens.sort((a, b) => Date.parse(a.em) - Date.parse(b.em));
  const envios: EnvioPainel[] = [];
  const respondidas = new Set<string>();
  const ultimaDaConversa = new Map<string, { sequenciaId: string; em: number }>();
  const cobrancas = new Map<string, { envio: EnvioPainel; encerradaEm: string }>();
  for (const m of mensagens) {
    if (m.autor === "cliente") {
      const u = ultimaDaConversa.get(m.conversa_id);
      if (u && Date.parse(m.em) - u.em <= barbearia.retornoDias * 86_400_000) respondidas.add(u.sequenciaId);
      continue;
    }
    const s = m.sequencias;
    if (!s || !m.sequencia_id) continue;
    const envio: EnvioPainel = {
      sequenciaId: m.sequencia_id,
      clienteId: s.cliente_id,
      passo: m.passo,
      em: doBanco(m.em),
      editada: m.editada,
      comMimo: !!m.mimo,
      mimo: m.mimo,
      tipo: s.automacoes.tipo,
      referenciaId: s.referencia_id,
    };
    envios.push(envio);
    ultimaDaConversa.set(m.conversa_id, { sequenciaId: m.sequencia_id, em: Date.parse(m.em) });
    // em ordem de envio: fica o último
    if (s.estado === "pago" && s.encerrada_em) cobrancas.set(m.sequencia_id, { envio, encerradaEm: s.encerrada_em });
  }

  // um agendamento vale para uma automação só; lembrete e cobrança não buscam agendamento
  const agendou = retornos(
    envios.filter((e) => e.tipo === "sumido" || e.tipo === "aniversario"),
    ags,
    barbearia.retornoDias,
  );

  const planos = cobrancas.size
    ? ((await todas<unknown>(() =>
        db.from("assinaturas").select("id, planos(nome, preco)").eq("barbearia_id", barbearia.id).order("id"),
      )) as { id: string; planos: { nome: string; preco: number } }[])
    : [];
  const planoDa = new Map(planos.map((a) => [a.id, a.planos]));
  const pagos = [...cobrancas.values()].map(({ envio, encerradaEm }): Pago => {
    const plano = planoDa.get(envio.referenciaId!);
    return {
      sequenciaId: envio.sequenciaId,
      clienteId: envio.clienteId,
      agendamentoId: "",
      passo: envio.passo,
      dias: Math.max(0, diasEntre(envio.em.slice(0, 10), encerradaEm)),
      valor: Number(plano?.preco ?? 0),
      em: `${encerradaEm}T00:00`,
      plano: plano?.nome ?? "Plano",
    };
  });

  const d: Resultados = { envios, ags, respondidas: [...respondidas], agendou, pagos };
  return tipo ? recorte(d, tipo) : d;
}

/** Dos horários que receberam lembrete, o que aconteceu com cada um. */
export function comparecimento(envios: EnvioPainel[], ags: Ag[], agora: string) {
  const porId = new Map(ags.map((a) => [a.id, a]));
  const lembrados = [...new Set(envios.map((e) => e.referenciaId))].flatMap((id) => porId.get(id ?? "") ?? []);
  const quantos = (filtro: (a: Ag) => boolean) => lembrados.filter(filtro).length;
  return {
    lembrados: lembrados.length,
    vieram: quantos((a) => a.status === "marcado" && a.inicio < agora),
    faltaram: quantos((a) => a.status === "faltou"),
    cancelaram: quantos((a) => a.status === "cancelado"),
    aVir: quantos((a) => a.status === "marcado" && a.inicio >= agora),
  };
}

export const MAX_VOLTARAM = 50;

export type Voltou = {
  sequenciaId: string;
  nome: string;
  /** Dias entre a última visita e a primeira mensagem; null sem visita anterior (e nos planos). */
  diasSumido: number | null;
  passo: number;
  editada: boolean;
  mimo: string | null;
  /** "Barbeiro · serviços" do horário marcado, ou o nome do plano pago. */
  com: string;
  valor: number;
};

/** Quem agendou ou pagou, do mais recente ao mais antigo. */
export async function quemVoltou(db: SupabaseClient, barbeariaId: string, d: Resultados): Promise<Voltou[]> {
  // ponytail: só os 50 mais recentes (os ids vão na URL); paginar se o dono quiser o resto
  const rets = [...d.agendou, ...d.pagos].sort((a, b) => b.em.localeCompare(a.em)).slice(0, MAX_VOLTARAM);
  if (!rets.length) return [];
  const planoPago = new Map(d.pagos.map((p) => [p.sequenciaId, p.plano]));
  const ids = [...new Set(rets.map((r) => r.clienteId))];
  const nomes = (tabela: string) => db.from(tabela).select("id, nome").eq("barbearia_id", barbeariaId);
  type Visita = { id: string; cliente_id: string; barbeiro_id: string; inicio: string; status: string; servico_ids: string[] };
  const [clientes, visitas, barbeiros, servicos] = await Promise.all([
    nomes("clientes").in("id", ids),
    todas<Visita>(() =>
      db
        .from("agendamentos")
        .select("id, cliente_id, barbeiro_id, inicio, status, servico_ids")
        .eq("barbearia_id", barbeariaId)
        .in("cliente_id", ids)
        .order("id"),
    ),
    nomes("barbeiros"),
    nomes("servicos"),
  ]);
  const nome = new Map(
    [clientes, barbeiros, servicos].flatMap((r) => (dados(r) ?? []).map((l) => [l.id as string, l.nome as string])),
  );
  for (const v of visitas) v.inicio = doBanco(v.inicio);
  visitas.sort((a, b) => a.inicio.localeCompare(b.inicio));

  return rets.map((r): Voltou => {
    const envios = d.envios.filter((e) => e.sequenciaId === r.sequenciaId); // já em ordem de envio
    const primeiro = envios[0].em;
    const plano = planoPago.get(r.sequenciaId);
    const antes = plano
      ? undefined
      : visitas.findLast((v) => v.cliente_id === r.clienteId && v.status === "marcado" && v.inicio < primeiro);
    const marcado = visitas.find((v) => v.id === r.agendamentoId);
    return {
      sequenciaId: r.sequenciaId,
      nome: nome.get(r.clienteId) ?? "Cliente",
      diasSumido: antes ? diasEntre(antes.inicio.slice(0, 10), primeiro.slice(0, 10)) : null,
      passo: r.passo,
      editada: envios.some((e) => e.editada),
      mimo: envios.find((e) => e.mimo)?.mimo ?? null,
      com:
        plano ??
        (marcado
          ? `${nome.get(marcado.barbeiro_id)} · ${marcado.servico_ids.map((s) => nome.get(s) ?? "Serviço").join(" e ")}`
          : "—"),
      valor: r.valor,
    };
  });
}
