// Clientes de cada automação e as configurações delas. Como em painel-agenda.ts: o cliente tem a sessão do
// dono (vale a RLS), a barbearia vem da sessão e o resto chega do navegador, com tipo e posse conferidos aqui.
import type { SupabaseClient } from "@supabase/supabase-js";
import { diaValido, addDias } from "../horarios.ts";
import { CAMPOS, preencher } from "../mensagens.ts";
import { agoraDemo, diasEntre, doBanco, paraBanco } from "../relogio.ts";
import { ritmo, ritmoCurto, textoRitmo } from "../ritmo.ts";
import { AUTOMACOES_NOMES, MAX_PASSOS, whatsappCompleto } from "../rotulos.ts";
import { proximoEnvio, type EstadoSeq } from "../sequencia.ts";
import type { Modo, Passo, PassoLembrete, TipoAutomacao } from "../tipos.ts";
import { linkWhatsapp } from "../whatsapp.ts";
import {
  barbeiroDeCostume,
  camposDoCliente,
  comHorarios,
  previaDoPasso,
  previasDosPassos,
  rodarAutomacoes,
  type Automacao,
  type Rascunho,
} from "./automacoes.ts";
import { achado, dados, todas, type BarbeariaDados } from "./carregar.ts";
import { objeto, recusa, type Resposta } from "./painel-agenda.ts";

type Barbearia = Pick<BarbeariaDados, "id" | "slug" | "expediente" | "retornoDias" | "deslocamentoDias" | "demo">;

export const LISTAS = ["revisar", "sequencia", "responderam", "voltaram", "sem_resposta", "pararam"] as const;
export type Lista = (typeof LISTAS)[number];
/** As outras duas listas saem das sequências em aberto. */
const ESTADO_DA_LISTA = {
  responderam: "respondeu",
  voltaram: "voltou",
  sem_resposta: "sem_resposta",
  pararam: "parou",
} satisfies Partial<Record<Lista, EstadoSeq>>;

export const POR_PAGINA = 50;
const MAX_TEXTO = 1000;
const SOBRA = /\{\w+\}/;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Um horário livre como o motor escreve: "qui 10:00". */
const HORARIO = /^(dom|seg|ter|qua|qui|sex|sáb) \d\d:\d\d$/;
const SUMIU = "Sequência não encontrada.";
const MUDOU = "Essa sequência acabou de mudar. Confira a lista.";
const SEM_OFICIAL = "Disponível quando o WhatsApp oficial for ligado.";

// --- configurações ---

export async function carregarAutomacoes(db: SupabaseClient, barbeariaId: string): Promise<Automacao[]> {
  const lidas = dados(
    await db
      .from("automacoes")
      .select("id, tipo, ligada, modo, passos, config, barbearias(demo)")
      .eq("barbearia_id", barbeariaId),
  ) as unknown as (Automacao & { barbearias: { demo: boolean } })[];
  // barbearia real não envia sozinha: "automático" vale como semi em todas as telas
  const linhas = lidas.map(({ barbearias, ...a }): Automacao =>
    a.modo === "automatico" && !barbearias.demo ? { ...a, modo: "semi" } : a,
  );
  // lembrete: do mais distante ao mais próximo do horário, como o motor conta
  for (const a of linhas)
    if (a.tipo === "lembrete") (a.passos as PassoLembrete[]).sort((x, y) => y.antesHoras - x.antesHoras);
  const ordem = Object.keys(AUTOMACOES_NOMES);
  return linhas.sort((a, b) => ordem.indexOf(a.tipo) - ordem.indexOf(b.tipo));
}

const inteiro = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

/** Texto aparado de 1 a `max` caracteres; null se não der. */
const texto = (v: unknown, max: number): string | null =>
  typeof v === "string" && v.trim() && v.trim().length <= max ? v.trim() : null;

/** Mimo: nenhum (null) ou um texto curto, sem campo dentro. `false`: inválido. */
function lerMimo(v: unknown): string | null | false {
  if (v === null) return null;
  const mimo = texto(v, 40);
  return mimo && !/[{}]/.test(mimo) ? mimo : false;
}

function lerPassos(tipo: TipoAutomacao, v: unknown): (Passo | PassoLembrete)[] | string {
  if (!Array.isArray(v) || !v.length || v.length > MAX_PASSOS) return `A sequência vai de 1 a ${MAX_PASSOS} passos.`;
  const passos: (Passo | PassoLembrete)[] = [];
  for (const [i, bruto] of v.entries()) {
    const p = objeto(bruto);
    const onde = `Passo ${i + 1}:`;
    const nome = texto(p.nome, 40);
    if (!nome) return `${onde} o nome vai de 1 a 40 caracteres.`;
    const modelo = texto(p.modelo, MAX_TEXTO);
    if (!modelo) return `${onde} a mensagem vai de 1 a ${MAX_TEXTO} caracteres.`;
    // tirando os campos conhecidos, não pode sobrar chave: "{apelido}" ou "{nome" iriam crus ou travariam o envio
    const resto = modelo.replace(/\{(\w+)\}/g, (inteiro, campo: string) => (CAMPOS[tipo].includes(campo) ? "" : inteiro));
    if (/[{}]/.test(resto)) return `${onde} use só os campos da lista, entre chaves.`;

    if (tipo === "lembrete") {
      if (!inteiro(p.antesHoras, 1, 168)) return `${onde} as horas antes vão de 1 a 168.`;
      passos.push({ nome, antesHoras: p.antesHoras, modelo });
      continue;
    }
    // o primeiro pode sair no dia; os outros esperam pelo menos um dia
    const min = i === 0 ? 0 : 1;
    if (!inteiro(p.aposDias, min, 365)) return `${onde} os dias vão de ${min} a 365.`;
    const mimo = lerMimo(p.mimo);
    if (mimo === false) return `${onde} o mimo vai até 40 caracteres, sem chaves.`;
    if (!mimo && modelo.includes("{mimo}")) return `${onde} a mensagem cita {mimo}: escolha o mimo.`;
    passos.push({ nome, aposDias: p.aposDias, modelo, mimo });
  }
  if (tipo === "lembrete") (passos as PassoLembrete[]).sort((a, b) => b.antesHoras - a.antesHoras);
  return passos;
}

