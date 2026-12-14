// Monta os dados de exemplo de uma barbearia a partir do dia da demo. Sem relógio e sem Math.random:
// mesma definição, mesmo dia e mesma semente dão as mesmas linhas (ids incluídos).
import { addDias, brl, DIAS_CURTOS, diaSemana, hhmm, minutos, PASSO } from "../horarios.ts";
import { preencher } from "../mensagens.ts";
import { aplicarPlano, cicloInicio } from "../plano.ts";
import { addMeses, diasEntre, paraBanco } from "../relogio.ts";
import type { EstadoSeq } from "../sequencia.ts";
import type { Passo, PassoLembrete, Plano, Servico, TipoAutomacao } from "../tipos.ts";
import { AUTOMACOES, ORIGEM, type DefBarbearia } from "./barbearias.ts";

export type LinhasDemo = ReturnType<typeof gerarDemo>;

const ALMOCO: [number, number] = [720, 780];
const ANOS = [1984, 1988, 1992, 1996, 2000, 2004]; // todos bissextos: 29/02 sempre existe

function mulberry32(a: number) {
  return () => {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ddmm = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

export function gerarDemo(def: DefBarbearia, hoje: string, semente: number) {
  // o slug entra na semente: cada barbearia tem os próprios ids
  const rnd = mulberry32([...def.barbearia.slug].reduce((h, c) => Math.imul(h, 31) + c.charCodeAt(0), semente));
  const inteiro = (n: number) => Math.floor(rnd() * n);
  const hex = (n: number) => Array.from({ length: n }, () => inteiro(16).toString(16)).join("");
  const id = () => `${hex(8)}-${hex(4)}-4${hex(3)}-8${hex(3)}-${hex(12)}`;

  const exp = def.barbearia.expediente;
  const antes = (dias: number) => addDias(hoje, -dias);
  /** O próprio dia ou o mais próximo em que a barbearia abre, andando para trás (-1) ou para a frente (1). */
  const aberto = (dia: string, sentido = -1) => {
    while (!exp[diaSemana(dia)]) dia = addDias(dia, sentido);
    return dia;
  };

  const barbeiros = def.barbeiros.map((b, ordem) => ({ id: id(), nome: b.nome, cor: b.cor, ordem, ativo: true }));
  const idServico = new Map(def.servicos.map((s) => [s.chave, id()]));
  const sid = (chave: string) => idServico.get(chave)!;
  const servicos = def.servicos.map((s, ordem) => ({
    id: sid(s.chave),
    nome: s.nome,
    tipo: s.tipo,
    preco: s.preco,
    min: s.min,
    itens: s.itens?.map(sid) ?? null,
    ordem,
    ativo: true,
  }));
  const catalogo: Servico[] = servicos;
  const planos = def.planos.map((p) => ({
    id: id(),
    nome: p.nome,
    preco: p.preco,
    tipo: p.tipo,
    cortes_mes: p.cortes_mes,
    servico_ids: p.servicos.map(sid),
    ativo: true,
  }));
  const automacoes = AUTOMACOES.map((a) => {
    const passos = (a.passos as (Passo | PassoLembrete)[]).map((p) => ("mimo" in p && p.mimo ? { ...p, mimo: def.mimo } : p));
    return { id: id(), tipo: a.tipo, ligada: true, modo: a.modo, passos, config: a.config };
  });

  const clientes = def.clientes.map((nome, i) => ({
    id: id(),
    nome,
    whatsapp: `3390000${String(def.numeroInicial + i).padStart(4, "0")}`,
    nascimento: `${ANOS[inteiro(ANOS.length)]}-${String(1 + inteiro(12)).padStart(2, "0")}-${String(1 + inteiro(28)).padStart(2, "0")}` as string | null,
    lembretes: rnd() < 0.85,
    nao_chamar: [] as string[],
    criado_em: "",
  }));
  type Cliente = (typeof clientes)[number];

  // --- agenda ---
  const ocupados = new Map<string, [number, number][]>();
  const agendamentos: {
    id: string;
    barbeiro_id: string;
    cliente_id: string;
    inicio: string;
    fim: string;
    servico_ids: string[];
    total: number;
    usou_plano: boolean;
    status: "marcado" | "cancelado" | "faltou";
    origem: "cliente" | "encaixe" | "agente" | "painel";
    criado_em: string;
  }[] = [];

  /** Grava no primeiro horário livre do barbeiro, procurando a partir de um ponto sorteado. */
  function marcar(
    cliente: Cliente,
    barbeiro: number,
    dia: string,
    chaves: string[],
    o: { criadoEm?: string; status?: "marcado" | "faltou" } = {},
  ) {
    const [abre, fecha] = exp[diaSemana(dia)]!;
    const min = chaves.reduce((s, c) => s + def.servicos.find((x) => x.chave === c)!.min, 0);
    const chave = `${barbeiro}|${dia}`;
    const ja = ocupados.get(chave) ?? [ALMOCO];
    const vagas = (fecha - abre) / PASSO;
    const partida = inteiro(vagas);
    for (let k = 0; k < vagas; k++) {
      const de = abre + ((partida + k) % vagas) * PASSO;
      const ate = de + min;
      if (ate > fecha || ja.some(([a, b]) => de < b && a < ate)) continue;
      ocupados.set(chave, [...ja, [de, ate]]);
      const sorte = rnd();
      // sempre antes de hoje: o reinício pode acontecer de manhã cedo
      const marcadoEm = addDias(dia < hoje ? dia : hoje, -(1 + inteiro(4)));
      const linha = {
        id: id(),
        barbeiro_id: barbeiros[barbeiro].id,
        cliente_id: cliente.id,
        inicio: paraBanco(`${dia}T${hhmm(de)}`),
        fim: paraBanco(`${dia}T${hhmm(ate)}`),
        servico_ids: chaves.map(sid),
        total: 0,
        usou_plano: false,
        status: o.status ?? ("marcado" as const),
        origem: sorte < 0.7 ? ("cliente" as const) : sorte < 0.8 ? ("encaixe" as const) : sorte < 0.9 ? ("agente" as const) : ("painel" as const),
        criado_em: paraBanco(o.criadoEm ?? `${marcadoEm}T${hhmm(600 + inteiro(480))}`),
      };
      agendamentos.push(linha);
      return { ...linha, dia, hora: hhmm(de) };
    }
    return null;
  }

  const gostos = [["corte"], ["corte"], ["corte"], ["combo"], ["barba"], ["corte", def.servicos[1].chave]];
  const gosto = (i: number) => gostos[i % gostos.length];
  const preferido = (i: number) => i % barbeiros.length;
  const visitar = (i: number, dia: string, chaves = gosto(i), o?: Parameters<typeof marcar>[4]) => {
    for (let k = 0; k < barbeiros.length; k++) {
      const ag = marcar(clientes[i], (preferido(i) + k) % barbeiros.length, dia, chaves, o);
      if (ag) return ag;
    }
    return null;
  };
  /** Visitas a cada `intervalo` dias terminando em `ultima`, em até 6 meses. */
  const historico = (i: number, ultima: string, intervalo: number, chaves?: string[]) => {
    const quantas = Math.floor((182 - diasEntre(ultima, hoje)) / intervalo) + 1;
    for (let k = 0; k < quantas; k++) visitar(i, aberto(addDias(ultima, -k * intervalo)), chaves);
  };

  // --- sequências e mensagens ---
  const sequencias: {
    id: string;
    automacao_id: string;
    cliente_id: string;
    referencia_id: string | null;
    estado: EstadoSeq;
    passo_feito: number;
    iniciada_em: string;
    ultimo_envio: string;
    encerrada_em: string | null;
    agendamento_id: string | null;
    rascunho: null;
  }[] = [];
  const conversas: {
    id: string;
    cliente_id: string;
    whatsapp: string;
    estado: "precisa_voce" | "fechada";
    motivo: string | null;
    ultima_do_cliente: string | null;
  }[] = [];
  const mensagens: {
    id: string;
    conversa_id: string;
    autor: "cliente" | "automacao";
    texto: string;
    em: string;
    sequencia_id: string | null;
    passo: number | null;
    editada: boolean;
    mimo: string | null;
  }[] = [];

  function conversa(c: Cliente) {
    let achada = conversas.find((x) => x.cliente_id === c.id);
    if (!achada) {
      achada = { id: id(), cliente_id: c.id, whatsapp: c.whatsapp, estado: "fechada", motivo: null, ultima_do_cliente: null };
      conversas.push(achada);
    }
    return achada;
  }

  function sequencia(
    tipo: TipoAutomacao,
    c: Cliente,
    estado: EstadoSeq,
    envios: { em: string; passo: number; campos?: Record<string, string>; editada?: boolean }[],
    o: { referencia?: string; agendamento?: string; encerrada?: string; resposta?: { em: string; texto: string } } = {},
  ) {
    const automacao = automacoes.find((a) => a.tipo === tipo)!;
    const sequenciaId = id();
    const conversaId = conversa(c).id;
    sequencias.push({
      id: sequenciaId,
      automacao_id: automacao.id,
      cliente_id: c.id,
      referencia_id: o.referencia ?? null,
      estado,
      passo_feito: envios[envios.length - 1].passo,
      iniciada_em: envios[0].em.slice(0, 10),
      ultimo_envio: envios[envios.length - 1].em.slice(0, 10),
      encerrada_em: o.encerrada ?? null,
      agendamento_id: o.agendamento ?? null,
      rascunho: null,
    });
    for (const envio of envios) {
      const passo: Passo | PassoLembrete = automacao.passos[envio.passo - 1];
      const mimo = "mimo" in passo ? passo.mimo : null;
      const texto = preencher(passo.modelo, {
        nome: c.nome.split(" ")[0],
        link: `${ORIGEM}/${def.barbearia.slug}`,
        validade: ddmm(addDias(envio.em.slice(0, 10), 15)),
        ...(mimo && { mimo }),
        ...envio.campos,
      });
      mensagens.push({
        id: id(),
        conversa_id: conversaId,
        autor: "automacao",
        texto: envio.editada ? `${texto} Tô te esperando!` : texto,
        em: paraBanco(envio.em),
        sequencia_id: sequenciaId,
        passo: envio.passo,
        editada: envio.editada ?? false,
        mimo,
      });
    }
    if (o.resposta) {
      Object.assign(conversa(c), {
        estado: estado === "respondeu" ? "precisa_voce" : "fechada",
        motivo: estado === "respondeu" ? "Respondeu à mensagem" : null,
        ultima_do_cliente: paraBanco(o.resposta.em),
      });
      mensagens.push({
        id: id(),
        conversa_id: conversaId,
        autor: "cliente",
        texto: o.resposta.texto,
        em: paraBanco(o.resposta.em),
        sequencia_id: null,
        passo: null,
        editada: false,
        mimo: null,
      });
    }
  }

  /** Campos do "chamar sumido" para um envio feito `dias` atrás. */
  const camposSumido = (i: number, ultimaVisita: string, envio: string) => {
    const quando = (n: number, hora: string) => {
      const dia = aberto(addDias(envio, n), 1);
      return `${DIAS_CURTOS[diaSemana(dia)]} ${hora}`;
    };
    return {
      barbeiro: barbeiros[preferido(i)].nome,
      dias_sem_vir: String(diasEntre(ultimaVisita, envio)),
      horario_1: quando(1, "10:00"),
      horario_2: quando(2, "15:30"),
    };
  };
  const as10 = (dia: string) => `${dia}T10:00`;

  // Cada faixa de posições da lista é um tipo de cliente.
  // 0–4: já sumidos, sem nenhuma mensagem ainda
  for (let i = 0; i <= 4; i++) {
    const intervalo = [14, 21, 30, 14, 21][i];
    const limite = Math.max(21, Math.ceil(1.5 * intervalo));
    historico(i, aberto(antes(limite + 4 + 3 * i)), intervalo);
  }

  // 5: vira sumido amanhã. O limite é a distância da última visita até amanhã (21 ou 23 dias).
  const distancia = exp[diaSemana(addDias(hoje, -20))] ? 21 : 23;
  const vespera = aberto(addDias(hoje, 1 - distancia));
  for (let k = 0; k < 7; k++) visitar(5, aberto(addDias(vespera, -k * (distancia === 21 ? 14 : 15))));

  // 6–8: três mensagens sem resposta, em pausa
  for (let i = 6; i <= 8; i++) {
    const ultima = aberto(antes(60 + i));
    historico(i, ultima, 100); // só 2 visitas: vale o padrão de 30 dias
    const primeiro = addDias(ultima, 30);
    sequencia(
      "sumido",
      clientes[i],
      "sem_resposta",
      [0, 3, 10].map((n, k) => ({ em: as10(addDias(primeiro, n)), passo: k + 1, campos: camposSumido(i, ultima, addDias(primeiro, n)) })),
      { encerrada: addDias(primeiro, 17) },
    );
  }

  // 9–10: responderam e esperam o barbeiro
  const respostas = ["Semana que vem eu passo aí", "Vocês abrem no sábado?"];
  for (let i = 9; i <= 10; i++) {
    const envio = antes(i - 8);
    const ultima = aberto(addDias(envio, -30));
    historico(i, ultima, 100);
    sequencia("sumido", clientes[i], "respondeu", [{ em: as10(envio), passo: 1, campos: camposSumido(i, ultima, envio) }], {
      resposta: { em: `${envio}T11:20`, texto: respostas[i - 9] },
    });
  }

  // 11: pediu para parar
  const ultimaDoParou = aberto(antes(50));
  historico(11, ultimaDoParou, 100);
  clientes[11].nao_chamar = ["sumido"];
  sequencia("sumido", clientes[11], "parou", [{ em: as10(antes(20)), passo: 1, campos: camposSumido(11, ultimaDoParou, antes(20)) }], {
    encerrada: antes(20),
    resposta: { em: `${antes(20)}T12:05`, texto: "parar" },
  });

  // 12–15: voltaram depois da mensagem 1, 2, 2 e 3
  [1, 2, 2, 3].forEach((passos, k) => {
    const i = 12 + k;
    const antiga = aberto(antes(60 + k));
    visitar(i, antiga);
    const envios = [0, 3, 10].slice(0, passos).map((n, p) => {
      const dia = addDias(antiga, 30 + n);
      return { em: as10(dia), passo: p + 1, campos: camposSumido(i, antiga, dia), editada: k === 1 && p === 1 };
    });
    const marcouEm = addDias(envios[passos - 1].em.slice(0, 10), 1);
    const ag = visitar(i, aberto(addDias(marcouEm, 2), 1), gosto(i), { criadoEm: `${marcouEm}T15:00` })!;
    sequencia("sumido", clientes[i], "voltou", envios, { encerrada: marcouEm, agendamento: ag.id });
  });

  // 16–17: voltaram pelo presente de aniversário
  for (let i = 16; i <= 17; i++) {
    const aniversario = antes(i + 4);
    clientes[i].nascimento = `${ANOS[i % ANOS.length]}${aniversario.slice(4)}`;
    visitar(i, aberto(antes(70)));
    const marcouEm = addDias(aniversario, 1);
    const ag = visitar(i, aberto(addDias(marcouEm, 2), 1), gosto(i), { criadoEm: `${marcouEm}T14:00` })!;
    sequencia("aniversario", clientes[i], "voltou", [{ em: as10(aniversario), passo: 1 }], { encerrada: marcouEm, agendamento: ag.id });
  }

  // 18: recebeu o presente e não respondeu
  visitar(18, aberto(antes(90)));
  clientes[18].nascimento = `1992${antes(40).slice(4)}`;
  sequencia("aniversario", clientes[18], "sem_resposta", [{ em: as10(antes(40)), passo: 1 }, { em: as10(antes(30)), passo: 2, campos: { barbeiro: barbeiros[preferido(18)].nome, validade: ddmm(antes(25)) } }], {
    encerrada: antes(23),
  });

  // 19–35: clientes em dia, com ritmo próprio. Na Navalha, 19–24 são assinantes.
  const assinaturas: {
    id: string;
    cliente_id: string;
    plano_id: string;
    inicio: string;
    vence_em: string;
    situacao: "ativa" | "cancelada";
  }[] = [];
  const assinar = (i: number, plano: number, inicio: string, venceEm = addMeses(inicio, 1)) => {
    const a = { id: id(), cliente_id: clientes[i].id, plano_id: planos[plano].id, inicio, vence_em: venceEm, situacao: "ativa" as const };
    assinaturas.push(a);
    return a;
  };
  const temPlano = planos.length > 0;
  for (let i = 19; i <= 35; i++) {
    const intervalo = [14, 21, 30, 21][i % 4];
    if (temPlano && i === 19) {
      // usou os 4 cortes do ciclo: um por semana, e semanal também antes de assinar
      assinar(i, 0, antes(27));
      for (let k = 0; k < 16; k++) visitar(i, aberto(antes(2 + 7 * k)), ["corte"]);
      continue;
    }
    historico(i, aberto(antes(1 + inteiro(intervalo - 3))), intervalo, temPlano && i <= 24 ? ["corte"] : undefined);
  }
  if (temPlano) {
    assinar(20, 0, antes(36)); // venceu há poucos dias
    // pagou com atraso os dois últimos vencimentos, cada vez depois do aviso
    const venceu = antes(20);
    const inicio = addMeses(venceu, -2);
    const paga = assinar(21, 1, inicio, addMeses(venceu, 1));
    const plano = def.planos[1];
    const comoPagar = String(automacoes.find((a) => a.tipo === "plano_vencido")!.config.comoPagar);
    for (const vencimento of [addMeses(venceu, -1), venceu]) {
      const campos = { plano: plano.nome, valor: brl(plano.preco), vencimento: ddmm(vencimento), como_pagar: comoPagar };
      sequencia("plano_vencido", clientes[21], "pago", [{ em: as10(vencimento), passo: 1, campos }], {
        referencia: paga.id,
        encerrada: addDias(vencimento, 1),
      });
    }
    assinar(22, 1, antes(12));
    assinar(23, 0, antes(16));
    assinar(24, 1, antes(8));
  }

  // 36–39: novos, com uma visita só
  for (let i = 36; i < 40; i++) visitar(i, aberto(antes(3 + inteiro(12))));

  // aniversariantes de hoje e dos próximos dias
  [0, 2, 5].forEach((n, k) => (clientes[25 + k].nascimento = `${ANOS[k]}${addDias(hoje, n).slice(4)}`));

  // duas faltas recentes
  visitar(28, aberto(antes(2)), gosto(28), { status: "faltou" });
  visitar(30, aberto(antes(9)), gosto(30), { status: "faltou" });

  // --- em cada um dos últimos 6 meses, um sumido e um aniversário que voltaram ---
  // Posições 40–51, fora do rodízio dos dias passados: antes da mensagem, o cliente está mesmo parado.
  for (let n = 0; n <= 5; n++) {
    // no dia 1 o mês atual ainda não tem passado
    if (n === 0 && hoje.endsWith("-01")) continue;
    const mes = addMeses(hoje, -n).slice(0, 7);
    const passado = (dia: string) => (dia < hoje ? dia : antes(1));
    const noMes = (dia: number) => passado(`${mes}-${String(dia).padStart(2, "0")}`);

    (["sumido", "aniversario"] as const).forEach((tipo, k) => {
      const i = 40 + 2 * n + k;
      // o mês atual pode ter poucos dias: uma mensagem só
      const dias = tipo === "aniversario" ? [noMes(18)] : [5, 8, 15].slice(0, n === 0 ? 1 : 1 + (n % 3)).map(noMes);
      const parou = aberto(addDias(dias[0], -40));
      visitar(i, parou);
      const marcouEm = passado(addDias(dias[dias.length - 1], 1));
      const volta = visitar(i, aberto(addDias(marcouEm, 2), 1), gosto(i), { criadoEm: `${marcouEm}T15:00` })!;
      for (let dia = addDias(volta.dia, 28); dia < hoje; dia = addDias(dia, 28)) visitar(i, aberto(dia));
      if (tipo === "aniversario") clientes[i].nascimento = `${ANOS[i % ANOS.length]}${dias[0].slice(4)}`;
      const envios = dias.map((dia, p) => ({
        em: as10(dia),
        passo: p + 1,
        ...(tipo === "sumido" && { campos: camposSumido(i, parou, dia) }),
      }));
      sequencia(tipo, clientes[i], "voltou", envios, { encerrada: marcouEm, agendamento: volta.id });
    });
  }

  // --- o grosso do movimento: os clientes da posição 52 em diante ---
  const volume = clientes.map((_, i) => i).filter((i) => i >= 52);
  // meses antigos, ralos: uma visita por mês, para o ritmo de cada um não sair de um mês e meio só
  for (const i of volume) {
    const ultima = 46 + inteiro(30);
    for (let n = ultima; n <= 182; n += 30) visitar(i, aberto(antes(n)));
  }

  /** Completa cada barbeiro até `alvo` do dia (menos o almoço), chamando os clientes da fila em rodízio. */
  let vez = 0;
  function lotar(dia: string, alvo: number, fila: number[]) {
    const expediente = exp[diaSemana(dia)];
    if (!expediente) return;
    const capacidade = expediente[1] - expediente[0] - (ALMOCO[1] - ALMOCO[0]);
    for (let b = 0; b < barbeiros.length; b++) {
      const marcados = ocupados.get(`${b}|${dia}`) ?? [ALMOCO];
      let ocupado = marcados.reduce((s, [de, ate]) => s + ate - de, 0) - (ALMOCO[1] - ALMOCO[0]);
      for (let t = 0; t < 40 && ocupado < capacidade * alvo; t++) {
        const i = fila[vez % fila.length];
        const ag = marcar(clientes[i], b, dia, gosto(i));
        if (!ag) continue;
        vez++;
        ocupado += minutos(ag.fim.slice(11, 16)) - minutos(ag.hora);
      }
    }
  }

  // Os 45 dias anteriores ficam com 47% a 58%, para os números do mês parecerem com a semana que vem.
  for (let n = 45; n >= 1; n--) lotar(addDias(hoje, -n), 0.47, volume);
  // Hoje e os próximos 7 dias: 55% a 66%. Do 8º ao 14º, mais ralo (20%), para a agenda não esvaziar quando a demo
  // avança. Assim a fila ainda é grande o bastante para ninguém passar de 2 horários.
  const comFuturo = [...volume, ...clientes.map((_, i) => i).filter((i) => i >= 12 && i < 52 && i !== 18)];
  vez = 0;
  for (let n = 0; n <= 14; n++) lotar(addDias(hoje, n), n <= 7 ? 0.55 : 0.2, comFuturo);

  // --- preço, na ordem dos atendimentos, com a mesma regra do agendamento ---
  agendamentos.sort((a, b) => a.inicio.localeCompare(b.inicio));
  const usos = new Map<string, number>();
  const planosRegra: Plano[] = planos.map((p) => ({ ...p, cortesMes: p.cortes_mes, servicoIds: p.servico_ids }));
  for (const a of agendamentos) {
    const dia = a.inicio.slice(0, 10);
    const assinatura = assinaturas.find((x) => x.cliente_id === a.cliente_id && x.inicio <= dia);
    const ciclo = assinatura && `${assinatura.id}|${cicloInicio(assinatura.inicio, dia)}`;
    const preco = aplicarPlano({
      selecionados: a.servico_ids,
      servicos: catalogo,
      plano: planosRegra.find((p) => p.id === assinatura?.plano_id) ?? null,
      assinatura: assinatura
        ? { ...assinatura, clienteId: assinatura.cliente_id, planoId: assinatura.plano_id, venceEm: assinatura.vence_em }
        : null,
      usadosNoCiclo: (ciclo && usos.get(ciclo)) || 0,
      // no passado valia a situação daquele dia; de hoje em diante, a de hoje
      hoje: dia < hoje ? dia : hoje,
    });
    a.total = preco.total;
    a.usou_plano = preco.usaPlano;
    if (ciclo && preco.usaPlano) usos.set(ciclo, (usos.get(ciclo) ?? 0) + 1);
  }

  // --- lembretes já enviados nos atendimentos das duas últimas semanas ---
  agendamentos
    .filter((a) => a.inicio.slice(0, 10) < hoje && a.inicio.slice(0, 10) >= antes(14))
    .map((a) => ({ a, c: clientes.find((c) => c.id === a.cliente_id)! }))
    // só quem já tinha marcado quando o primeiro lembrete saiu
    .filter(({ a, c }) => c.lembretes && a.criado_em.slice(0, 10) < addDias(a.inicio.slice(0, 10), -1))
    .slice(-12)
    .forEach(({ a, c }) => {
      const dia = a.inicio.slice(0, 10);
      const hora = a.inicio.slice(11, 16);
      const campos = {
        barbeiro: barbeiros.find((b) => b.id === a.barbeiro_id)!.nome,
        data: ddmm(dia),
        hora,
        servicos: a.servico_ids.map((s) => servicos.find((x) => x.id === s)!.nome).join(" e "),
      };
      sequencia(
        "lembrete",
        c,
        "encerrada",
        [
          { em: `${addDias(dia, -1)}T${hora}`, passo: 1, campos },
          { em: `${dia}T${hhmm(minutos(hora) - 120)}`, passo: 2, campos },
        ],
        { referencia: a.id, encerrada: dia },
      );
    });

  // cliente desde a primeira marcação
  for (const c of clientes) {
    const primeira = agendamentos.filter((a) => a.cliente_id === c.id).reduce((m, a) => (a.criado_em < m ? a.criado_em : m), paraBanco(as10(antes(1))));
    c.criado_em = primeira;
  }

  // almoço de todos: duas semanas para trás e o período de agendamento (60 dias) para a frente
  const bloqueios = [];
  for (let n = -14; n <= 60; n++) {
    const dia = addDias(hoje, n);
    if (!exp[diaSemana(dia)]) continue;
    bloqueios.push({
      id: id(),
      barbeiro_id: null,
      inicio: paraBanco(`${dia}T${hhmm(ALMOCO[0])}`),
      fim: paraBanco(`${dia}T${hhmm(ALMOCO[1])}`),
      motivo: "Almoço",
    });
  }

  // na ordem de inserção: as chaves estrangeiras só apontam para trás
  return { barbeiros, servicos, clientes, planos, assinaturas, agendamentos, bloqueios, automacoes, sequencias, conversas, mensagens };
}
