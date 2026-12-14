// Conversas do WhatsApp (simulado): receber, responder e listar. Como nos outros arquivos do painel: o cliente
// tem a sessão do dono (vale a RLS), a barbearia vem da sessão e o que chega do navegador é conferido aqui.
import type { SupabaseClient } from "@supabase/supabase-js";
import { escolherAgente, type Agente } from "../agente/index.ts";
import { limparWhatsapp } from "../horarios.ts";
import { FORA_DA_JANELA, janelaAberta, pediuParar } from "../mensagens.ts";
import { agoraDemo, doBanco, instanteDemo } from "../relogio.ts";
import { whatsappCompleto } from "../rotulos.ts";
import { aoEvento, type EstadoSeq } from "../sequencia.ts";
import type { TipoAutomacao } from "../tipos.ts";
import { acharOuCriarConversa } from "./automacoes.ts";
import { achado, dados, todas } from "./carregar.ts";
import { objeto, procurarClientes, recusa, type Resposta } from "./painel-agenda.ts";

export type Estado = "agente" | "precisa_voce" | "dono" | "fechada";
export type Aba = "conversando" | "precisa" | "fechadas";
export type Autor = "cliente" | "barbearia" | "agente" | "automacao";
/** `em` em texto local "YYYY-MM-DDTHH:mm". */
export type Mensagem = { id: string; autor: Autor; texto: string; em: string };
export type ItemCaixa = {
  id: string;
  nome: string | null; // nulo: número sem cadastro
  whatsapp: string;
  estado: Estado;
  motivo: string | null;
  ultima: Omit<Mensagem, "id"> | null;
};
export type ConversaAberta = Omit<ItemCaixa, "ultima"> & { janela: boolean; mensagens: Mensagem[]; temMais: boolean };
export type Contato = { whatsapp: string; nome: string | null };

const ESTADOS: Record<Aba, Estado[]> = {
  conversando: ["agente", "dono"],
  precisa: ["precisa_voce"],
  fechadas: ["fechada"],
};
export const POR_PAGINA = 50;
const NA_TELA = 200; // mensagens por conversa
const MAX_TEXTO = 1000;
const SEM_CONVERSA = "Conversa não encontrada.";

const textoValido = (v: unknown): v is string => typeof v === "string" && !!v.trim() && v.trim().length <= MAX_TEXTO;

async function deslocamento(db: SupabaseClient, barbeariaId: string): Promise<number> {
  return dados(await db.from("barbearias").select("deslocamento_dias").eq("id", barbeariaId).single())!.deslocamento_dias;
}

/** O cliente escreveu: grava, para as sequências dele e, se a conversa é do agente, chama o agente. */
export async function receberMensagem(
  db: SupabaseClient,
  p: { barbeariaId: string; whatsapp: string; texto: string },
  agente?: Agente,
): Promise<{ conversaId: string }> {
  const whatsapp = limparWhatsapp(p.whatsapp);
  const texto = p.texto.trim();
  if (!whatsapp || !texto) throw new Error("Mensagem sem número ou sem texto.");
  const dias = await deslocamento(db, p.barbeariaId);
  const agora = agoraDemo(dias);
  const em = instanteDemo(dias);
  const cliente = dados(
    await db
      .from("clientes")
      .select("id, nao_chamar")
      .eq("barbearia_id", p.barbeariaId)
      .eq("whatsapp", whatsapp)
      .maybeSingle(),
  ) as { id: string; nao_chamar: string[] } | null;
  const conversa = await acharOuCriarConversa(db, p.barbeariaId, whatsapp, cliente?.id ?? null);

  dados(
    await db
      .from("mensagens")
      .insert({ barbearia_id: p.barbeariaId, conversa_id: conversa.id, autor: "cliente", texto, em }),
  );
  dados(
    await db
      .from("conversas")
      .update({
        ultima_do_cliente: em,
        ...(conversa.estado === "fechada" && { estado: "precisa_voce", motivo: "Voltou a escrever" }),
      })
      .eq("barbearia_id", p.barbeariaId)
      .eq("id", conversa.id),
  );
  if (cliente) await responderSequencias(db, p.barbeariaId, cliente, pediuParar(texto), agora.slice(0, 10));

  if (conversa.estado === "agente") {
    try {
      const quem = agente ?? escolherAgente();
      await quem.responder({ db, barbeariaId: p.barbeariaId, conversaId: conversa.id, agora });
    } catch (e) {
      // a mensagem já está gravada: sem resposta do agente, alguém precisa ver
      console.error("agente:", e);
      await mudarEstado(db, conversa.id, "precisa_voce", "O agente falhou: responda pelo painel", "agente");
    }
  }
  return { conversaId: conversa.id };
}

