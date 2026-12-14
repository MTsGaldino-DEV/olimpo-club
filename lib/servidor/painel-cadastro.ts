// Cadastro de clientes do painel. Como em painel-agenda.ts: o cliente tem a sessão do dono (vale a RLS),
// a barbearia vem da sessão e o resto chega do navegador, com tipo e posse conferidos aqui.
import type { SupabaseClient } from "@supabase/supabase-js";
import { ARQUIVO_GRANDE, lerClientes, lerNome, MAX_BYTES, MAX_LINHAS, nascimentoValido, type Invalido } from "../importar.ts";
import { agoraDemo, paraBanco } from "../relogio.ts";
import { ritmo, textoRitmo } from "../ritmo.ts";
import { AUTOMACOES_NOMES, whatsappCompleto } from "../rotulos.ts";
import type { TipoAutomacao } from "../tipos.ts";
import { achado, dados, planoDoCliente } from "./carregar.ts";
import { filtroDeBusca, objeto, recusa, type Resposta } from "./painel-agenda.ts";
import { carregarAutomacoes, cfgRitmo, historicoDoCliente, POR_PAGINA } from "./painel-clientes.ts";

type Barbearia = { id: string; deslocamentoDias: number };
export type ClienteCadastrado = { id: string; nome: string; whatsapp: string; nascimento: string | null };
export type Importacao = { novos: number; jaExistiam: number; invalidos: Invalido[]; erro?: string };
export type PedidoCliente = {
  id?: string;
  nome: string;
  whatsapp: string;
  nascimento: string; // "" ou "aaaa-mm-dd"
  lembretes: boolean;
  naoChamar: string[];
};

const SUMIU = "Cliente não encontrado.";
const REPETIDO = "Já existe um cliente com esse WhatsApp.";

export async function listarClientes(db: SupabaseClient, barbeariaId: string, o: { busca?: unknown; pagina?: unknown }) {
  const filtro = filtroDeBusca(o.busca);
  const pagina = Math.min(Math.max(1, Math.trunc(Number(o.pagina)) || 1), 1_000_000);
  const consulta = (colunas: string, opcoes?: { count: "exact"; head: true }) => {
    const q = db.from("clientes").select(colunas, opcoes).eq("barbearia_id", barbeariaId);
    return filtro ? q.ilike(filtro.coluna, filtro.padrao) : q;
  };
  // contagem à parte: pedida junto, uma página além do fim vira erro (416)
  const [linhas, contagem] = await Promise.all([
    consulta("id, nome, whatsapp, nascimento")
      .order("nome")
      .order("id")
      .range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1),
    consulta("id", { count: "exact", head: true }),
  ]);
  dados(contagem);
  return { clientes: (dados(linhas) ?? []) as unknown as ClienteCadastrado[], total: contagem.count ?? 0, pagina };
}

export type FichaCadastro = ClienteCadastrado & {
  lembretes: boolean;
  naoChamar: TipoAutomacao[];
  proximo: { inicio: string; servicos: string; barbeiro: string } | null;
  /** O mais recente primeiro. */
  historico: {
    id: string;
    inicio: string;
    servicos: string;
    barbeiro: string;
    total: number;
    status: "marcado" | "cancelado" | "faltou";
    usouPlano: boolean;
  }[];
  ultimaVisita: string | null; // dia
  gasto: number;
  ritmo: string;
  plano: { nome: string; venceEm: string; vencido: boolean; cortesMes: number | null; usados: number } | null;
};

/** Null: não existe nesta barbearia. */
export async function fichaCliente(db: SupabaseClient, barbearia: Barbearia, id: unknown): Promise<FichaCadastro | null> {
  if (typeof id !== "string") return null;
  const cliente = achado(
    await db
      .from("clientes")
      .select("id, nome, whatsapp, nascimento, lembretes, nao_chamar")
      .eq("barbearia_id", barbearia.id)
      .eq("id", id)
      .maybeSingle(),
  );
  if (!cliente) return null;
  const agora = agoraDemo(barbearia.deslocamentoDias);
  const hoje = agora.slice(0, 10);
  const [{ marcacoes, barbeiros, nomesDosServicos }, automacoes, assinante] = await Promise.all([
    historicoDoCliente(db, barbearia.id, cliente.id),
    carregarAutomacoes(db, barbearia.id),
    planoDoCliente(db, barbearia.id, cliente.id, hoje),
  ]);
  const itens = marcacoes.map((m) => ({
    id: m.id,
    inicio: m.inicio,
    servicos: nomesDosServicos(m.servico_ids),
    barbeiro: barbeiros.find((b) => b.id === m.barbeiro_id)?.nome ?? "—",
    total: Number(m.total),
    status: m.status,
    usouPlano: m.usou_plano,
  }));
  const marcados = itens.filter((m) => m.status === "marcado");
  const visitas = marcados.filter((m) => m.inicio < agora);
  const sumido = automacoes.find((a) => a.tipo === "sumido");
  const { plano, assinatura, usadosNoCiclo } = assinante;
  const { nao_chamar, ...dadosDele } = cliente;
  return {
    ...dadosDele,
    naoChamar: nao_chamar,
    proximo: marcados.find((m) => m.inicio >= agora) ?? null,
    historico: itens.reverse(),
    ultimaVisita: visitas.at(-1)?.inicio.slice(0, 10) ?? null,
    gasto: visitas.reduce((soma, m) => soma + m.total, 0),
    ritmo: textoRitmo(ritmo(visitas.map((m) => m.inicio.slice(0, 10)), cfgRitmo(sumido), hoje)),
    plano:
      plano && assinatura
        ? {
            nome: plano.nome,
            venceEm: assinatura.venceEm,
            vencido: hoje > assinatura.venceEm,
            cortesMes: plano.cortesMes,
            usados: usadosNoCiclo,
          }
        : null,
  };
}

