// Agendar, remarcar e cancelar, com toda a validação no servidor. Quem chama pode mandar qualquer id:
// barbeiro e serviços saem do catálogo da barbearia; cliente e agendamento são buscados com barbearia_id.
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDias, horariosLivres, limparWhatsapp, livresQualquerUm } from "../horarios.ts";
import { aplicarPlano } from "../plano.ts";
import { agoraDemo, doBanco, paraBanco } from "../relogio.ts";
import { aoEvento, type EstadoSeq } from "../sequencia.ts";
import { pedidoValido, somar } from "../servicos.ts";
import type { Expediente, Ocupado } from "../tipos.ts";
import { acharCliente, carregarBarbearia, carregarCatalogo, carregarOcupacao, dados, planoDoCliente } from "./carregar.ts";

export type PedidoAgendamento = {
  barbeariaId: string;
  barbeiroId: string | "qualquer";
  inicio: string; // local "YYYY-MM-DDTHH:mm"
  servicoIds: string[];
  cliente: { whatsapp: string; nome?: string; nascimento?: string; lembretes?: boolean } | { id: string };
  origem: "cliente" | "encaixe" | "agente" | "painel";
  foraDaGrade?: boolean; // só encaixe do dono
};

export type Resultado =
  | { ok: true; agendamento: { id: string; barbeiroId: string; inicio: string; min: number; total: number; aviso: string | null; uso: string | null } }
  | { ok: false; erro: "ocupado" | "invalido"; mensagem: string };

const invalido = (mensagem: string): Resultado => ({ ok: false, erro: "invalido", mensagem });
const OCUPADO: Resultado = { ok: false, erro: "ocupado", mensagem: "Esse horário acabou de ser ocupado. Escolha outro." };
const NAO_ENCONTRADO = "Agendamento não encontrado.";

/** `addDias(dia, 0)` devolve outro texto quando o dia não existe (31/02, mês 13). */
const diaValido = (dia: string) => /^\d{4}-\d{2}-\d{2}$/.test(dia) && addDias(dia, 0) === dia;
const inicioValido = (inicio: string) => /^.{10}T([01]\d|2[0-3]):[0-5]\d$/.test(inicio) && diaValido(inicio.slice(0, 10));

function erroDoPrazo(inicio: string, agora: string): Resultado | null {
  const dia = inicio.slice(0, 10);
  const hoje = agora.slice(0, 10);
  if (dia < hoje || dia > addDias(hoje, 60)) return invalido("Dia fora do período de agendamento.");
  return inicio > agora ? null : invalido("Esse horário já passou.");
}

/** Primeiro barbeiro livre na hora. Fora da grade do expediente é inválido; na grade e sem vaga, ocupado. */
function escolherBarbeiro(
  exp: Expediente,
  ocup: Ocupado[],
  ids: string[],
  inicio: string,
  min: number,
  agora: string,
): { barbeiroId: string } | Resultado {
  const [dia, hora] = inicio.split("T");
  const livre = livresQualquerUm(exp, ocup, ids, dia, min, agora).find((h) => h.hora === hora);
  if (livre) return { barbeiroId: livre.barbeiroIds[0] };
  return horariosLivres(exp, [], ids[0], dia, min, agora).includes(hora) ? OCUPADO : invalido("Horário fora do expediente.");
}

const fimNoBanco = (inicio: string, min: number) => new Date(Date.parse(paraBanco(inicio)) + min * 60_000).toISOString();