/**
 * Resposta comum: as sequências na fila viram "respondeu", menos o lembrete, que continua lembrando.
 * Pedido para parar: vale para as em aberto, já respondidas ou não; sem nenhuma, para a automação da mais
 * recente. Nos dois casos o tipo entra em `nao_chamar`.
 */
async function responderSequencias(
  db: SupabaseClient,
  barbeariaId: string,
  cliente: { id: string; nao_chamar: string[] },
  parar: boolean,
  hoje: string,
) {
  const dele = dados(
    await db
      .from("sequencias")
      .select("id, estado, encerrada_em, automacoes(tipo)")
      .eq("barbearia_id", barbeariaId)
      .eq("cliente_id", cliente.id)
      .order("ultimo_envio", { ascending: false, nullsFirst: false })
      .order("iniciada_em", { ascending: false }),
  ) as unknown as { id: string; estado: EstadoSeq; encerrada_em: string | null; automacoes: { tipo: TipoAutomacao } }[];
  const abertas = dele.filter((s) => s.estado === "na_sequencia" || (s.estado === "respondeu" && !s.encerrada_em));
  const mudam = parar ? abertas : abertas.filter((s) => s.estado === "na_sequencia" && s.automacoes.tipo !== "lembrete");
  if (mudam.length)
    dados(
      await db
        .from("sequencias")
        .update({
          estado: aoEvento("na_sequencia", parar ? "pediu_parar" : "respondeu"),
          // quem só respondeu é encerrado pelo motor, depois do prazo para agendar
          ...(parar && { encerrada_em: hoje }),
          rascunho: null,
        })
        .eq("barbearia_id", barbeariaId)
        .in("id", mudam.map((s) => s.id))
        .in("estado", ["na_sequencia", "respondeu"]), // quem acabou de agendar já virou "voltou"
    );
  if (!parar) return;
  const tipos = (abertas.length ? abertas : dele.slice(0, 1)).map((s) => s.automacoes.tipo);
  if (!tipos.length) return;
  const nao_chamar = [...new Set([...cliente.nao_chamar, ...tipos])];
  dados(await db.from("clientes").update({ nao_chamar }).eq("barbearia_id", barbeariaId).eq("id", cliente.id));
}

/** Texto livre da barbearia: só dentro da janela de 24 horas. */
export async function enviarDaBarbearia(
  db: SupabaseClient,
  p: { conversaId: string; texto: string; autor: "barbearia" | "agente" },
): Promise<{ ok: true } | { ok: false; mensagem: string }> {
  if (!textoValido(p.texto)) return { ok: false, mensagem: `A mensagem vai de 1 a ${MAX_TEXTO} caracteres.` };
  const conversa = achado(
    await db
      .from("conversas")
      .select("barbearia_id, ultima_do_cliente, barbearias(deslocamento_dias)")
      .eq("id", p.conversaId)
      .maybeSingle(),
  ) as unknown as {
    barbearia_id: string;
    ultima_do_cliente: string | null;
    barbearias: { deslocamento_dias: number };
  } | null;
  if (!conversa) return { ok: false, mensagem: SEM_CONVERSA };
  const dias = conversa.barbearias.deslocamento_dias;
  const ultima = conversa.ultima_do_cliente;
  if (!janelaAberta(ultima && doBanco(ultima), agoraDemo(dias))) return { ok: false, mensagem: FORA_DA_JANELA };
  dados(
    await db.from("mensagens").insert({
      barbearia_id: conversa.barbearia_id,
      conversa_id: p.conversaId,
      autor: p.autor,
      texto: p.texto.trim(),
      em: instanteDemo(dias),
    }),
  );
  return { ok: true };
}

