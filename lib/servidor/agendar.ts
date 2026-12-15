// Agendar, remarcar e cancelar, com toda a validação no servidor. Quem chama pode mandar qualquer id:
// barbeiro e serviços saem do catálogo da barbearia; cliente e agendamento são buscados com barbearia_id.
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDias, diaValido, horariosLivres, limparWhatsapp, livresQualquerUm } from "../horarios.ts";
import { aplicarPlano, cicloInicio } from "../plano.ts";
import { agoraDemo, doBanco, paraBanco } from "../relogio.ts";
import { aoEvento, type EstadoSeq } from "../sequencia.ts";
import { pedidoValido, somar } from "../servicos.ts";
import type { Expediente, Ocupado, Servico } from "../tipos.ts";
import { achado, acharCliente, carregarBarbearia, carregarCatalogo, carregarOcupacao, dados, planoDoCliente } from "./carregar.ts";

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
const LIMITE = "Você já tem 3 horários marcados. Cancele um ou fale com a barbearia.";

/** Resposta para quem não é o aparelho do cadastro: preço de tabela e nada do plano. O gravado não muda. */
export const semPlano = (agendamento: Extract<Resultado, { ok: true }>["agendamento"], tabela: number) =>
  ({ ...agendamento, total: tabela, aviso: null, uso: null, conferir: true });

const inicioValido = (inicio: string) => /^.{10}T([01]\d|2[0-3]):[0-5]\d$/.test(inicio) && diaValido(inicio.slice(0, 10));

/** `noMinuto`: aceita o minuto atual (encaixe de quem já está no balcão). */
function erroDoPrazo(inicio: string, agora: string, noMinuto = false): Resultado | null {
  const dia = inicio.slice(0, 10);
  const hoje = agora.slice(0, 10);
  if (dia < hoje || dia > addDias(hoje, 60)) return invalido("Dia fora do período de agendamento.");
  return inicio > agora || (noMinuto && inicio === agora) ? null : invalido("Esse horário já passou.");
}

/** Barbeiros livres na hora, na ordem. Fora da grade do expediente é inválido; na grade e sem vaga, ocupado. */
function barbeirosLivres(
  exp: Expediente,
  ocup: Ocupado[],
  ids: string[],
  inicio: string,
  min: number,
  agora: string,
): { livres: string[] } | Resultado {
  const [dia, hora] = inicio.split("T");
  const livre = livresQualquerUm(exp, ocup, ids, dia, min, agora).find((h) => h.hora === hora);
  if (livre) return { livres: livre.barbeiroIds };
  return horariosLivres(exp, [], ids[0], dia, min, agora).includes(hora) ? OCUPADO : invalido("Horário fora do expediente.");
}

const fimNoBanco = (inicio: string, min: number) => new Date(Date.parse(paraBanco(inicio)) + min * 60_000).toISOString();

/**
 * Grava no primeiro barbeiro que o banco aceitar (23P01: tomado entre a leitura e a escrita). Null: nenhum.
 * `data` nulo: o banco recusou pelo limite de horários do cliente.
 */
async function gravarNoPrimeiroLivre<T>(
  livres: string[],
  gravar: (barbeiroId: string) => PromiseLike<{ data: T; error: { code?: string; message: string } | null }>,
): Promise<{ barbeiroId: string; data: T | null } | null> {
  for (const barbeiroId of livres) {
    let r = await gravar(barbeiroId);
    // 40P01: inserts simultâneos se esperando na restrição de exclusão; repetir dá a resposta definitiva
    for (let i = 0; i < 3 && r.error?.code === "40P01"; i++) r = await gravar(barbeiroId);
    if (!r.error) return { barbeiroId, data: r.data };
    if (r.error.code === "OC001") return { barbeiroId, data: null }; // gatilho `limite_de_horarios`
    if (r.error.code !== "23P01") throw new Error(`gravar agendamento: ${r.error.message}`);
  }
  return null;
}