/** Só as chaves que o motor lê naquele tipo; o resto não é gravado. */
function lerConfig(tipo: TipoAutomacao, v: unknown): Automacao["config"] | string {
  const c = objeto(v);
  if (tipo === "lembrete") return {};
  const { horarioEnvio } = c;
  if (typeof horarioEnvio !== "string" || !HORA.test(horarioEnvio)) return "Horário de envio inválido.";

  if (tipo === "sumido") {
    const { padraoDias, usarRitmo, naoChamarAssinantes, pausaDias } = c;
    if (!inteiro(padraoDias, 1, 365)) return "O padrão para virar sumido vai de 1 a 365 dias.";
    if (!inteiro(pausaDias, 0, 365)) return "A pausa sem resposta vai de 0 a 365 dias.";
    if (typeof usarRitmo !== "boolean" || typeof naoChamarAssinantes !== "boolean") return "Regras inválidas.";
    return { padraoDias, usarRitmo, naoChamarAssinantes, pausaDias, horarioEnvio };
  }
  if (tipo === "aniversario") {
    const { validadeDias } = c;
    if (!inteiro(validadeDias, 1, 90)) return "A validade do presente vai de 1 a 90 dias.";
    return { validadeDias, horarioEnvio };
  }
  const comoPagar = texto(c.comoPagar, 200);
  if (!comoPagar || /[{}]/.test(comoPagar)) return "Diga como pagar, em até 200 caracteres e sem chaves.";
  return { comoPagar, horarioEnvio };
}

/** Passo acrescentado, tirado ou trocado de lugar: a posição guardada na sequência deixa de apontar para ele. */
function mudouDePosicao(antes: (Passo | PassoLembrete)[], depois: (Passo | PassoLembrete)[]): boolean {
  const igual = (a: Passo | PassoLembrete, b?: Passo | PassoLembrete) => a.nome === b?.nome && a.modelo === b.modelo;
  return antes.length !== depois.length || antes.some((p, i) => !igual(p, depois[i]) && depois.some((q) => igual(p, q)));
}

/**
 * Apaga os rascunhos em aberto e, no lembrete (`antes`), leva `passo_feito` para a nova lista pela distância do
 * horário: o que já passou não repete e o que falta não é pulado.
 */
async function realinhar(
  db: SupabaseClient,
  barbeariaId: string,
  automacaoId: string,
  lembrete: { antes: PassoLembrete[]; depois: PassoLembrete[]; hoje: string } | null,
) {
  dados(
    await db
      .from("sequencias")
      .update({ rascunho: null })
      .eq("barbearia_id", barbeariaId)
      .eq("automacao_id", automacaoId)
      .eq("estado", "na_sequencia"),
  );
  if (!lembrete) return;
  const antes = [...lembrete.antes].sort((a, b) => b.antesHoras - a.antesHoras);
  const feitas = await todas<Seq>(() =>
    db
      .from("sequencias")
      .select(COLUNAS)
      .eq("barbearia_id", barbeariaId)
      .eq("automacao_id", automacaoId)
      .eq("estado", "na_sequencia")
      .gt("passo_feito", 0)
      .order("id"),
  );
  for (const s of feitas) {
    const limite = antes[s.passo_feito - 1]?.antesHoras ?? 0;
    const feito = lembrete.depois.filter((p) => p.antesHoras >= limite).length;
    if (feito === s.passo_feito) continue;
    const mudar = (campos: object) =>
      db.from("sequencias").update(campos).eq("barbearia_id", barbeariaId).eq("id", s.id).eq("estado", "na_sequencia");
    if (feito > s.passo_feito) {
      dados(await mudar({ passo_feito: feito }));
      continue;
    }
    // voltar o número na mesma sequência esbarraria nos envios já gravados (um por passo): começa outra
    const fechada = dados(await mudar({ estado: "encerrada", encerrada_em: lembrete.hoje }).select("id"));
    if (!fechada?.length) continue;
    const nova = await db.from("sequencias").insert({
      barbearia_id: barbeariaId,
      automacao_id: automacaoId,
      cliente_id: s.cliente_id,
      referencia_id: s.referencia_id,
      iniciada_em: s.iniciada_em,
      ultimo_envio: s.ultimo_envio,
      passo_feito: feito,
    });
    // 23505: o motor criou outra no meio; ela cuida do horário
    if (nova.error?.code !== "23505") dados(nova);
  }
}