export async function agendar(db: SupabaseClient, p: PedidoAgendamento): Promise<Resultado> {
  if (!inicioValido(p.inicio)) return invalido("Horário inválido.");
  const barbearia = await carregarBarbearia(db, { id: p.barbeariaId });
  if (!barbearia) return invalido("Barbearia não encontrada.");
  const dia = p.inicio.slice(0, 10);
  const [{ barbeiros, servicos }, ocupacao] = await Promise.all([
    carregarCatalogo(db, barbearia.id),
    carregarOcupacao(db, barbearia.id, dia, dia),
  ]);
  const agora = agoraDemo(barbearia.deslocamentoDias);
  const hoje = agora.slice(0, 10);

  if (!pedidoValido(p.servicoIds, servicos)) return invalido("Escolha serviços válidos.");
  const ids = barbeiros.map((b) => b.id).filter((id) => p.barbeiroId === "qualquer" || id === p.barbeiroId);
  if (ids.length === 0) return invalido("Barbeiro inválido.");
  const foraDoPrazo = erroDoPrazo(p.inicio, agora);
  if (foraDoPrazo) return foraDoPrazo;

  // Cliente: quem já existe vem por id ou WhatsApp; os dados enviados são conferidos antes de gravar.
  let clienteId: string | null = null;
  let numero = "";
  const novos: { nome?: string; nascimento?: string; lembretes?: boolean } = {};
  if ("id" in p.cliente) {
    const c = dados(
      await db.from("clientes").select("id").eq("barbearia_id", barbearia.id).eq("id", p.cliente.id).maybeSingle(),
    );
    if (!c) return invalido("Cliente não encontrado.");
    clienteId = c.id;
  } else {
    const limpo = limparWhatsapp(p.cliente.whatsapp);
    if (!limpo) return invalido("WhatsApp inválido.");
    numero = limpo;
    clienteId = (await acharCliente(db, barbearia.id, numero))?.id ?? null;
    const nome = p.cliente.nome?.trim();
    if (nome || !clienteId) {
      if (!nome || nome.length < 2 || nome.length > 60) return invalido("Informe o nome, com 2 a 60 caracteres.");
      novos.nome = nome;
    }
    const nascimento = p.cliente.nascimento;
    if (nascimento) {
      if (!diaValido(nascimento) || nascimento < "1900-01-01" || nascimento >= hoje)
        return invalido("Data de nascimento inválida.");
      novos.nascimento = nascimento;
    }
    if (p.cliente.lembretes !== undefined) novos.lembretes = p.cliente.lembretes;
  }

  const { min } = somar(p.servicoIds, servicos);
  let barbeiroId = ids[0];
  if (p.foraDaGrade && p.origem === "encaixe") {
    if (p.barbeiroId === "qualquer") return invalido("Escolha o barbeiro do encaixe.");
  } else {
    const escolha = escolherBarbeiro(barbearia.expediente, ocupacao, ids, p.inicio, min, agora);
    if (!("barbeiroId" in escolha)) return escolha;
    barbeiroId = escolha.barbeiroId;
  }

  if (!clienteId) {
    // ignoreDuplicates: dois pedidos simultâneos do mesmo número novo não estouram a chave única
    dados(
      await db
        .from("clientes")
        .upsert(
          { barbearia_id: barbearia.id, whatsapp: numero, ...novos, criado_em: paraBanco(agora) },
          { onConflict: "barbearia_id,whatsapp", ignoreDuplicates: true },
        ),
    );
    clienteId = (await acharCliente(db, barbearia.id, numero))!.id;
  } else if (Object.keys(novos).length > 0) {
    dados(await db.from("clientes").update(novos).eq("barbearia_id", barbearia.id).eq("id", clienteId));
  }

  // ponytail: dois pedidos simultâneos do mesmo assinante podem usar o último corte duas vezes; travar no banco se importar.
  const assinante = await planoDoCliente(db, barbearia.id, clienteId!, hoje);
  const preco = aplicarPlano({ selecionados: p.servicoIds, servicos, hoje, ...assinante });

  const r = await db
    .from("agendamentos")
    .insert({
      barbearia_id: barbearia.id,
      barbeiro_id: barbeiroId,
      cliente_id: clienteId,
      inicio: paraBanco(p.inicio),
      fim: fimNoBanco(p.inicio, min),
      servico_ids: p.servicoIds,
      total: preco.total,
      usou_plano: preco.usaPlano,
      origem: p.origem,
      criado_em: paraBanco(agora),
    })
    .select("id")
    .single();
  if (r.error?.code === "23P01") return OCUPADO;
  if (r.error) throw new Error(`agendar: ${r.error.message}`);

  await fecharSequencias(db, barbearia.id, clienteId!, r.data.id);
  return {
    ok: true,
    agendamento: { id: r.data.id, barbeiroId, inicio: p.inicio, min, total: preco.total, aviso: preco.aviso, uso: preco.uso },
  };
}