/** `aoCriarCadastro`: só é chamado quando foi este pedido que inseriu o cliente, mesmo que o horário não entre. */
export async function agendar(
  db: SupabaseClient,
  p: PedidoAgendamento,
  aoCriarCadastro?: (clienteId: string) => void,
): Promise<Resultado> {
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
  const encaixe = !!p.foraDaGrade && p.origem === "encaixe";
  const foraDoPrazo = erroDoPrazo(p.inicio, agora, encaixe);
  if (foraDoPrazo) return foraDoPrazo;

  // Cliente: quem já existe vem por id ou WhatsApp; os dados enviados são conferidos antes de gravar.
  let clienteId: string | null = null;
  let numero = "";
  const novos: { nome?: string; nascimento?: string; lembretes?: boolean } = {};
  if ("id" in p.cliente) {
    const c = achado(
      await db.from("clientes").select("id").eq("barbearia_id", barbearia.id).eq("id", p.cliente.id).maybeSingle(),
    );
    if (!c) return invalido("Cliente não encontrado.");
    clienteId = c.id;
  } else {
    const limpo = limparWhatsapp(p.cliente.whatsapp);
    if (!limpo) return invalido("WhatsApp inválido.");
    numero = limpo;
    const existente = await acharCliente(db, barbearia.id, numero);
    clienteId = existente?.id ?? null;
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
    const { lembretes } = p.cliente;
    if (lembretes !== undefined) {
      if (typeof lembretes !== "boolean") return invalido("Escolha de lembretes inválida.");
      novos.lembretes = lembretes;
    }
    // pedido público com o número de outra pessoa não reescreve os dados dela
    if (p.origem === "cliente") {
      if (existente?.nome.trim()) delete novos.nome;
      if (existente?.nascimento) delete novos.nascimento;
      // nem religa os lembretes que ela desligou (na demonstração, como sempre)
      if (existente && !barbearia.demo && novos.lembretes) delete novos.lembretes;
    }
  }

  const { min } = somar(p.servicoIds, servicos);
  let livres = [ids[0]];
  if (encaixe) {
    if (p.barbeiroId === "qualquer") return invalido("Escolha o barbeiro do encaixe.");
  } else {
    const vagos = barbeirosLivres(barbearia.expediente, ocupacao, ids, p.inicio, min, agora);
    if (!("livres" in vagos)) return vagos;
    livres = vagos.livres;
  }

  if (!clienteId) {
    // ignoreDuplicates: dois pedidos simultâneos do mesmo número novo não estouram a chave única,
    // e só o que inseriu recebe a linha de volta
    const criado = dados(
      await db
        .from("clientes")
        .upsert(
          { barbearia_id: barbearia.id, whatsapp: numero, ...novos, criado_em: paraBanco(agora) },
          { onConflict: "barbearia_id,whatsapp", ignoreDuplicates: true },
        )
        .select("id"),
    )?.[0]?.id;
    if (criado) aoCriarCadastro?.(criado);
    clienteId = criado ?? (await acharCliente(db, barbearia.id, numero))!.id;
  } else if (Object.keys(novos).length > 0) {
    dados(await db.from("clientes").update(novos).eq("barbearia_id", barbearia.id).eq("id", clienteId));
  }

  // ponytail: dois pedidos simultâneos do mesmo assinante podem usar o último corte duas vezes; travar no banco se importar.
  const assinante = await planoDoCliente(db, barbearia.id, clienteId!, dia);
  const preco = aplicarPlano({ selecionados: p.servicoIds, servicos, hoje, ...assinante });

  const gravado = await gravarNoPrimeiroLivre(livres, (barbeiroId) =>
    db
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
      .single(),
  );
  if (!gravado) return OCUPADO;
  if (!gravado.data) return invalido(LIMITE);
  const id: string = gravado.data.id;

  await fecharSequencias(db, barbearia.id, clienteId!, id, hoje);
  return {
    ok: true,
    agendamento: { id, barbeiroId: gravado.barbeiroId, inicio: p.inicio, min, total: preco.total, aviso: preco.aviso, uso: preco.uso },
  };
}

/**
 * Lembretes ficam de fora: há um por agendamento (`referencia_id`) e marcar de novo não encerra o anterior.
 * Plano vencido também: a cobrança para quando pagam, cancelam o plano ou o cliente responde, não por marcar horário.
 * Sequência sem nenhuma mensagem enviada é só encerrada: o cliente não voltou por causa dela.
 * O agendamento já está gravado: falha aqui só vai para o log, senão o cliente tentaria de novo. */
async function fecharSequencias(db: SupabaseClient, barbeariaId: string, clienteId: string, agendamentoId: string, hoje: string) {
  const abertas = await db
    .from("sequencias")
    .select("id, estado, passo_feito, automacoes!inner(tipo)")
    .eq("barbearia_id", barbeariaId)
    .eq("cliente_id", clienteId)
    .neq("automacoes.tipo", "lembrete")
    .neq("automacoes.tipo", "plano_vencido")
    .in("estado", ["na_sequencia", "respondeu"]);
  if (abertas.error) return console.error("fecharSequencias:", abertas.error.message);
  for (const s of abertas.data) {
    const r = await db
      .from("sequencias")
      .update(
        s.passo_feito === 0
          ? { estado: "encerrada", encerrada_em: hoje, rascunho: null }
          : { estado: aoEvento(s.estado as EstadoSeq, "agendou"), agendamento_id: agendamentoId },
      )
      .eq("barbearia_id", barbeariaId)
      .eq("id", s.id);
    if (r.error) console.error("fecharSequencias:", r.error.message);
  }
}