export async function gravarAutomacao(db: SupabaseClient, barbeariaId: string, tipo: unknown, pedido: unknown): Promise<Resposta> {
  if (typeof tipo !== "string" || !Object.hasOwn(AUTOMACOES_NOMES, tipo)) return recusa("Automação inválida.");
  const t = tipo as TipoAutomacao;
  const { ligada, modo, passos, config } = objeto(pedido);
  if (typeof ligada !== "boolean") return recusa("Automação inválida.");
  if (modo !== "automatico" && modo !== "semi" && modo !== "manual") return recusa("Modo inválido.");
  const lidos = lerPassos(t, passos);
  if (typeof lidos === "string") return recusa(lidos);
  const lida = lerConfig(t, config);
  if (typeof lida === "string") return recusa(lida);
  const atual = dados(
    await db
      .from("automacoes")
      .select("passos, barbearias(deslocamento_dias, demo)")
      .eq("barbearia_id", barbeariaId)
      .eq("tipo", t)
      .maybeSingle(),
  ) as unknown as { passos: (Passo | PassoLembrete)[]; barbearias: { deslocamento_dias: number; demo: boolean } } | null;
  if (!atual) return recusa("Automação não encontrada.");
  if (modo === "automatico" && !atual.barbearias.demo) return recusa(SEM_OFICIAL);
  const mudadas = dados(
    await db
      .from("automacoes")
      .update({ ligada, modo: modo satisfies Modo, passos: lidos, config: lida })
      .eq("barbearia_id", barbeariaId)
      .eq("tipo", t)
      .select("id"),
  );
  if (!mudadas?.length) return recusa("Automação não encontrada.");
  if (mudouDePosicao(atual.passos, lidos)) {
    const hoje = agoraDemo(atual.barbearias.deslocamento_dias).slice(0, 10);
    await realinhar(
      db,
      barbeariaId,
      mudadas[0].id,
      t === "lembrete" ? { antes: atual.passos as PassoLembrete[], depois: lidos as PassoLembrete[], hoje } : null,
    );
  }
  return { ok: true };
}

export async function gravarRetorno(db: SupabaseClient, barbeariaId: string, n: unknown): Promise<Resposta> {
  if (!inteiro(n, 1, 30)) return recusa("O prazo de retorno vai de 1 a 30 dias.");
  dados(await db.from("barbearias").update({ retorno_dias: n }).eq("id", barbeariaId).select("id").single());
  return { ok: true };
}

/** Um cliente de verdade para a prévia, com os campos preenchidos. */
export async function carregarExemplo(
  db: SupabaseClient,
  barbearia: Barbearia,
  tipo: TipoAutomacao,
  agora: string,
): Promise<{ nome: string; campos: Record<string, string> } | null> {
  const primeiro = async (consulta: PromiseLike<{ data: unknown; error: { message: string } | null }>) =>
    (dados(await consulta) as { cliente_id: string }[] | null)?.[0]?.cliente_id;
  const marcados = () =>
    db.from("agendamentos").select("cliente_id").eq("barbearia_id", barbearia.id).eq("status", "marcado").limit(1);
  let id = await primeiro(
    tipo === "plano_vencido"
      ? db.from("assinaturas").select("cliente_id").eq("barbearia_id", barbearia.id).eq("situacao", "ativa").order("vence_em").limit(1)
      : tipo === "lembrete"
        ? marcados().gt("inicio", paraBanco(agora)).order("inicio")
        : marcados().lt("inicio", paraBanco(agora)).order("inicio", { ascending: false }),
  );
  id ??= await primeiro(db.from("clientes").select("cliente_id:id").eq("barbearia_id", barbearia.id).order("nome").limit(1));
  if (!id) return null;
  const [cliente, campos] = await Promise.all([
    db.from("clientes").select("nome").eq("barbearia_id", barbearia.id).eq("id", id).single(),
    camposDoCliente(db, barbearia, id, agora),
  ]);
  return { nome: dados(cliente)!.nome, campos };
}

// --- listas ---

type Seq = {
  id: string;
  cliente_id: string;
  referencia_id: string | null;
  estado: EstadoSeq;
  passo_feito: number;
  iniciada_em: string;
  ultimo_envio: string | null;
  encerrada_em: string | null;
  rascunho: Rascunho | null;
};
const COLUNAS = "id, cliente_id, referencia_id, estado, passo_feito, iniciada_em, ultimo_envio, encerrada_em, rascunho";

/**
 * A próxima mensagem de uma sequência em aberto. `inicio`: o atendimento do lembrete. Sem `demo` não há envio
 * programado: o que ficou gravado de uma tentativa é ignorado.
 */
function vez(demo: boolean, a: Automacao, s: Seq, agora: string, inicio?: string) {
  if (a.tipo === "lembrete" && !inicio) return null;
  const r = s.rascunho;
  // envio agendado pelo dono sai na hora marcada, mesmo antes do prazo do passo
  if (demo && a.modo !== "manual" && r?.programadoPara && a.passos[r.passo - 1])
    return { passo: r.passo, quando: r.programadoPara, devido: false, programado: true };
  const p = proximoEnvio(
    { passoFeito: s.passo_feito, iniciadaEm: s.iniciada_em, ultimoEnvio: s.ultimo_envio },
    a.passos,
    a.config.horarioEnvio ?? "10:00",
    agora,
    inicio,
  );
  return p && { ...p, programado: false };
}
type Vez = ReturnType<typeof vez>;

/** Os atendimentos marcados que ainda não começaram, por id: os lembretes contam a partir deles. */
async function iniciosMarcados(db: SupabaseClient, barbeariaId: string, agora: string): Promise<Map<string, string>> {
  const marcadas = await todas<{ id: string; inicio: string }>(() =>
    db
      .from("agendamentos")
      .select("id, inicio")
      .eq("barbearia_id", barbeariaId)
      .eq("status", "marcado")
      .gt("inicio", paraBanco(agora))
      .order("id"),
  );
  return new Map(marcadas.map((m) => [m.id, doBanco(m.inicio)]));
}

/** O rascunho guardado só vale para o passo da vez. */
const guardado = (s: Seq, v: Vez) => (v && s.rascunho?.passo === v.passo ? s.rascunho : null);
/** O campo que segura o envio. Os horários de uma mensagem editada se preenchem sozinhos, salvo sem vaga. */
function falta(r: Rascunho | null): string | null {
  if (!r) return null;
  const texto = r.editada ? r.texto.replace(/\{horario_[12]\}/g, "") : r.texto;
  return r.travada ?? texto.match(SOBRA)?.[0] ?? null;
}

/** Manual: os devidos. Nos outros, o que está devido e esperando o dono (no automático, só o que travou). */
function paraRevisar(a: Automacao, s: Seq, v: Vez): boolean {
  if (!v?.devido) return false;
  return a.modo !== "automatico" || !!falta(guardado(s, v));
}