/** O agendamento já está gravado: falha aqui só vai para o log, senão o cliente tentaria de novo. */
async function fecharSequencias(db: SupabaseClient, barbeariaId: string, clienteId: string, agendamentoId: string) {
  const abertas = await db
    .from("sequencias")
    .select("id, estado")
    .eq("barbearia_id", barbeariaId)
    .eq("cliente_id", clienteId)
    .in("estado", ["na_sequencia", "respondeu"]);
  if (abertas.error) return console.error("fecharSequencias:", abertas.error.message);
  for (const s of abertas.data) {
    const r = await db
      .from("sequencias")
      .update({ estado: aoEvento(s.estado as EstadoSeq, "agendou"), agendamento_id: agendamentoId })
      .eq("barbearia_id", barbeariaId)
      .eq("id", s.id);
    if (r.error) console.error("fecharSequencias:", r.error.message);
  }
}

/**
 * Agendamento `marcado` desta barbearia. Com `whatsapp` (pedido do próprio cliente), precisa ser dele
 * e ainda não ter começado.
 */
async function acharMarcado(
  db: SupabaseClient,
  p: { barbeariaId: string; agendamentoId: string; whatsapp?: string },
) {
  const barbearia = await carregarBarbearia(db, { id: p.barbeariaId });
  if (!barbearia) return null;
  const ag = dados(
    await db
      .from("agendamentos")
      .select("id, barbeiro_id, cliente_id, inicio, fim, total")
      .eq("barbearia_id", barbearia.id)
      .eq("id", p.agendamentoId)
      .eq("status", "marcado")
      .maybeSingle(),
  );
  if (!ag) return null;
  const agora = agoraDemo(barbearia.deslocamentoDias);
  if (p.whatsapp !== undefined) {
    const cliente = await acharCliente(db, barbearia.id, p.whatsapp);
    if (cliente?.id !== ag.cliente_id || doBanco(ag.inicio) <= agora) return null;
  }
  return { barbearia, ag, agora };
}

export async function remarcar(
  db: SupabaseClient,
  p: { barbeariaId: string; agendamentoId: string; whatsapp?: string; inicio: string; barbeiroId?: string },
): Promise<Resultado> {
  if (!inicioValido(p.inicio)) return invalido("Horário inválido.");
  const achado = await acharMarcado(db, p);
  if (!achado) return invalido(NAO_ENCONTRADO);
  const { barbearia, ag, agora } = achado;
  const foraDoPrazo = erroDoPrazo(p.inicio, agora);
  if (foraDoPrazo) return foraDoPrazo;

  const dia = p.inicio.slice(0, 10);
  const [{ barbeiros }, ocupacao] = await Promise.all([
    carregarCatalogo(db, barbearia.id),
    carregarOcupacao(db, barbearia.id, dia, dia, ag.id),
  ]);
  const pedido = p.barbeiroId ?? ag.barbeiro_id;
  const ids = barbeiros.map((b) => b.id).filter((id) => pedido === "qualquer" || id === pedido);
  if (ids.length === 0) return invalido("Barbeiro inválido.");
  // mantém a duração marcada, mesmo que o catálogo tenha mudado; o preço também não muda
  const min = (Date.parse(ag.fim) - Date.parse(ag.inicio)) / 60_000;
  const escolha = escolherBarbeiro(barbearia.expediente, ocupacao, ids, p.inicio, min, agora);
  if (!("barbeiroId" in escolha)) return escolha;

  const r = await db
    .from("agendamentos")
    .update({ barbeiro_id: escolha.barbeiroId, inicio: paraBanco(p.inicio), fim: fimNoBanco(p.inicio, min) })
    .eq("barbearia_id", barbearia.id)
    .eq("id", ag.id)
    .eq("status", "marcado")
    .select("id");
  if (r.error?.code === "23P01") return OCUPADO;
  if (r.error) throw new Error(`remarcar: ${r.error.message}`);
  if (r.data.length === 0) return invalido(NAO_ENCONTRADO);
  return {
    ok: true,
    agendamento: {
      id: ag.id,
      barbeiroId: escolha.barbeiroId,
      inicio: p.inicio,
      min,
      total: Number(ag.total),
      aviso: null,
      uso: null,
    },
  };
}

export async function cancelar(
  db: SupabaseClient,
  p: { barbeariaId: string; agendamentoId: string; whatsapp?: string },
): Promise<{ ok: boolean; mensagem?: string }> {
  const achado = await acharMarcado(db, p);
  if (!achado) return { ok: false, mensagem: NAO_ENCONTRADO };
  dados(
    await db
      .from("agendamentos")
      .update({ status: "cancelado" })
      .eq("barbearia_id", achado.barbearia.id)
      .eq("id", achado.ag.id),
  );
  return { ok: true };
}
