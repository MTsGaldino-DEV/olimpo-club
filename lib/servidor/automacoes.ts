// Motor das automações: cria as sequências devidas, para as que não fazem mais sentido e envia (ou deixa
// para revisar) o passo da vez. As regras são as de sequencia.ts e ritmo.ts; aqui só se lê e grava.
// Roda com a sessão do dono (RLS) ou com o cliente admin: toda consulta filtra por barbearia.
import type { SupabaseClient } from "@supabase/supabase-js";
import { ORIGEM } from "../demo/barbearias.ts";
import { addDias, brl, DIAS_CURTOS, diaSemana, horariosLivres, PASSO } from "../horarios.ts";
import { preencher } from "../mensagens.ts";
import { agoraDemo, diasEntre, doBanco, paraBanco } from "../relogio.ts";
import { ehSumido, ritmo } from "../ritmo.ts";
import { aoEvento, devido, lembreteDevido, podeIniciar, type EstadoSeq } from "../sequencia.ts";
import type { Ocupado, Passo, PassoLembrete, Modo, TipoAutomacao } from "../tipos.ts";
import { carregarBarbearia, carregarOcupacao, dados, todas, type BarbeariaDados, linkDaBarbearia } from "./carregar.ts";

type Barbearia = Pick<BarbeariaDados, "id" | "slug" | "expediente" | "demo">;
export type Automacao = {
  id: string;
  tipo: TipoAutomacao;
  ligada: boolean;
  modo: Modo;
  passos: (Passo | PassoLembrete)[];
  config: {
    padraoDias?: number;
    usarRitmo?: boolean;
    naoChamarAssinantes?: boolean;
    pausaDias?: number;
    horarioEnvio?: string;
    validadeDias?: number;
    comoPagar?: string;
  };
};
type Cliente = { id: string; nome: string; nascimento: string | null; lembretes: boolean; nao_chamar: string[] };
/** `inicio` já em texto local. */
type Marcacao = { id: string; barbeiro_id: string; cliente_id: string; inicio: string; status: string; servico_ids: string[] };
type Assinatura = { id: string; cliente_id: string; plano_id: string; vence_em: string; situacao: "ativa" | "cancelada" };
export type Rascunho = {
  passo: number;
  texto: string;
  mimo: string | null;
  editada: boolean;
  programadoPara: string | null;
  /** O campo sem valor que segurou o último envio. */
  travada?: string;
};
type Sequencia = {
  id: string;
  automacao_id: string;
  cliente_id: string;
  referencia_id: string | null;
  estado: EstadoSeq;
  passo_feito: number;
  iniciada_em: string;
  ultimo_envio: string | null;
  encerrada_em: string | null;
  agendamento_id: string | null;
  rascunho: Rascunho | null;
};

/** Um `{campo}` que `preencher` não trocou. */
const SOBRA = /\{\w+\}/;

/** A tabela inteira da barbearia. */
const tudo = <T>(db: SupabaseClient, tabela: string, colunas: string, barbeariaId: string, filtro: Record<string, string> = {}) =>
  todas<T>(() => db.from(tabela).select(colunas).eq("barbearia_id", barbeariaId).match(filtro).order("id"));

function porChave<T>(linhas: T[], chave: (l: T) => string): Map<string, T[]> {
  const mapa = new Map<string, T[]>();
  for (const l of linhas) {
    const k = chave(l);
    const lista = mapa.get(k);
    if (lista) lista.push(l);
    else mapa.set(k, [l]);
  }
  return mapa;
}