export type LinhaCliente = {
  id: string; // da sequência
  clienteId: string;
  nome: string;
  barbeiro: string | null;
  visitas: number;
  diasSemCorte: number | null;
  ritmo: string | null;
  passo: number;
  total: number;
  /** "YYYY-MM-DDTHH:mm"; só nas listas em aberto. */
  proximo: string | null;
  mensagem: { editada: boolean; falta: string | null } | null;
  resposta: { texto: string; conversaId: string } | null;
};

export const cfgRitmo = (sumido: Automacao | undefined) => ({
  padraoDias: sumido?.config.padraoDias ?? 30,
  usarRitmo: sumido?.config.usarRitmo ?? true,
});

export async function carregarLista(
  db: SupabaseClient,
  barbearia: Barbearia,
  a: Automacao,
  lista: Lista,
  pagina: number,
): Promise<{ linhas: LinhaCliente[]; contagens: Record<Lista, number> }> {
  const agora = agoraDemo(barbearia.deslocamentoDias);
  const hoje = agora.slice(0, 10);
  const daAutomacao = (colunas: string, opcoes?: { count: "exact"; head?: boolean }) =>
    db.from("sequencias").select(colunas, opcoes).eq("barbearia_id", barbearia.id).eq("automacao_id", a.id);
  const contar = async (estado: EstadoSeq) => {
    const r = await daAutomacao("id", { count: "exact", head: true }).eq("estado", estado);
    if (r.error) throw new Error(r.error.message);
    return r.count ?? 0;
  };

  const fora = Object.entries(ESTADO_DA_LISTA);
  const [abertas, inicios, ...totais] = await Promise.all([
    todas<Seq>(() => daAutomacao(COLUNAS).eq("estado", "na_sequencia").order("id")),
    a.tipo === "lembrete" ? iniciosMarcados(db, barbearia.id, agora) : new Map<string, string>(),
    ...fora.map(([, estado]) => contar(estado)),
  ]);
  const emAberto = abertas
    .map((s) => ({ s, v: vez(barbearia.demo, a, s, agora, inicios.get(s.referencia_id!)) }))
    // quem sai primeiro em cima; sem próximo envio, no fim
    .sort((x, y) => (x.v?.quando ?? "9").localeCompare(y.v?.quando ?? "9"));
  const revisar = emAberto.filter((x) => paraRevisar(a, x.s, x.v));
  const naSequencia = emAberto.filter((x) => !paraRevisar(a, x.s, x.v));
  const contagens = {
    revisar: revisar.length,
    sequencia: naSequencia.length,
    ...(Object.fromEntries(fora.map(([nome], i) => [nome, totais[i]])) as Record<keyof typeof ESTADO_DA_LISTA, number>),
  };

  const de = (pagina - 1) * POR_PAGINA;
  let itens: { s: Seq; v: Vez }[];
  if (lista === "revisar" || lista === "sequencia")
    itens = (lista === "revisar" ? revisar : naSequencia).slice(de, de + POR_PAGINA);
  else if (de >= contagens[lista]) itens = [];
  else
    itens = (
      dados(
        await daAutomacao(COLUNAS)
          .eq("estado", ESTADO_DA_LISTA[lista])
          .order("iniciada_em", { ascending: false })
          .order("id")
          .range(de, de + POR_PAGINA - 1),
      ) as unknown as Seq[]
    ).map((s) => ({ s, v: null }));
  if (!itens.length) return { linhas: [], contagens };

  const ids = [...new Set(itens.map((x) => x.s.cliente_id))];
  type Visita = { cliente_id: string; barbeiro_id: string; inicio: string };
  const [clientes, visitas, barbeiros, sumido, conversas] = await Promise.all([
    db.from("clientes").select("id, nome").eq("barbearia_id", barbearia.id).in("id", ids),
    todas<Visita>(() =>
      db
        .from("agendamentos")
        .select("cliente_id, barbeiro_id, inicio")
        .eq("barbearia_id", barbearia.id)
        .eq("status", "marcado")
        .lt("inicio", paraBanco(agora))
        .in("cliente_id", ids)
        .order("id"),
    ),
    db.from("barbeiros").select("id, nome, ativo").eq("barbearia_id", barbearia.id),
    a.tipo === "sumido" ? a : undefined,
    lista === "responderam" ? respostas(db, barbearia.id, ids) : new Map<string, { conversaId: string; texto: string | null }>(),
  ]);
  const nomes = new Map((dados(clientes) ?? []).map((c) => [c.id as string, c.nome as string]));
  const todos = dados(barbeiros) ?? [];
  const ativos = todos.filter((b) => b.ativo);
  visitas.sort((x, y) => x.inicio.localeCompare(y.inicio));

  const linhas = itens.map(({ s, v }): LinhaCliente => {
    const dele = visitas.filter((m) => m.cliente_id === s.cliente_id);
    const dias = dele.map((m) => doBanco(m.inicio).slice(0, 10));
    const costume = barbeiroDeCostume(dele, ativos);
    const rascunho = guardado(s, v);
    const conversa = conversas.get(s.cliente_id);
    const aberta = lista === "revisar" || lista === "sequencia";
    return {
      id: s.id,
      clienteId: s.cliente_id,
      nome: nomes.get(s.cliente_id) ?? "Cliente",
      barbeiro: todos.find((b) => b.id === costume)?.nome ?? null,
      visitas: dele.length,
      diasSemCorte: dias.length ? diasEntre(dias[dias.length - 1], hoje) : null,
      ritmo: sumido ? ritmoCurto(ritmo(dias, cfgRitmo(sumido), hoje)) : null,
      passo: aberta ? (v?.passo ?? s.passo_feito) : s.passo_feito,
      total: a.passos.length,
      proximo: aberta && a.modo !== "manual" ? (v?.quando ?? null) : null,
      mensagem: v ? { editada: !!rascunho?.editada, falta: falta(rascunho) } : null,
      resposta: conversa?.texto ? { conversaId: conversa.conversaId, texto: conversa.texto } : null,
    };
  });
  return { linhas, contagens };
}

