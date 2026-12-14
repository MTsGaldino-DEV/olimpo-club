// Regras da tela de agenda: filtro da URL, período e posição na grade. Datas em texto local de Brasília.
import { addDias, diaSemana, diaValido, minutos } from "./horarios.ts";
import type { Expediente } from "./tipos.ts";

export const VISOES = { dia: "Dia", semana: "Semana", lista: "Lista" } as const;
export const ORIGENS = { cliente: "Site", encaixe: "Encaixe", agente: "Agente", painel: "Painel" } as const;
export const SITUACOES = { marcado: "Marcado", cancelado: "Cancelado", faltou: "Faltou" } as const;

export type Agendamento = {
  id: string;
  barbeiroId: string;
  inicio: string;
  fim: string;
  status: keyof typeof SITUACOES;
  origem: keyof typeof ORIGENS;
  usouPlano: boolean;
  cliente: string;
  whatsapp: string;
  servicos: string[];
  total: number;
};
/** `barbeiroId` nulo: todos */
export type Bloqueio = { id: string; barbeiroId: string | null; inicio: string; fim: string; motivo: string };

export type Filtro = {
  visao: keyof typeof VISOES;
  dia: string;
  barbeiros: string[];
  origem: keyof typeof ORIGENS | null;
  situacao: keyof typeof SITUACOES | null;
};

const chaveDe = <T extends object>(mapa: T, v: unknown): keyof T | null =>
  typeof v === "string" && Object.hasOwn(mapa, v) ? (v as keyof T) : null;

/** Dia que existe, entre 2000 e 2100: fora disso as contas de data estouram. */
export const diaDaAgenda = (v: unknown): v is string =>
  typeof v === "string" && diaValido(v) && v >= "2000-01-01" && v <= "2100-12-31";

/** O que vem da URL: inválido cai no padrão; barbeiro desconhecido é ignorado (nenhum conhecido: todos). */
export function lerFiltro(p: Record<string, string | string[] | undefined>, hoje: string, ids: string[]): Filtro {
  const pedidos = typeof p.b === "string" ? p.b.split(",") : [];
  const barbeiros = ids.filter((id) => pedidos.includes(id));
  return {
    visao: chaveDe(VISOES, p.visao) ?? "semana",
    dia: diaDaAgenda(p.dia) ? p.dia : hoje,
    barbeiros: barbeiros.length ? barbeiros : ids,
    origem: chaveDe(ORIGENS, p.origem),
    situacao: chaveDe(SITUACOES, p.situacao),
  };
}

/** Sem `dia` quando é hoje: assim a tela acompanha o relógio da demo. */
export function urlAgenda(f: Filtro, hoje: string, ids: string[]): string {
  let url = `/painel?visao=${f.visao}`;
  if (f.dia !== hoje) url += `&dia=${f.dia}`;
  if (f.barbeiros.length && f.barbeiros.length < ids.length) url += `&b=${f.barbeiros.join(",")}`;
  if (f.origem) url += `&origem=${f.origem}`;
  if (f.situacao) url += `&situacao=${f.situacao}`;
  return url;
}

const dias = (de: string, n: number) => Array.from({ length: n }, (_, i) => addDias(de, i));

export const semanaDe = (dia: string) => dias(addDias(dia, -diaSemana(dia)), 7);

/** Semanas inteiras (dom a sáb) que cobrem o mês de `dia`. */
export function diasDoMes(dia: string): string[] {
  const primeiro = `${dia.slice(0, 7)}-01`;
  const antes = diaSemana(primeiro);
  const [ano, mes] = [Number(dia.slice(0, 4)), Number(dia.slice(5, 7))];
  const noMes = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return dias(addDias(primeiro, -antes), Math.ceil((antes + noMes) / 7) * 7);
}

type Intervalo = { inicio: string; fim: string };

/** Minuto de `texto` contado a partir das 0h de `dia`, preso em [0, 1440]. */
const noDia = (texto: string, dia: string) =>
  texto.startsWith(dia) ? minutos(texto.slice(11)) : texto < dia ? 0 : 1440;

/** Começa e termina no mesmo dia (ou à meia-noite seguinte), sem ser o dia inteiro. */
const deUmDia = ({ inicio, fim }: Intervalo) => {
  const dia = inicio.slice(0, 10);
  return fim.startsWith(dia) || (fim === `${addDias(dia, 1)}T00:00` && !inicio.endsWith("T00:00"));
};

/**
 * Horas cheias, em minutos: do menor abrir ao maior fechar, esticadas pelos atendimentos e bloqueios fora
 * do expediente. Bloqueio de vários dias ou do dia inteiro não estica (viraria 00 a 24): só é recortado.
 */
export function faixaHoras(exp: Expediente, atendimentos: Intervalo[], bloqueios: Intervalo[] = []): [de: number, ate: number] {
  const itens = [...atendimentos, ...bloqueios.filter(deUmDia)];
  const abertos = Object.values(exp).filter((e) => e !== null);
  const inicios = [...abertos.map((e) => e[0]), ...itens.map((a) => minutos(a.inicio.slice(11)))];
  const fins = [...abertos.map((e) => e[1]), ...itens.map((a) => noDia(a.fim, a.inicio.slice(0, 10)))];
  if (!inicios.length) return [540, 1080];
  return [Math.floor(Math.min(...inicios) / 60) * 60, Math.ceil(Math.max(...fins) / 60) * 60];
}

/** Topo e altura em minutos dentro da coluna de `dia`; null se não aparece. */
export function posicao(item: Intervalo, dia: string, [de, ate]: [number, number]) {
  const a = Math.max(de, noDia(item.inicio, dia));
  const b = Math.min(ate, noDia(item.fim, dia));
  return b > a ? { topo: a - de, altura: b - a } : null;
}

export const MESES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];
const SEMANA = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];

export const nomeMes = (dia: string) => MESES[Number(dia.slice(5, 7)) - 1];
const numero = (dia: string) => Number(dia.slice(8, 10));

/** [título, ano] */
export function tituloSemana(de: string, ate: string): [string, string] {
  const mesDe = de.slice(0, 7) === ate.slice(0, 7) ? "" : ` de ${nomeMes(de)}`;
  const anos = de.slice(0, 4) === ate.slice(0, 4) ? de.slice(0, 4) : `${de.slice(0, 4)} – ${ate.slice(0, 4)}`;
  return [`${numero(de)}${mesDe} – ${numero(ate)} de ${nomeMes(ate)}`, anos];
}

export const tituloDia = (dia: string): [string, string] => [
  `${SEMANA[diaSemana(dia)]}, ${numero(dia)} de ${nomeMes(dia)}`,
  dia.slice(0, 4),
];