/** O que os textos precisam, numa leitura só. Com `clienteId`, só o que é dele. */
async function carregarBase(db: SupabaseClient, barbearia: Barbearia, hoje: string, clienteId?: string) {
  const ler = <T>(tabela: string, colunas: string, filtro?: Record<string, string>) =>
    tudo<T>(db, tabela, colunas, barbearia.id, filtro);
  const dele: Record<string, string> = clienteId ? { cliente_id: clienteId } : {};
  const [clientes, marcacoes, assinaturas, planos, barbeiros, servicos, ocupacao] = await Promise.all([
    ler<Cliente>("clientes", "id, nome, nascimento, lembretes, nao_chamar", clienteId ? { id: clienteId } : {}),
    ler<Marcacao>("agendamentos", "id, barbeiro_id, cliente_id, inicio, status, servico_ids", dele),
    ler<Assinatura>("assinaturas", "id, cliente_id, plano_id, vence_em, situacao", dele),
    ler<{ id: string; nome: string; preco: number }>("planos", "id, nome, preco"),
    ler<{ id: string; nome: string; ordem: number; ativo: boolean }>("barbeiros", "id, nome, ordem, ativo"),
    ler<{ id: string; nome: string }>("servicos", "id, nome"),
    // ponytail: horários só dos próximos 14 dias; com a agenda lotada além disso, o texto espera
    carregarOcupacao(db, barbearia.id, hoje, addDias(hoje, 13)),
  ]);
  // o endereço da demonstração é fictício
  const link = barbearia.demo ? `${ORIGEM}/${barbearia.slug}` : await linkDaBarbearia(barbearia.slug);
  for (const m of marcacoes) m.inicio = doBanco(m.inicio);
  marcacoes.sort((a, b) => a.inicio.localeCompare(b.inicio));
  return {
    link,
    clientes,
    marcacoes,
    porCliente: porChave(marcacoes, (m) => m.cliente_id),
    assinaturas,
    planos: new Map(planos.map((p) => [p.id, p])),
    barbeiros: barbeiros.sort((a, b) => a.ordem - b.ordem),
    servicos: new Map(servicos.map((s) => [s.id, s.nome])),
    ocupacao: ocupacao as Ocupado[],
  };
}
type Base = Awaited<ReturnType<typeof carregarBase>>;

const ddmm = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

/** Dias de visita: atendimento marcado que já começou (cancelado e falta não contam). */
const visitasDe = (marcacoes: Marcacao[], agora: string) =>
  marcacoes.filter((m) => m.status === "marcado" && m.inicio < agora);

function camposDoAgendamento(base: Base, m: Marcacao): Record<string, string> {
  return {
    barbeiro: base.barbeiros.find((b) => b.id === m.barbeiro_id)!.nome,
    data: ddmm(m.inicio),
    hora: m.inicio.slice(11),
    servicos: m.servico_ids.map((s) => base.servicos.get(s) ?? "Serviço").join(" e "),
  };
}

/** Mensagem editada guarda `{horario_1}` e `{horario_2}`: os horários são os do momento em que ela sai. */
export const comHorarios = (texto: string, campos: Record<string, string>) =>
  preencher(texto, Object.fromEntries(Object.entries(campos).filter(([k]) => k === "horario_1" || k === "horario_2")));

/** O barbeiro ativo que mais atendeu; no empate, o mais recente. `visitas` em ordem de data. */
export function barbeiroDeCostume(visitas: { barbeiro_id: string }[], ativos: { id: string }[]): string | undefined {
  const vezes = new Map<string, number>();
  let preferido: string | undefined;
  for (const v of visitas) {
    if (!ativos.some((b) => b.id === v.barbeiro_id)) continue;
    const n = (vezes.get(v.barbeiro_id) ?? 0) + 1;
    vezes.set(v.barbeiro_id, n);
    if (!preferido || n >= vezes.get(preferido)!) preferido = v.barbeiro_id;
  }
  return preferido;
}