/** Por cliente: a conversa e a última coisa que ele escreveu. */
async function respostas(db: SupabaseClient, barbeariaId: string, clienteIds: string[]) {
  const linhas = dados(
    await db
      .from("conversas")
      .select("id, cliente_id, mensagens(texto, em)")
      .eq("barbearia_id", barbeariaId)
      .in("cliente_id", clienteIds)
      .eq("mensagens.autor", "cliente")
      .order("em", { referencedTable: "mensagens", ascending: false })
      .limit(1, { referencedTable: "mensagens" }),
  ) as unknown as { id: string; cliente_id: string; mensagens: { texto: string }[] }[];
  return new Map(linhas.map((c) => [c.cliente_id, { conversaId: c.id, texto: c.mensagens[0]?.texto ?? null }]));
}

type Marcacao = {
  id: string;
  barbeiro_id: string;
  inicio: string;
  total: number;
  servico_ids: string[];
  status: "marcado" | "cancelado" | "faltou";
  usou_plano: boolean;
};

/** Todos os horários do cliente (`inicio` já local, em ordem de data) e os nomes para mostrá-los. */
export async function historicoDoCliente(db: SupabaseClient, barbeariaId: string, clienteId: string) {
  const nomes = (tabela: string, colunas: string) => db.from(tabela).select(colunas).eq("barbearia_id", barbeariaId);
  const [marcacoes, barbeiros, servicos] = await Promise.all([
    todas<Marcacao>(() =>
      db
        .from("agendamentos")
        .select("id, barbeiro_id, inicio, total, servico_ids, status, usou_plano")
        .eq("barbearia_id", barbeariaId)
        .eq("cliente_id", clienteId)
        .order("id"),
    ),
    nomes("barbeiros", "id, nome, ativo"),
    nomes("servicos", "id, nome"),
  ]);
  for (const m of marcacoes) m.inicio = doBanco(m.inicio);
  marcacoes.sort((x, y) => x.inicio.localeCompare(y.inicio));
  const servico = new Map(((dados(servicos) ?? []) as unknown as { id: string; nome: string }[]).map((s) => [s.id, s.nome]));
  return {
    marcacoes,
    barbeiros: (dados(barbeiros) ?? []) as unknown as { id: string; nome: string; ativo: boolean }[],
    nomesDosServicos: (ids: string[]) => ids.map((i) => servico.get(i) ?? "Serviço").join(" e "),
  };
}

export type Ficha = {
  clienteId: string;
  nome: string;
  whatsapp: string;
  desde: string; // dia
  ultimoCorte: { dia: string; servicos: string } | null;
  ritmo: string;
  barbeiro: string | null;
  gasto: number;
  conversaId: string | null;
  resposta: string | null;
  naoChamar: boolean;
  sequencia: { id: string; estado: EstadoSeq; passo: number; total: number } | null;
  /** A próxima mensagem; só em sequência em aberto. */
  envio: {
    passo: number;
    nomePasso: string;
    quando: string;
    programado: boolean;
    texto: string;
    mimo: string | null;
    editada: boolean;
    /** O texto editado como está guardado, com os campos de horário. */
    modelo: string | null;
    /** `{horario_1}` e `{horario_2}` como aparecem em `texto`. */
    horarios: string[];
  } | null;
};

/** A lateral: o histórico do cliente e a mensagem dele nesta automação. */
export async function carregarLateral(
  db: SupabaseClient,
  barbearia: Barbearia,
  a: Automacao,
  clienteId: unknown,
  lista: Lista,
): Promise<Ficha | null> {
  if (typeof clienteId !== "string") return null;
  const cliente = achado(
    await db
      .from("clientes")
      .select("id, nome, whatsapp, criado_em, nao_chamar")
      .eq("barbearia_id", barbearia.id)
      .eq("id", clienteId)
      .maybeSingle(),
  );
  if (!cliente) return null;
  const agora = agoraDemo(barbearia.deslocamentoDias);
  const hoje = agora.slice(0, 10);

  const [historico, seqs, conversas, automacoes] = await Promise.all([
    historicoDoCliente(db, barbearia.id, cliente.id),
    db
      .from("sequencias")
      .select(COLUNAS)
      .eq("barbearia_id", barbearia.id)
      .eq("automacao_id", a.id)
      .eq("cliente_id", cliente.id)
      .order("iniciada_em", { ascending: false })
      .order("id")
      .limit(50),
    respostas(db, barbearia.id, [cliente.id]),
    carregarAutomacoes(db, barbearia.id),
  ]);
  const marcacoes = historico.marcacoes.filter((m) => m.status === "marcado");
  const visitas = marcacoes.filter((m) => m.inicio < agora);
  const ultima = visitas.at(-1);
  const todos = historico.barbeiros;
  const costume = barbeiroDeCostume(visitas, todos.filter((b) => b.ativo));

  const daCliente = (dados(seqs) ?? []) as unknown as Seq[];
  const estado = lista === "revisar" || lista === "sequencia" ? "na_sequencia" : ESTADO_DA_LISTA[lista];
  const s = daCliente.find((x) => x.estado === estado) ?? daCliente[0];
  const v =
    s?.estado === "na_sequencia"
      ? vez(barbearia.demo, a, s, agora, marcacoes.find((m) => m.id === s.referencia_id && m.inicio > agora)?.inicio)
      : null;

  let envio: Ficha["envio"] = null;
  if (s && v) {
    const rascunho = guardado(s, v);
    // o que o dono não editou é refeito na hora, como no envio; no editado, só os horários
    const previa = await previaDoPasso(db, barbearia, a, s, v.passo, agora);
    const editado = rascunho?.editada ? rascunho : null;
    envio = {
      passo: v.passo,
      nomePasso: a.passos[v.passo - 1].nome,
      quando: v.quando,
      programado: v.programado,
      texto: editado ? comHorarios(editado.texto, previa.campos) : previa.texto,
      mimo: editado ? editado.mimo : previa.mimo,
      editada: !!editado,
      modelo: editado?.texto ?? null,
      horarios: [previa.campos.horario_1 ?? "", previa.campos.horario_2 ?? ""],
    };
  }
  const conversa = conversas.get(cliente.id);
  const criado = doBanco(cliente.criado_em).slice(0, 10);
  const primeira = visitas[0]?.inicio.slice(0, 10);
  return {
    clienteId: cliente.id,
    nome: cliente.nome,
    whatsapp: cliente.whatsapp,
    desde: primeira && primeira < criado ? primeira : criado,
    ultimoCorte: ultima
      ? { dia: ultima.inicio.slice(0, 10), servicos: historico.nomesDosServicos(ultima.servico_ids) }
      : null,
    ritmo: textoRitmo(
      ritmo(visitas.map((m) => m.inicio.slice(0, 10)), cfgRitmo(automacoes.find((x) => x.tipo === "sumido")), hoje),
    ),
    barbeiro: todos.find((b) => b.id === costume)?.nome ?? null,
    gasto: visitas.reduce((soma, m) => soma + Number(m.total), 0),
    // a tela de conversas só existe na demonstração
    conversaId: barbearia.demo ? (conversa?.conversaId ?? null) : null,
    resposta: s?.estado === "respondeu" || s?.estado === "parou" ? (conversa?.texto ?? null) : null,
    naoChamar: cliente.nao_chamar.includes(a.tipo),
    sequencia: s ? { id: s.id, estado: s.estado, passo: s.passo_feito, total: a.passos.length } : null,
    envio,
  };
}