/** Com `de`, só muda se a conversa ainda estiver nesse estado (o dono pode ter assumido). False: não mudou. */
export async function mudarEstado(
  db: SupabaseClient,
  conversaId: string,
  estado: Estado,
  motivo?: string,
  de?: Estado,
): Promise<boolean> {
  const q = db.from("conversas").update({ estado, motivo: motivo ?? null }).eq("id", conversaId);
  return !!dados(await (de ? q.eq("estado", de) : q).select("id"))?.length;
}

// --- ações do painel: argumentos vindos do navegador ---

async function minhaConversa(db: SupabaseClient, barbeariaId: string, id: unknown): Promise<string | null> {
  if (typeof id !== "string") return null;
  const c = achado(await db.from("conversas").select("id").eq("barbearia_id", barbeariaId).eq("id", id).maybeSingle());
  return c && c.id;
}

/** Resposta escrita pelo dono. Quem responde assume: o agente não fala por cima. */
export async function responderConversa(db: SupabaseClient, barbeariaId: string, pedido: unknown): Promise<Resposta> {
  const { conversaId, texto } = objeto(pedido);
  const id = await minhaConversa(db, barbeariaId, conversaId);
  if (!id) return recusa(SEM_CONVERSA);
  if (typeof texto !== "string") return recusa("Escreva uma mensagem.");
  const r = await enviarDaBarbearia(db, { conversaId: id, texto, autor: "barbearia" });
  if (r.ok) await mudarEstado(db, id, "dono");
  return r;
}

/** Assumir, devolver ao agente e fechar. */
export async function moverConversa(db: SupabaseClient, barbeariaId: string, conversaId: unknown, estado: unknown): Promise<Resposta> {
  if (estado !== "agente" && estado !== "dono" && estado !== "fechada") return recusa("Ação inválida.");
  const id = await minhaConversa(db, barbeariaId, conversaId);
  if (!id) return recusa(SEM_CONVERSA);
  await mudarEstado(db, id, estado);
  return { ok: true };
}

/** O que quem apresenta digita no celular, no papel do cliente. */
export async function simularCliente(db: SupabaseClient, barbeariaId: string, pedido: unknown): Promise<Resposta> {
  const { whatsapp, texto } = objeto(pedido);
  const numero = typeof whatsapp === "string" ? whatsappCompleto(whatsapp) : null;
  if (!numero) return recusa("Número de WhatsApp incompleto.");
  if (!textoValido(texto)) return recusa(`A mensagem vai de 1 a ${MAX_TEXTO} caracteres.`);
  await receberMensagem(db, { barbeariaId, whatsapp: numero, texto });
  return { ok: true };
}

// --- leituras das telas ---

export async function contarPrecisaVoce(db: SupabaseClient, barbeariaId: string): Promise<number> {
  const r = await db
    .from("conversas")
    .select("id", { count: "exact", head: true })
    .eq("barbearia_id", barbeariaId)
    .eq("estado", "precisa_voce");
  if (r.error) throw new Error(r.error.message);
  return r.count ?? 0;
}

/**
 * Conversas nos estados pedidos, da mensagem mais recente para a mais antiga.
 * ponytail: lê todas (no máximo uma por número) para ordenar pela última mensagem, coisa que o PostgREST não
 * faz por tabela filha. Se pesar: coluna `ultima_em` em `conversas` e índice de `mensagens` por conversa.
 */
async function conversasRecentes(db: SupabaseClient, barbeariaId: string, estados: Estado[]): Promise<ItemCaixa[]> {
  type Linha = Omit<ItemCaixa, "nome" | "ultima"> & {
    clientes: { nome: string } | null;
    mensagens: { autor: Autor; texto: string; em: string }[];
  };
  const linhas = await todas<Linha>(() =>
    db
      .from("conversas")
      .select("id, whatsapp, estado, motivo, clientes(nome), mensagens(autor, texto, em)")
      .eq("barbearia_id", barbeariaId)
      .in("estado", estados)
      .order("id")
      .order("em", { referencedTable: "mensagens", ascending: false })
      .limit(1, { referencedTable: "mensagens" }),
  );
  // "YYYY-MM-DDTHH:mm..." do banco vem sempre no mesmo formato e fuso: ordena como texto
  const quando = (l: Linha) => l.mensagens[0]?.em ?? "";
  return linhas
    .sort((a, b) => quando(b).localeCompare(quando(a)))
    .map(({ clientes, mensagens, ...c }) => {
      const [m] = mensagens;
      return { ...c, nome: clientes?.nome ?? null, ultima: m ? { ...m, em: doBanco(m.em) } : null };
    });
}