/** Campo sem valor não entra: `preencher` deixa o `{campo}` como está. */
function montarCampos(base: Base, barbearia: Barbearia, cliente: Cliente, agora: string): Record<string, string> {
  const hoje = agora.slice(0, 10);
  const marcacoes = base.porCliente.get(cliente.id) ?? [];
  const visitas = visitasDe(marcacoes, agora);
  const ultima = visitas.at(-1);
  const proximo = marcacoes.find((m) => m.status === "marcado" && m.inicio >= agora);

  const ativos = base.barbeiros.filter((b) => b.ativo);
  const preferido = barbeiroDeCostume(visitas, ativos) ?? proximo?.barbeiro_id;
  const barbeiro = ativos.find((b) => b.id === preferido) ?? ativos[0];

  const livres: string[] = [];
  for (let n = 0; barbeiro && n < 14 && livres.length < 2; n++) {
    const dia = addDias(hoje, n);
    for (const hora of horariosLivres(barbearia.expediente, base.ocupacao, barbeiro.id, dia, PASSO, agora))
      livres.push(`${DIAS_CURTOS[diaSemana(dia)]} ${hora}`);
  }

  const assinatura = base.assinaturas.find((a) => a.cliente_id === cliente.id && a.situacao === "ativa");
  const plano = assinatura && base.planos.get(assinatura.plano_id);
  return {
    ...(proximo && camposDoAgendamento(base, proximo)),
    nome: cliente.nome.split(" ")[0],
    link: base.link,
    ...(barbeiro && { barbeiro: barbeiro.nome }),
    ...(ultima && {
      ultimo_servico: camposDoAgendamento(base, ultima).servicos,
      dias_sem_vir: String(diasEntre(ultima.inicio.slice(0, 10), hoje)),
    }),
    ...(livres[0] && { horario_1: livres[0] }),
    ...(livres[1] && { horario_2: livres[1] }),
    ...(plano && { plano: plano.nome, valor: brl(Number(plano.preco)), vencimento: ddmm(assinatura.vence_em) }),
  };
}

export async function camposDoCliente(
  db: SupabaseClient,
  barbearia: Barbearia,
  clienteId: string,
  agora: string,
): Promise<Record<string, string>> {
  const base = await carregarBase(db, barbearia, agora.slice(0, 10), clienteId);
  const [cliente] = base.clientes;
  if (!cliente) throw new Error("Cliente não encontrado.");
  return montarCampos(base, barbearia, cliente, agora);
}

/** O passo `numero` de uma sequência preenchido com os dados de agora, e os campos que o preencheram. */
function montarPasso(
  base: Base,
  barbearia: Barbearia,
  a: Pick<Automacao, "passos" | "config">,
  s: Pick<Sequencia, "referencia_id" | "iniciada_em">,
  cliente: Cliente,
  numero: number,
  agora: string,
) {
  const hoje = agora.slice(0, 10);
  const passo = a.passos[numero - 1];
  const mimo = "mimo" in passo ? passo.mimo : null;
  // presente com validade configurada vale desde o começo da sequência; os outros, 15 dias desde o envio
  const validade = a.config.validadeDias ? addDias(s.iniciada_em, a.config.validadeDias) : addDias(hoje, 15);
  const marcacao = (base.porCliente.get(cliente.id) ?? []).find((m) => m.id === s.referencia_id);
  const campos: Record<string, string> = {
    ...montarCampos(base, barbearia, cliente, agora),
    // lembrete: os dados são os do atendimento lembrado, não os do próximo
    ...(marcacao && camposDoAgendamento(base, marcacao)),
    ...(mimo && { mimo }),
    validade: ddmm(validade),
    ...(a.config.comoPagar && { como_pagar: a.config.comoPagar }),
  };
  return { texto: preencher(passo.modelo, campos), mimo, campos };
}

/** `montarPasso` para quem está fora do motor: lê só o que é do cliente. */
export async function previaDoPasso(
  db: SupabaseClient,
  barbearia: Barbearia,
  a: Pick<Automacao, "passos" | "config">,
  s: Pick<Sequencia, "cliente_id" | "referencia_id" | "iniciada_em">,
  numero: number,
  agora: string,
) {
  const base = await carregarBase(db, barbearia, agora.slice(0, 10), s.cliente_id);
  const [cliente] = base.clientes;
  if (!cliente) throw new Error("Cliente não encontrado.");
  return montarPasso(base, barbearia, a, s, cliente, numero, agora);
}