// --- o que o dono faz com a mensagem de um cliente ---

/**
 * A sequência em aberto desta barbearia e a mensagem da vez. O motor e `enviarModelo` não conferem o pedido de
 * parar: nada que mexa no envio passa daqui para quem pediu, para sequência encerrada ou no modo manual.
 * `passo` é o que o dono via: a ficha que ficou para trás não mexe no seguinte.
 */
async function acharAberta(db: SupabaseClient, barbearia: Barbearia, id: unknown, passo: unknown) {
  if (typeof id !== "string") return SUMIU;
  const linha = achado(
    await db
      .from("sequencias")
      .select(`${COLUNAS}, automacoes(id, tipo, ligada, modo, passos, config), clientes(nao_chamar, whatsapp)`)
      .eq("barbearia_id", barbearia.id)
      .eq("id", id)
      .maybeSingle(),
  ) as unknown as (Seq & { automacoes: Automacao; clientes: { nao_chamar: string[]; whatsapp: string } }) | null;
  if (!linha) return SUMIU;
  const { automacoes: a, clientes, ...s } = linha;
  if (s.estado !== "na_sequencia") return "Essa sequência já foi encerrada.";
  if (clientes.nao_chamar.includes(a.tipo)) return "Esse cliente pediu para não receber essas mensagens.";
  if (a.modo === "manual") return "No modo manual, o sistema não envia.";
  const agora = agoraDemo(barbearia.deslocamentoDias);
  let inicio: string | undefined;
  if (a.tipo === "lembrete") {
    a.passos = (a.passos as PassoLembrete[]).sort((x, y) => y.antesHoras - x.antesHoras);
    const m = dados(
      await db
        .from("agendamentos")
        .select("inicio")
        .eq("barbearia_id", barbearia.id)
        .eq("id", s.referencia_id!)
        .eq("status", "marcado")
        .maybeSingle(),
    );
    inicio = m ? doBanco(m.inicio) : undefined;
  }
  const v = vez(barbearia.demo, a, s, agora, inicio);
  if (!v) return "Não há mais mensagem para enviar nesta sequência.";
  return v.passo === passo ? { a, s, v, agora, inicio, whatsapp: clientes.whatsapp } : MUDOU;
}
type Aberta = Exclude<Awaited<ReturnType<typeof acharAberta>>, string>;

/** Só grava se a sequência continua como foi lida: quem agendou ou já recebeu o passo não é sobrescrito. */
async function mudarAberta(db: SupabaseClient, barbeariaId: string, s: Seq, campos: object): Promise<Resposta> {
  const mudadas = dados(
    await db
      .from("sequencias")
      .update(campos)
      .eq("barbearia_id", barbeariaId)
      .eq("id", s.id)
      .eq("estado", "na_sequencia")
      .eq("passo_feito", s.passo_feito)
      .select("id"),
  );
  return mudadas?.length ? { ok: true } : recusa(MUDOU);
}

const programadoDe = (p: Aberta) => guardado(p.s, p.v)?.programadoPara ?? null;