/**
 * Horário remarcado: a sequência de lembrete deixa de apontar para ele, e o motor cria outra para a data nova.
 * O horário já está gravado: falha aqui só vai para o log.
 */
async function soltarLembrete(db: SupabaseClient, barbeariaId: string, agendamentoId: string, hoje: string) {
  const fechada = await db
    .from("sequencias")
    .update({ estado: "encerrada", encerrada_em: hoje, rascunho: null })
    .eq("barbearia_id", barbeariaId)
    .eq("referencia_id", agendamentoId)
    .eq("estado", "na_sequencia");
  if (fechada.error) return console.error("soltarLembrete:", fechada.error.message);
  // quem respondeu ou parou mantém o estado, só perde o vínculo
  const solta = await db
    .from("sequencias")
    .update({ referencia_id: null })
    .eq("barbearia_id", barbeariaId)
    .eq("referencia_id", agendamentoId);
  if (solta.error) console.error("soltarLembrete:", solta.error.message);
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
  const ag = achado(
    await db
      .from("agendamentos")
      .select("id, barbeiro_id, cliente_id, inicio, fim, total, servico_ids")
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
  const marcado = await acharMarcado(db, p);
  if (!marcado) return invalido(NAO_ENCONTRADO);
  const { barbearia, ag, agora } = marcado;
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
  // mantém a duração marcada, mesmo que o catálogo tenha mudado
  const min = (Date.parse(ag.fim) - Date.parse(ag.inicio)) / 60_000;
  const vagos = barbeirosLivres(barbearia.expediente, ocupacao, ids, p.inicio, min, agora);
  if (!("livres" in vagos)) return vagos;

  // Mudou de ciclo do plano: vale a cota do ciclo novo (o próprio agendamento está no antigo, não conta).
  const assinante = await planoDoCliente(db, barbearia.id, ag.cliente_id, dia);
  const inicioPlano = assinante.assinatura?.inicio;
  let preco: ReturnType<typeof aplicarPlano> | null = null;
  if (inicioPlano && cicloInicio(inicioPlano, doBanco(ag.inicio).slice(0, 10)) !== cicloInicio(inicioPlano, dia)) {
    // inclui serviços desativados depois da marcação, senão sairiam de graça
    const servicos = dados(
      await db.from("servicos").select("id, nome, tipo, preco, min, itens").eq("barbearia_id", barbearia.id),
    ) as Servico[];
    preco = aplicarPlano({ selecionados: ag.servico_ids, servicos, hoje: agora.slice(0, 10), ...assinante });
  }

  const gravado = await gravarNoPrimeiroLivre(vagos.livres, (barbeiroId) =>
    db
      .from("agendamentos")
      .update({
        barbeiro_id: barbeiroId,
        inicio: paraBanco(p.inicio),
        fim: fimNoBanco(p.inicio, min),
        ...(preco && { total: preco.total, usou_plano: preco.usaPlano }),
      })
      .eq("barbearia_id", barbearia.id)
      .eq("id", ag.id)
      .eq("status", "marcado")
      .select("id"),
  );
  if (!gravado) return OCUPADO;
  if (gravado.data!.length === 0) return invalido(NAO_ENCONTRADO);
  await soltarLembrete(db, barbearia.id, ag.id, agora.slice(0, 10));
  return {
    ok: true,
    agendamento: {
      id: ag.id,
      barbeiroId: gravado.barbeiroId,
      inicio: p.inicio,
      min,
      total: preco ? preco.total : Number(ag.total),
      aviso: preco?.aviso ?? null,
      uso: preco?.uso ?? null,
    },
  };
}

export async function cancelar(
  db: SupabaseClient,
  p: { barbeariaId: string; agendamentoId: string; whatsapp?: string },
): Promise<{ ok: boolean; mensagem?: string }> {
  const marcado = await acharMarcado(db, p);
  if (!marcado) return { ok: false, mensagem: NAO_ENCONTRADO };
  const cancelados = dados(
    await db
      .from("agendamentos")
      .update({ status: "cancelado" })
      .eq("barbearia_id", marcado.barbearia.id)
      .eq("id", marcado.ag.id)
      .eq("status", "marcado")
      .select("id"),
  );
  return cancelados?.length ? { ok: true } : { ok: false, mensagem: NAO_ENCONTRADO };
}