/** `previaDoPasso` para a fila inteira, numa leitura só. */
export async function previasDosPassos(
  db: SupabaseClient,
  barbearia: Barbearia,
  itens: { a: Pick<Automacao, "passos" | "config">; s: Pick<Sequencia, "cliente_id" | "referencia_id" | "iniciada_em">; numero: number }[],
  agora: string,
) {
  if (!itens.length) return [];
  const base = await carregarBase(db, barbearia, agora.slice(0, 10));
  const clientes = new Map(base.clientes.map((c) => [c.id, c]));
  return itens.map(({ a, s, numero }) => montarPasso(base, barbearia, a, s, clientes.get(s.cliente_id)!, numero, agora));
}

/** Uma conversa por número. A nova fica no estado padrão ("agente"): quem responder é atendido por ele. */
export async function acharOuCriarConversa(db: SupabaseClient, barbeariaId: string, whatsapp: string, clienteId: string | null) {
  dados(
    await db
      .from("conversas")
      .upsert(
        { barbearia_id: barbeariaId, cliente_id: clienteId, whatsapp },
        { onConflict: "barbearia_id,whatsapp", ignoreDuplicates: true },
      ),
  );
  const conversa = dados(
    await db
      .from("conversas")
      .select("id, cliente_id, estado")
      .eq("barbearia_id", barbeariaId)
      .eq("whatsapp", whatsapp)
      .single(),
  )! as { id: string; cliente_id: string | null; estado: "agente" | "precisa_voce" | "dono" | "fechada" };
  // número que virou cliente depois da primeira conversa
  if (clienteId && !conversa.cliente_id) {
    dados(await db.from("conversas").update({ cliente_id: clienteId }).eq("barbearia_id", barbeariaId).eq("id", conversa.id));
    conversa.cliente_id = clienteId;
  }
  return conversa;
}

/**
 * Grava o envio na conversa do cliente e avança a sequência. `em` é texto local "YYYY-MM-DDTHH:mm".
 * False: esse passo já tinha sido gravado por outra execução.
 */
export async function enviarModelo(
  db: SupabaseClient,
  p: {
    barbeariaId: string;
    sequenciaId: string;
    clienteId: string;
    passo: number;
    texto: string;
    mimo: string | null;
    editada: boolean;
    em: string;
  },
): Promise<boolean> {
  if (SOBRA.test(p.texto)) throw new Error("A mensagem tem campo sem preencher.");
  const { whatsapp } = dados(
    await db.from("clientes").select("whatsapp").eq("barbearia_id", p.barbeariaId).eq("id", p.clienteId).single(),
  )!;
  const conversa = await acharOuCriarConversa(db, p.barbeariaId, whatsapp, p.clienteId);
  const r = await db.from("mensagens").insert({
    barbearia_id: p.barbeariaId,
    conversa_id: conversa.id,
    autor: "automacao",
    texto: p.texto,
    em: paraBanco(p.em),
    sequencia_id: p.sequenciaId,
    passo: p.passo,
    editada: p.editada,
    mimo: p.mimo,
  });
  // 23505: esse passo já saiu (um_envio_por_passo); a sequência avança do mesmo jeito
  if (r.error?.code !== "23505") {
    dados(r);
    // quem responder a uma automação é atendido pelo agente, mesmo com a conversa antes fechada
    dados(
      await db
        .from("conversas")
        .update({ estado: "agente", motivo: null })
        .eq("barbearia_id", p.barbeariaId)
        .eq("id", conversa.id)
        .eq("estado", "fechada"),
    );
  }
  dados(
    await db
      .from("sequencias")
      .update({ passo_feito: p.passo, ultimo_envio: p.em.slice(0, 10), rascunho: null })
      .eq("barbearia_id", p.barbeariaId)
      .eq("id", p.sequenciaId)
      .lt("passo_feito", p.passo),
  );
  return !r.error;
}