export async function editarMensagem(db: SupabaseClient, barbearia: Barbearia, id: unknown, pedido: unknown): Promise<Resposta> {
  const dadosDoPedido = objeto(pedido);
  const escrito = texto(dadosDoPedido.texto, MAX_TEXTO);
  if (!escrito) return recusa(`A mensagem vai de 1 a ${MAX_TEXTO} caracteres.`);
  const mimo = lerMimo(dadosDoPedido.mimo);
  if (mimo === false) return recusa("O mimo vai até 40 caracteres, sem chaves.");
  const p = await acharAberta(db, barbearia, id, dadosDoPedido.passo);
  if (typeof p === "string") return recusa(p);

  const previa = await previaDoPasso(db, barbearia, p.a, p.s, p.v.passo, p.agora);
  const anterior = guardado(p.s, p.v)?.mimo ?? previa.mimo;
  // trocou o mimo: o texto que citava o antigo passa a citar o novo
  let trocado = anterior && mimo ? escrito.replaceAll(anterior, mimo) : escrito;
  // os horários mudam até o envio: onde a tela mostrava um, volta o campo
  const comVaga = CAMPOS[p.a.tipo].includes("horario_1");
  if (comVaga) {
    const { horarios } = dadosDoPedido;
    const vistos: unknown[] = Array.isArray(horarios) ? horarios.slice(0, 2) : [previa.campos.horario_1, previa.campos.horario_2];
    for (const [i, visto] of vistos.entries())
      if (typeof visto === "string" && HORARIO.test(visto)) trocado = trocado.replaceAll(visto, `{horario_${i + 1}}`);
  }
  const campos = { ...previa.campos };
  delete campos.mimo; // quem decide o mimo é o pedido, inclusive "nenhum"
  delete campos.horario_1;
  delete campos.horario_2;
  // campo que o dono inseriu é preenchido agora; os de horário, só no envio
  const final = preencher(trocado, { ...campos, ...(mimo && { mimo }) });
  const sobra = (comVaga ? final.replace(/\{horario_[12]\}/g, "") : final).match(/\{[^{}]*\}?|\}/)?.[0];
  if (sobra) return recusa(`Confira as chaves: ${sobra} não tem como ser preenchido. Use só os campos da lista.`);
  const rascunho: Rascunho = {
    passo: p.v.passo,
    texto: final,
    mimo,
    editada: true,
    programadoPara: programadoDe(p),
  };
  return mudarAberta(db, barbearia.id, p.s, { rascunho });
}

export async function voltarMensagem(db: SupabaseClient, barbearia: Barbearia, id: unknown, passo: unknown): Promise<Resposta> {
  const p = await acharAberta(db, barbearia, id, passo);
  if (typeof p === "string") return recusa(p);
  const programadoPara = programadoDe(p);
  let rascunho: Rascunho | null = null;
  // sem agendamento, não precisa guardar nada: o padrão é montado na hora
  if (programadoPara) {
    const { texto, mimo } = await previaDoPasso(db, barbearia, p.a, p.s, p.v.passo, p.agora);
    rascunho = { passo: p.v.passo, texto, mimo, editada: false, programadoPara };
  }
  return mudarAberta(db, barbearia.id, p.s, { rascunho });
}

/** Deixa o passo da vez com envio marcado para `quando`, depois de conferir se ele pode sair. */
async function marcarEnvio(db: SupabaseClient, barbearia: Barbearia, p: Aberta, quando: string): Promise<Resposta> {
  if (!p.a.ligada) return recusa("Ligue a automação para enviar.");
  if (p.inicio && quando >= p.inicio) return recusa("O lembrete precisa sair antes do horário do cliente.");
  const previa = await previaDoPasso(db, barbearia, p.a, p.s, p.v.passo, p.agora);
  let rascunho = guardado(p.s, p.v);
  if (!rascunho?.editada)
    rascunho = { passo: p.v.passo, texto: previa.texto, mimo: previa.mimo, editada: false, programadoPara: null };
  const saindo = rascunho.editada ? comHorarios(rascunho.texto, previa.campos) : rascunho.texto;
  const campo = saindo.match(SOBRA)?.[0];
  if (campo) return recusa(`Falta preencher ${campo}. Edite a mensagem antes de enviar.`);
  return mudarAberta(db, barbearia.id, p.s, { rascunho: { ...rascunho, programadoPara: quando, travada: undefined } });
}

export async function programarEnvio(
  db: SupabaseClient,
  barbearia: Barbearia,
  id: unknown,
  quando: unknown,
  passo: unknown,
): Promise<Resposta> {
  if (!barbearia.demo) return recusa(SEM_OFICIAL);
  const p = await acharAberta(db, barbearia, id, passo);
  if (typeof p === "string") return recusa(p);
  if (typeof quando !== "string" || !diaValido(quando.slice(0, 10)) || quando[10] !== "T" || !HORA.test(quando.slice(11)))
    return recusa("Escolha o dia e a hora do envio.");
  if (quando <= p.agora || quando.slice(0, 10) > addDias(p.agora.slice(0, 10), 60))
    return recusa("O envio precisa ser daqui para a frente, em até 60 dias.");
  return marcarEnvio(db, barbearia, p, quando);
}

/**
 * Marca o envio para agora e roda o motor, que confere tudo de novo antes de mandar. Em barbearia real, "mandar"
 * é gravar e devolver o `link` do WhatsApp: ele só vem para quem gravou a mensagem, então duas abas não abrem
 * o mesmo envio.
 */
export async function enviarJa(
  db: SupabaseClient,
  barbearia: Barbearia,
  id: unknown,
  passo: unknown,
): Promise<Resposta & { link?: string }> {
  const p = await acharAberta(db, barbearia, id, passo);
  if (typeof p === "string") return recusa(p);
  if (!barbearia.demo && !whatsappCompleto(p.whatsapp))
    return recusa("Confira o WhatsApp no cadastro do cliente: falta DDD ou algum dígito.");
  const marcado = await marcarEnvio(db, barbearia, p, p.agora);
  if (!marcado.ok) return marcado;
  const { enviadas } = await rodarAutomacoes(db, barbearia.id, { enviar: p.s.id });
  if (!barbearia.demo && enviadas) {
    const gravada = dados(
      await db
        .from("mensagens")
        .select("texto")
        .eq("barbearia_id", barbearia.id)
        .eq("sequencia_id", p.s.id)
        .eq("passo", p.v.passo)
        .single(),
    )!;
    return { ok: true, link: linkWhatsapp(p.whatsapp, gravada.texto) };
  }
  const depois = dados(
    await db.from("sequencias").select("estado, passo_feito").eq("barbearia_id", barbearia.id).eq("id", p.s.id).single(),
  )!;
  if (depois.passo_feito >= p.v.passo) return barbearia.demo ? { ok: true } : recusa(MUDOU);
  return recusa(
    depois.estado === "na_sequencia" ? "Não deu para enviar agora. Tente de novo." : "Não foi enviada: a sequência foi encerrada.",
  );
}