export async function carregarCaixa(
  db: SupabaseClient,
  barbeariaId: string,
  aba: Aba,
  pagina: number,
): Promise<{ itens: ItemCaixa[]; total: number }> {
  const todasDaAba = await conversasRecentes(db, barbeariaId, ESTADOS[aba]);
  const de = (pagina - 1) * POR_PAGINA;
  return { itens: todasDaAba.slice(de, de + POR_PAGINA), total: todasDaAba.length };
}

/** As últimas `NA_TELA`, em ordem de chegada. */
async function ultimasMensagens(db: SupabaseClient, barbeariaId: string, conversaId: string) {
  const linhas = dados(
    await db
      .from("mensagens")
      .select("id, autor, texto, em")
      .eq("barbearia_id", barbeariaId)
      .eq("conversa_id", conversaId)
      .order("em", { ascending: false })
      .order("passo", { ascending: false })
      .order("id")
      .limit(NA_TELA + 1),
  ) as Mensagem[];
  return {
    mensagens: linhas
      .slice(0, NA_TELA)
      .reverse()
      .map((m) => ({ ...m, em: doBanco(m.em) })),
    temMais: linhas.length > NA_TELA,
  };
}

export async function carregarConversa(db: SupabaseClient, barbeariaId: string, id: unknown): Promise<ConversaAberta | null> {
  if (typeof id !== "string") return null;
  const c = achado(
    await db
      .from("conversas")
      .select("id, whatsapp, estado, motivo, ultima_do_cliente, clientes(nome), barbearias(deslocamento_dias)")
      .eq("barbearia_id", barbeariaId)
      .eq("id", id)
      .maybeSingle(),
  ) as unknown as
    | (Omit<ItemCaixa, "nome" | "ultima"> & {
        ultima_do_cliente: string | null;
        clientes: { nome: string } | null;
        barbearias: { deslocamento_dias: number };
      })
    | null;
  if (!c) return null;
  const { ultima_do_cliente, clientes, barbearias, ...resto } = c;
  return {
    ...resto,
    nome: clientes?.nome ?? null,
    janela: janelaAberta(ultima_do_cliente && doBanco(ultima_do_cliente), agoraDemo(barbearias.deslocamento_dias)),
    ...(await ultimasMensagens(db, barbeariaId, c.id)),
  };
}

/** O celular do simulador: a conversa de um número, que pode ainda não existir. */
export async function carregarChat(
  db: SupabaseClient,
  barbeariaId: string,
  whatsapp: string,
): Promise<{ nome: string | null; mensagens: Mensagem[]; temMais: boolean }> {
  const porNumero = (tabela: string, colunas: string) =>
    db.from(tabela).select(colunas).eq("barbearia_id", barbeariaId).eq("whatsapp", whatsapp).maybeSingle();
  const [cliente, conversa] = await Promise.all([porNumero("clientes", "nome"), porNumero("conversas", "id")]);
  const nome = (dados(cliente) as unknown as { nome: string } | null)?.nome ?? null;
  const id = (dados(conversa) as unknown as { id: string } | null)?.id;
  return { nome, ...(id ? await ultimasMensagens(db, barbeariaId, id) : { mensagens: [], temMais: false }) };
}

/** Lista do simulador. Sem busca: quem trocou mensagem há pouco, completado com clientes em ordem de nome. */
export async function carregarContatos(db: SupabaseClient, barbeariaId: string, q: string): Promise<Contato[]> {
  if (q.trim().length >= 2) return procurarClientes(db, barbeariaId, q);
  const [recentes, clientes] = await Promise.all([
    conversasRecentes(db, barbeariaId, ["agente", "precisa_voce", "dono", "fechada"]),
    db.from("clientes").select("whatsapp, nome").eq("barbearia_id", barbeariaId).order("nome").limit(POR_PAGINA),
  ]);
  const lista = new Map<string, Contato>();
  for (const c of [...recentes, ...(dados(clientes) as Contato[])])
    if (!lista.has(c.whatsapp)) lista.set(c.whatsapp, { whatsapp: c.whatsapp, nome: c.nome });
  return [...lista.values()].slice(0, POR_PAGINA);
}