/** Ninguém entra de novo se pediu para parar, e nenhuma sequência anterior pode estar segurando. */
function livre(anteriores: Sequencia[], hoje: string, pausaDias: number, pediuParar: boolean): boolean {
  return (
    podeIniciar(null, hoje, pausaDias, pediuParar) &&
    anteriores.every((s) => podeIniciar({ estado: s.estado, encerradaEm: s.encerrada_em }, hoje, pausaDias, pediuParar))
  );
}

/**
 * `porData` ("Simular próximo dia"): a demo não espera o relógio, envio agendado sai quando chega o dia.
 * Barbearia real (sem `demo`): só grava mensagem da sequência `enviar`, a que o dono mandou pelo WhatsApp.
 */
export async function rodarAutomacoes(
  db: SupabaseClient,
  barbeariaId: string,
  { porData = false, enviar: pedida }: { porData?: boolean; enviar?: string } = {},
): Promise<{ enviadas: number; paraRevisar: number; encerradas: number }> {
  const total = { enviadas: 0, paraRevisar: 0, encerradas: 0 };
  const barbearia = await carregarBarbearia(db, { id: barbeariaId });
  if (!barbearia) throw new Error("Barbearia não encontrada.");
  const agora = agoraDemo(barbearia.deslocamentoDias);
  const hoje = agora.slice(0, 10);

  const automacoes = (
    await tudo<Automacao>(db, "automacoes", "id, tipo, ligada, modo, passos, config", barbeariaId)
  ).filter((a) => a.ligada);
  if (!automacoes.length) return total;
  // lembreteDevido conta com os passos do mais distante ao mais próximo do horário
  for (const a of automacoes)
    if (a.tipo === "lembrete") (a.passos as PassoLembrete[]).sort((x, y) => y.antesHoras - x.antesHoras);

  const [base, sequencias] = await Promise.all([
    carregarBase(db, barbearia, hoje),
    tudo<Sequencia>(
      db,
      "sequencias",
      "id, automacao_id, cliente_id, referencia_id, estado, passo_feito, iniciada_em, ultimo_envio, encerrada_em, agendamento_id, rascunho",
      barbeariaId,
    ),
  ]);
  const clientes = new Map(base.clientes.map((c) => [c.id, c]));
  const marcacoes = new Map(base.marcacoes.map((m) => [m.id, m]));
  const assinaturas = new Map(base.assinaturas.map((a) => [a.id, a]));
  const assinantes = new Set(base.assinaturas.filter((a) => a.situacao === "ativa").map((a) => a.cliente_id));

  // --- sequências novas ---
  const doCliente = porChave(sequencias, (s) => `${s.automacao_id}|${s.cliente_id}`);
  const daReferencia = porChave(sequencias, (s) => `${s.automacao_id}|${s.referencia_id}`);

  async function criar(a: Automacao, clienteId: string, referenciaId: string | null) {
    const r = await db
      .from("sequencias")
      .insert({
        barbearia_id: barbeariaId,
        automacao_id: a.id,
        cliente_id: clienteId,
        referencia_id: referenciaId,
        iniciada_em: hoje,
      })
      .select("*")
      .single();
    // 23505: outra execução criou primeiro (uma_sequencia_ativa); ela cuida dessa
    if (r.error?.code !== "23505") sequencias.push(dados(r) as Sequencia);
  }

  for (const a of automacoes) {
    if (!a.passos.length) continue;
    const parou = (c: Cliente) => c.nao_chamar.includes(a.tipo);
    const anteriores = (c: Cliente) => doCliente.get(`${a.id}|${c.id}`) ?? [];

    if (a.tipo === "lembrete") {
      for (const m of base.marcacoes) {
        const c = clientes.get(m.cliente_id);
        // sem `c`: cadastrado entre as leituras, fica para a próxima
        if (!c || m.status !== "marcado" || !c.lembretes || parou(c) || daReferencia.has(`${a.id}|${m.id}`)) continue;
        if (lembreteDevido(0, m.inicio, agora, a.passos as PassoLembrete[]) !== null) await criar(a, c.id, m.id);
      }
    } else if (a.tipo === "plano_vencido") {
      for (const s of base.assinaturas) {
        const c = clientes.get(s.cliente_id);
        if (!c || s.situacao !== "ativa" || s.vence_em > hoje || parou(c)) continue;
        // uma cobrança por vencimento: sem resposta não recomeça; depois de pago, o próximo vencimento cobra
        const cobrado = (daReferencia.get(`${a.id}|${s.id}`) ?? []).some(
          (x) => x.estado === "na_sequencia" || (x.estado !== "pago" && x.iniciada_em >= s.vence_em),
        );
        if (!cobrado) await criar(a, c.id, s.id);
      }
    } else if (a.tipo === "sumido") {
      const cfg = { padraoDias: a.config.padraoDias ?? 30, usarRitmo: a.config.usarRitmo ?? true };
      for (const c of base.clientes) {
        if ((a.config.naoChamarAssinantes ?? true) && assinantes.has(c.id)) continue;
        if (!livre(anteriores(c), hoje, a.config.pausaDias ?? 60, parou(c))) continue;
        const dele = base.porCliente.get(c.id) ?? [];
        const r = ritmo(visitasDe(dele, agora).map((m) => m.inicio.slice(0, 10)), cfg, hoje);
        const temFuturo = dele.some((m) => m.status === "marcado" && m.inicio >= agora);
        if (ehSumido(r, temFuturo, hoje)) await criar(a, c.id, null);
      }
    } else {
      for (const c of base.clientes) {
        if (c.nascimento?.slice(5) !== hoje.slice(5)) continue;
        // 300 dias também contados do começo: quem já voltou não recebe outro parabéns no mesmo ano
        if (anteriores(c).some((s) => diasEntre(s.iniciada_em, hoje) < 300)) continue;
        if (livre(anteriores(c), hoje, 300, parou(c))) await criar(a, c.id, null);
      }
    }
  }

  // --- o passo da vez ---
  const gravar = async (s: Sequencia, campos: Partial<Sequencia>) =>
    dados(
      await db
        .from("sequencias")
        .update(campos)
        .eq("barbearia_id", barbeariaId)
        .eq("id", s.id)
        .eq("estado", s.estado), // quem acabou de agendar já virou "voltou": não sobrescreve
    );
  const fechar = async (s: Sequencia, estado: EstadoSeq) => {
    await gravar(s, { estado, encerrada_em: hoje, rascunho: null });
    total.encerradas++;
  };

  const porId = new Map(automacoes.map((a) => [a.id, a]));
  for (const s of sequencias) {
    const a = porId.get(s.automacao_id);
    const cliente = clientes.get(s.cliente_id);
    if (!a || !cliente || (s.estado !== "na_sequencia" && s.estado !== "respondeu")) continue;

    if (a.tipo === "plano_vencido") {
      const assinatura = assinaturas.get(s.referencia_id!);
      const evento =
        !assinatura || assinatura.situacao === "cancelada" ? "cancelou_plano" : assinatura.vence_em > hoje ? "pago" : null;
      if (evento) {
        await fechar(s, aoEvento(s.estado, evento));
        continue;
      }
    }

    if (s.estado === "respondeu") {
      // sem horário marcado até o fim do prazo: a pausa passa a contar daqui
      const vencido = diasEntre(s.ultimo_envio ?? s.iniciada_em, hoje) >= barbearia.retornoDias;
      if (!s.encerrada_em && !s.agendamento_id && vencido) {
        await gravar(s, { encerrada_em: hoje, rascunho: null });
        total.encerradas++;
      }
      continue;
    }

    if (cliente.nao_chamar.includes(a.tipo)) {
      await fechar(s, aoEvento(s.estado, "pediu_parar"));
      continue;
    }
    // virou assinante no meio da sequência: não recebe mais o "volta", nem o mimo
    if (a.tipo === "sumido" && (a.config.naoChamarAssinantes ?? true) && assinantes.has(cliente.id)) {
      await fechar(s, "encerrada");
      continue;
    }

    const marcacao = a.tipo === "lembrete" ? marcacoes.get(s.referencia_id!) : undefined;
    if (a.tipo === "lembrete" && (!marcacao || marcacao.status !== "marcado" || marcacao.inicio <= agora || !cliente.lembretes)) {
      await fechar(s, "encerrada");
      continue;
    }

    const montar = (numero: number): Rascunho => {
      const { texto, mimo } = montarPasso(base, barbearia, a, s, cliente, numero, agora);
      return { passo: numero, texto, mimo, editada: false, programadoPara: null };
    };
    // o que o dono não editou é refeito na hora: o guardado pode trazer horários que já passaram
    const atual = (r: Rascunho) => (r.editada || !a.passos[r.passo - 1] ? r : montar(r.passo));

    const enviar = async (r: Rascunho, agendado?: string) => {
      // o guardado continua com os campos: só o que sai é preenchido
      const texto = r.editada ? comHorarios(r.texto, montarCampos(base, barbearia, cliente, agora)) : r.texto;
      // campo sem valor (agenda lotada, configuração faltando) não vai para o cliente: fica para revisar
      const travada = texto.match(SOBRA)?.[0];
      if (travada) {
        await gravar(s, { rascunho: { ...r, programadoPara: null, travada } });
        total.paraRevisar++;
        return;
      }
      const gravada = await enviarModelo(db, {
        barbeariaId,
        sequenciaId: s.id,
        clienteId: s.cliente_id,
        passo: r.passo,
        texto,
        mimo: r.mimo,
        editada: r.editada,
        // nunca à frente do agora da demo: a resposta do cliente ficaria antes da mensagem que ela responde.
        // Agendado para hoje (ou "enviar agora") sai com a hora marcada pelo dono.
        em: [agendado?.startsWith(hoje) ? agendado : `${hoje}T${a.config.horarioEnvio ?? "10:00"}`, agora].sort()[0],
      });
      if (gravada) total.enviadas++;
    };

    const rascunho = s.rascunho;
    // no modo manual nada sai, nem o que foi agendado antes; passo que foi removido também não
    // em barbearia real, envio marcado que sobrou de uma tentativa não vale: só o da sequência pedida
    const marcado = barbearia.demo || s.id === pedida ? rascunho?.programadoPara : null;
    if (marcado && a.modo !== "manual" && a.passos[rascunho!.passo - 1]) {
      const chegou = porData ? marcado.slice(0, 10) <= hoje : marcado <= agora;
      if (chegou) await enviar(atual(rascunho!), marcado);
      continue;
    }

    let numero: number | null;
    if (marcacao) {
      numero = lembreteDevido(s.passo_feito, marcacao.inicio, agora, a.passos as PassoLembrete[]);
    } else {
      const acao = devido(
        { estado: s.estado, passoFeito: s.passo_feito, iniciadaEm: s.iniciada_em, ultimoEnvio: s.ultimo_envio },
        a.passos as Passo[],
        hoje,
        barbearia.retornoDias,
      );
      if (acao?.acao === "encerrar") await fechar(s, "sem_resposta");
      numero = acao?.acao === "enviar" ? acao.passo : null;
    }
    if (numero === null || a.modo === "manual") continue;
    const guardado = rascunho?.passo === numero ? rascunho : null;
    // automático só na demonstração; em barbearia real vale como semi
    if (a.modo === "automatico" && barbearia.demo) await enviar(guardado ? atual(guardado) : montar(numero));
    else if (!guardado) {
      await gravar(s, { rascunho: montar(numero) });
      total.paraRevisar++;
    }
  }
  return total;
}
