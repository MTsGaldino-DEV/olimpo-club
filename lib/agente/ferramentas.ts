// O que o modelo pode fazer. Os argumentos vêm do modelo, e o que ele lê é escrito pelo cliente: nada aqui
// confia neles. A barbearia e o número saem sempre do contexto, nunca dos argumentos.
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDias, brl, diaValido, livresQualquerUm, PASSO } from "../horarios.ts";
import { diaCurto, quando } from "../rotulos.ts";
import { agendar, cancelar, remarcar, type Resultado } from "../servidor/agendar.ts";
import { acharCliente, carregarBarbearia, carregarCatalogo, carregarOcupacao, carregarProximos, dados } from "../servidor/carregar.ts";
import { objeto } from "../servidor/painel-agenda.ts";
import { pedidoValido, somar } from "../servicos.ts";
import { lerConfig, type ConfigAgente } from "./instrucoes.ts";
import type { Ferramenta } from "./modelo.ts";
import { PASSAR } from "./rodar.ts";

export type Contexto = {
  db: SupabaseClient;
  barbeariaId: string;
  conversaId: string;
  clienteId: string | null;
  whatsapp: string;
  agora: string;
  /** Uma linha por escrita que deu certo, para o cliente saber dela se a resposta do modelo não sair. */
  feitas: string[];
};

export async function carregarConfig(db: SupabaseClient, barbeariaId: string): Promise<ConfigAgente> {
  return lerConfig(dados(await db.from("barbearias").select("agente").eq("id", barbeariaId).single())?.agente);
}

const DIAS_A_FRENTE = 14;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const NAO_ENCONTRADO = "Erro: Agendamento não encontrado.";

const texto = (v: unknown): v is string => typeof v === "string" && !/[\p{Cc}\p{Cs}]/u.test(v);
const textos = (v: unknown): v is string[] => Array.isArray(v) && v.every(texto);
const ausente = (v: unknown) => v === undefined || v === null || v === "";

const objetoJson = (properties: object, required: string[] = []) => ({ type: "object", properties, required });
const campo = (description: string) => ({ type: "string", description });
const lista = (description: string) => ({ type: "array", items: { type: "string" }, description });

type Proximo = Awaited<ReturnType<typeof carregarProximos>>[number];