async function agoraNoBanco(db: SupabaseClient, barbeariaId: string) {
  const loja = dados(await db.from("barbearias").select("deslocamento_dias").eq("id", barbeariaId).single())!;
  return paraBanco(agoraDemo(loja.deslocamento_dias));
}

/** Cria (sem `id`) ou edita. */
export async function gravarCliente(db: SupabaseClient, barbearia: Barbearia, pedido: unknown): Promise<Resposta & { id?: string }> {
  const p = objeto(pedido);
  const nome = lerNome(p.nome);
  if (!nome) return recusa("O nome vai de 2 a 60 caracteres.");
  const whatsapp = typeof p.whatsapp === "string" ? whatsappCompleto(p.whatsapp) : null;
  if (!whatsapp) return recusa("Confira o WhatsApp: DDD e número.");
  const agora = agoraDemo(barbearia.deslocamentoDias);
  const nascimento = p.nascimento === "" || p.nascimento === null ? null : p.nascimento;
  if (nascimento !== null && !(typeof nascimento === "string" && nascimentoValido(nascimento, agora.slice(0, 10))))
    return recusa("Data de nascimento inválida.");
  if (typeof p.lembretes !== "boolean") return recusa("Escolha de lembretes inválida.");
  const { naoChamar } = p;
  if (!Array.isArray(naoChamar) || !naoChamar.every((t) => typeof t === "string" && Object.hasOwn(AUTOMACOES_NOMES, t)))
    return recusa("Escolha de mensagens inválida.");

  const linha = { nome, whatsapp, nascimento, lembretes: p.lembretes, nao_chamar: [...new Set(naoChamar)] };
  if (p.id === undefined) {
    const r = await db
      .from("clientes")
      .insert({ barbearia_id: barbearia.id, ...linha, criado_em: paraBanco(agora) })
      .select("id")
      .single();
    if (r.error?.code === "23505") return recusa(REPETIDO);
    return { ok: true, id: dados(r)!.id };
  }
  if (typeof p.id !== "string") return recusa(SUMIU);
  const r = await db.from("clientes").update(linha).eq("barbearia_id", barbearia.id).eq("id", p.id).select("id");
  if (r.error?.code === "23505") return recusa(REPETIDO);
  return achado(r)?.length ? { ok: true, id: p.id } : recusa(SUMIU);
}

/** Horários, plano e mensagens automáticas dele saem junto (cascata no banco). */
export async function excluirCliente(db: SupabaseClient, barbeariaId: string, id: unknown): Promise<Resposta> {
  if (typeof id !== "string") return recusa(SUMIU);
  const apagados = achado(await db.from("clientes").delete().eq("barbearia_id", barbeariaId).eq("id", id).select("id"));
  return apagados?.length ? { ok: true } : recusa(SUMIU);
}

/** Só acrescenta: número que já está no cadastro fica como está. Nada entra se o arquivo passar dos limites. */
export async function importarClientes(db: SupabaseClient, barbeariaId: string, texto: string): Promise<Importacao> {
  const recusado = (erro: string): Importacao => ({ novos: 0, jaExistiam: 0, invalidos: [], erro });
  // cada caractere ocupa pelo menos um byte: um arquivo dentro do limite nunca passa daqui
  if (texto.length > MAX_BYTES) return recusado(ARQUIVO_GRANDE);
  if (texto.includes("\0")) return recusado("Esse arquivo não é um CSV. Na planilha, use Salvar como e escolha CSV.");
  const { validos, invalidos, linhas } = lerClientes(texto);
  if (linhas > MAX_LINHAS) return recusado(`O arquivo tem ${linhas} linhas e o máximo é ${MAX_LINHAS}. Divida em arquivos menores.`);

  const criado_em = await agoraNoBanco(db, barbeariaId);
  let novos = 0;
  // em lotes menores que o corte de 1000 linhas do PostgREST: só o que entrou volta na resposta
  for (let i = 0; i < validos.length; i += 500) {
    const lote = validos.slice(i, i + 500).map((c) => ({ barbearia_id: barbeariaId, ...c, criado_em }));
    const entraram = dados(
      await db.from("clientes").upsert(lote, { onConflict: "barbearia_id,whatsapp", ignoreDuplicates: true }).select("id"),
    );
    novos += entraram!.length;
  }
  return { novos, jaExistiam: validos.length - novos, invalidos };
}