/** Avança sem mensagem. O prazo do passo seguinte conta de hoje, senão ele sairia em cima deste. */
export async function pularPasso(db: SupabaseClient, barbearia: Barbearia, id: unknown, passo: unknown): Promise<Resposta> {
  const p = await acharAberta(db, barbearia, id, passo);
  if (typeof p === "string") return recusa(p);
  return mudarAberta(db, barbearia.id, p.s, {
    passo_feito: p.v.passo,
    ultimo_envio: p.agora.slice(0, 10),
    rascunho: null,
  });
}

/** O pedido de não receber mais: o tipo entra em `nao_chamar` e o que estava em aberto dele é encerrado. */
export async function naoChamarMais(db: SupabaseClient, barbearia: Barbearia, id: unknown): Promise<Resposta> {
  if (typeof id !== "string") return recusa(SUMIU);
  const s = achado(
    await db
      .from("sequencias")
      .select("cliente_id, automacao_id, automacoes(tipo), clientes(nao_chamar)")
      .eq("barbearia_id", barbearia.id)
      .eq("id", id)
      .maybeSingle(),
  ) as unknown as {
    cliente_id: string;
    automacao_id: string;
    automacoes: { tipo: TipoAutomacao };
    clientes: { nao_chamar: string[] };
  } | null;
  if (!s) return recusa(SUMIU);
  const nao_chamar = [...new Set([...s.clientes.nao_chamar, s.automacoes.tipo])];
  dados(await db.from("clientes").update({ nao_chamar }).eq("barbearia_id", barbearia.id).eq("id", s.cliente_id));
  dados(
    await db
      .from("sequencias")
      .update({ estado: "parou", encerrada_em: agoraDemo(barbearia.deslocamentoDias).slice(0, 10), rascunho: null })
      .eq("barbearia_id", barbearia.id)
      .eq("automacao_id", s.automacao_id)
      .eq("cliente_id", s.cliente_id)
      .eq("estado", "na_sequencia"),
  );
  return { ok: true };
}

// --- "Enviar hoje": o que está vencido em todas as automações ---

/** Lembretes primeiro, pelo horário do atendimento; depois o resto, pela hora de envio. */
async function vencidos(db: SupabaseClient, barbearia: Barbearia, agora: string) {
  const automacoes = new Map(
    (await carregarAutomacoes(db, barbearia.id)).filter((a) => a.ligada && a.modo !== "manual").map((a) => [a.id, a]),
  );
  type Aberta = Seq & { automacao_id: string; clientes: { nome: string; whatsapp: string; lembretes: boolean; nao_chamar: string[] } };
  const [abertas, inicios] = await Promise.all([
    todas<Aberta>(() =>
      db
        .from("sequencias")
        .select(`${COLUNAS}, automacao_id, clientes(nome, whatsapp, lembretes, nao_chamar)`)
        .eq("barbearia_id", barbearia.id)
        .eq("estado", "na_sequencia")
        .order("id"),
    ),
    iniciosMarcados(db, barbearia.id, agora),
  ]);
  return abertas
    .flatMap((s) => {
      const a = automacoes.get(s.automacao_id);
      if (!a || s.clientes.nao_chamar.includes(a.tipo) || (a.tipo === "lembrete" && !s.clientes.lembretes)) return [];
      const inicio = inicios.get(s.referencia_id!);
      const v = vez(barbearia.demo, a, s, agora, inicio);
      if (!v?.devido) return [];
      const ordem = a.tipo === "lembrete" ? `0 ${inicio}` : `1 ${v.quando}`;
      return [{ a, s, numero: v.passo, ordem: `${ordem} ${s.clientes.nome}` }];
    })
    .sort((x, y) => x.ordem.localeCompare(y.ordem));
}

/** O contador do menu. */
export async function contarFila(db: SupabaseClient, barbearia: Barbearia): Promise<number> {
  return (await vencidos(db, barbearia, agoraDemo(barbearia.deslocamentoDias))).length;
}

export type ItemFila = {
  id: string; // da sequência
  clienteId: string;
  cliente: string;
  tipo: TipoAutomacao;
  passo: number;
  total: number;
  nomePasso: string;
  texto: string;
  /** O campo sem valor que impede o envio. */
  falta: string | null;
  semNumero: boolean;
};

// ponytail: sem paginação; pôr quando uma barbearia passar de algumas centenas de envios num dia
export async function carregarFila(db: SupabaseClient, barbearia: Barbearia): Promise<ItemFila[]> {
  const agora = agoraDemo(barbearia.deslocamentoDias);
  const itens = await vencidos(db, barbearia, agora);
  const previas = await previasDosPassos(db, barbearia, itens, agora);
  return itens.map(({ a, s, numero }, i): ItemFila => {
    const editado = s.rascunho?.passo === numero && s.rascunho.editada ? s.rascunho : null;
    const texto = editado ? comHorarios(editado.texto, previas[i].campos) : previas[i].texto;
    return {
      id: s.id,
      clienteId: s.cliente_id,
      cliente: s.clientes.nome,
      tipo: a.tipo,
      passo: numero,
      total: a.passos.length,
      nomePasso: a.passos[numero - 1].nome,
      texto,
      falta: texto.match(SOBRA)?.[0] ?? null,
      semNumero: !whatsappCompleto(s.clientes.whatsapp),
    };
  });
}