export function ferramentas({ db, barbeariaId, conversaId, whatsapp, agora, feitas }: Contexto): Ferramenta[] {
  const hoje = agora.slice(0, 10);
  const barbearia = async () => (await carregarBarbearia(db, { id: barbeariaId }))!;
  /** Horários futuros do cliente desta conversa. */
  const meus = async () => carregarProximos(db, await barbearia(), whatsapp);

  async function resumo(a: Proximo, uso: string | null = null): Promise<string> {
    const { podeResponder } = await carregarConfig(db, barbeariaId);
    const preco = podeResponder.precos ? `, ${brl(a.total)}` : "";
    const plano = uso ? ` (plano: ${uso})` : "";
    return `${diaCurto(a.inicio.slice(0, 10))} ${a.inicio.slice(11)} com ${a.barbeiro}, ${a.servicos.join(" + ")}${preco}${plano}.`;
  }

  const registrar = (linha: string) => (feitas.push(linha), linha);

  async function feito(verbo: string, r: Resultado): Promise<string> {
    if (!r.ok) return `Erro: ${r.mensagem}`;
    const { id, inicio, uso, aviso } = r.agendamento;
    let detalhe: string;
    try {
      detalhe = await resumo((await meus()).find((x) => x.id === id)!, uso);
    } catch (e) {
      // o horário já está gravado: responder "erro" faria o modelo marcar de novo
      console.error("resumo do agendamento:", e);
      detalhe = `${diaCurto(inicio.slice(0, 10))} ${inicio.slice(11)}.`;
    }
    return registrar(`${verbo}: ${detalhe}${aviso ? ` Aviso: ${aviso}.` : ""}`);
  }

  /** Quem escreve confere antes se o dono não assumiu a conversa. */
  // ponytail: ele pode assumir entre a conferência e a escrita; travar no banco se isso aparecer
  const escrita = (executar: (a: Record<string, unknown>) => Promise<string>) => async (args: unknown) => {
    const c = dados(
      await db.from("conversas").select("estado").eq("barbearia_id", barbeariaId).eq("id", conversaId).maybeSingle(),
    );
    return c?.estado === "agente" ? executar(objeto(args)) : "Erro: o barbeiro assumiu a conversa. Não faça mais nada.";
  };

  async function buscar(args: unknown): Promise<string> {
    const { dia, barbeiro, servicos, aPartirDe } = objeto(args);
    const ate = addDias(hoje, DIAS_A_FRENTE);
    const [b, catalogo] = await Promise.all([barbearia(), carregarCatalogo(db, barbeariaId)]);
    if (!ausente(dia) && !(texto(dia) && diaValido(dia) && dia >= hoje && dia <= ate))
      return `Erro: dia inválido, use AAAA-MM-DD entre ${hoje} e ${ate}.`;
    if (!ausente(barbeiro) && !catalogo.barbeiros.some((x) => x.id === barbeiro))
      return "Erro: barbeiro inválido, use o id de um barbeiro da lista.";
    const pedidos = ausente(servicos) ? [] : servicos;
    if (!textos(pedidos) || (pedidos.length > 0 && !pedidoValido(pedidos, catalogo.servicos)))
      return "Erro: serviços inválidos, use os ids da lista.";
    if (!ausente(aPartirDe) && !(texto(aPartirDe) && HORA.test(aPartirDe))) return "Erro: aPartirDe inválido, use HH:MM.";

    const min = somar(pedidos, catalogo.servicos).min || PASSO;
    const ids = catalogo.barbeiros.map((x) => x.id).filter((id) => ausente(barbeiro) || id === barbeiro);
    const ocupacao = await carregarOcupacao(db, barbeariaId, hoje, ate);
    const dias = ausente(dia) ? Array.from({ length: DIAS_A_FRENTE + 1 }, (_, i) => addDias(hoje, i)) : [dia as string];
    const linhas: string[] = [];
    for (const d of dias) {
      let livres = livresQualquerUm(b.expediente, ocupacao, ids, d, min, agora);
      if (!ausente(aPartirDe)) livres = livres.filter((h) => h.hora >= (aPartirDe as string));
      // num dia pedido, espalha as opções: começo, meio e fim
      if (!ausente(dia) && livres.length > 3) livres = [livres[0], livres[Math.floor(livres.length / 2)], livres.at(-1)!];
      for (const { hora, barbeiroIds } of livres.slice(0, 3 - linhas.length)) {
        const nome = catalogo.barbeiros.find((x) => x.id === barbeiroIds[0])!.nome;
        linhas.push(`- ${quando(d, hora, hoje)} com ${nome} (barbeiroId: ${barbeiroIds[0]}, inicio: ${d}T${hora})`);
      }
      if (linhas.length === 3) break;
    }
    return linhas.length ? [`Horários livres para ${min} min:`, ...linhas].join("\n") : "Nenhum horário livre nesse período.";
  }

  return [
    {
      nome: "buscar_horarios",
      descricao: "Até 3 horários livres de verdade, de hoje até 14 dias. Informe os serviços para a duração certa.",
      parametros: objetoJson({
        dia: campo("AAAA-MM-DD. Sem ele, os próximos horários."),
        barbeiro: campo("id do barbeiro"),
        servicos: lista("ids dos serviços"),
        aPartirDe: campo("HH:MM, quando o cliente quer a partir de uma hora"),
      }),
      executar: buscar,
    },
    {
      nome: "marcar",
      descricao: "Marca um horário para o cliente desta conversa. Use barbeiroId e inicio como vieram de buscar_horarios.",
      parametros: objetoJson(
        {
          barbeiroId: campo("id do barbeiro"),
          inicio: campo("AAAA-MM-DDTHH:MM"),
          servicoIds: lista("ids dos serviços"),
          nome: campo("nome do cliente, só se ainda não tem cadastro"),
        },
        ["barbeiroId", "inicio", "servicoIds"],
      ),
      executar: escrita(async ({ barbeiroId, inicio, servicoIds, nome }) => {
        if (!texto(barbeiroId) || !texto(inicio) || !textos(servicoIds) || !(ausente(nome) || texto(nome)))
          return "Erro: informe barbeiroId e inicio de buscar_horarios e servicoIds da lista de serviços.";
        // o nome de quem já tem cadastro não muda por conversa
        const cadastrado = (await acharCliente(db, barbeariaId, whatsapp))?.nome.trim();
        const cliente = { whatsapp, nome: cadastrado || ausente(nome) ? undefined : (nome as string) };
        return feito("Marcado", await agendar(db, { barbeariaId, barbeiroId, inicio, servicoIds, cliente, origem: "agente" }));
      }),
    },
    {
      nome: "remarcar",
      descricao: "Muda o dia ou a hora de um horário marcado do cliente, com o mesmo barbeiro.",
      parametros: objetoJson({ agendamentoId: campo("id do horário marcado"), inicio: campo("AAAA-MM-DDTHH:MM") }, [
        "agendamentoId",
        "inicio",
      ]),
      executar: escrita(async ({ agendamentoId, inicio }) => {
        if (!texto(agendamentoId) || !texto(inicio)) return "Erro: informe agendamentoId e inicio.";
        // com `whatsapp`, só mexe em horário futuro deste cliente
        return feito("Remarcado", await remarcar(db, { barbeariaId, agendamentoId, whatsapp, inicio }));
      }),
    },
    {
      nome: "cancelar",
      descricao: "Cancela um horário marcado do cliente.",
      parametros: objetoJson({ agendamentoId: campo("id do horário marcado") }, ["agendamentoId"]),
      executar: escrita(async ({ agendamentoId }) => {
        const a = (await meus()).find((x) => x.id === agendamentoId);
        if (!a) return NAO_ENCONTRADO;
        const antes = await resumo(a);
        const r = await cancelar(db, { barbeariaId, agendamentoId: a.id, whatsapp });
        return r.ok ? registrar(`Cancelado: ${antes}`) : NAO_ENCONTRADO;
      }),
    },
    {
      nome: PASSAR,
      descricao: "Entrega a conversa para uma pessoa da barbearia.",
      parametros: objetoJson({ motivo: campo("o motivo, em poucas palavras") }, ["motivo"]),
      executar: async () => "Conversa passada para o barbeiro.",
    },
  ];
}
