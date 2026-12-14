// Regra de horários livres. Datas são texto local ("YYYY-MM-DD" e "YYYY-MM-DDTHH:mm"):
// comparar texto é comparar datas, e nada depende do fuso do servidor.
import type { Expediente, Ocupado } from "./tipos.ts";

export const PASSO = 30;

const dois = (n: number) => String(n).padStart(2, "0");
// Meio-dia UTC + getUTC*: o resultado não muda com o fuso do servidor.
const paraData = (dia: string) => new Date(`${dia}T12:00:00Z`);
const paraDia = (d: Date) => `${d.getUTCFullYear()}-${dois(d.getUTCMonth() + 1)}-${dois(d.getUTCDate())}`;

export const hhmm = (min: number) => `${dois(Math.floor(min / 60))}:${dois(min % 60)}`;
export const minutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));

export function addDias(dia: string, n: number): string {
  const d = paraData(dia);
  d.setUTCDate(d.getUTCDate() + n);
  return paraDia(d);
}

/** "YYYY-MM-DD" que existe: `addDias(dia, 0)` devolve outro texto para 31/02 ou mês 13. */
export const diaValido = (dia: string) => /^\d{4}-\d{2}-\d{2}$/.test(dia) && addDias(dia, 0) === dia;

export const diaSemana = (dia: string) => paraData(dia).getUTCDay();
export const DIAS_CURTOS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

export const horaCurta = (min: number) => `${dois(Math.floor(min / 60))}h${min % 60 ? dois(min % 60) : ""}`;

/** "Aberto hoje até 19h" ou "Fechado hoje · abre ter às 09h". Olha só o dia, não a hora. */
export function situacaoDoDia(exp: Expediente, dia: string): string {
  const hoje = exp[diaSemana(dia)];
  if (hoje) return `Aberto hoje até ${horaCurta(hoje[1])}`;
  for (let i = 1; i <= 6; i++) {
    const semana = diaSemana(addDias(dia, i));
    const proximo = exp[semana];
    if (proximo) return `Fechado hoje · abre ${DIAS_CURTOS[semana]} às ${horaCurta(proximo[0])}`;
  }
  return "Fechado hoje";
}

const formato = { style: "currency", currency: "BRL" } as const;
const semCentavos = new Intl.NumberFormat("pt-BR", { ...formato, maximumFractionDigits: 0 });
const comCentavos = new Intl.NumberFormat("pt-BR", formato);
/** Centavos só quando há: "R$ 40", "R$ 39,90". */
export const brl = (v: number) => (Math.round(v * 100) % 100 ? comCentavos : semCentavos).format(v);

/** Intervalos [início, fim) em minutos que o barbeiro já tem ocupados no dia. */
const ocupadosDoDia = (ocup: Ocupado[], barbeiroId: string, dia: string) =>
  ocup
    .filter((a) => a.barbeiroId === barbeiroId && a.inicio.startsWith(dia))
    .map((a) => [minutos(a.inicio.slice(11)), minutos(a.inicio.slice(11)) + a.min]);

export function horariosLivres(
  exp: Expediente,
  ocup: Ocupado[],
  barbeiroId: string,
  dia: string,
  min: number,
  agora: string,
): string[] {
  const expediente = exp[diaSemana(dia)];
  if (!expediente) return [];
  const ocupados = ocupadosDoDia(ocup, barbeiroId, dia);
  const livres: string[] = [];
  for (let i = expediente[0]; i + min <= expediente[1]; i += PASSO) {
    if (`${dia}T${hhmm(i)}` <= agora) continue;
    if (ocupados.some(([j, fim]) => i < fim && j < i + min)) continue;
    livres.push(hhmm(i));
  }
  return livres;
}

/** Minutos livres de `hora` até o próximo ocupado ou o fechamento (0 se a hora já está ocupada). */
export function folgaApos(exp: Expediente, ocup: Ocupado[], barbeiroId: string, dia: string, hora: string): number {
  const expediente = exp[diaSemana(dia)];
  if (!expediente) return 0;
  const de = minutos(hora);
  const ocupados = ocupadosDoDia(ocup, barbeiroId, dia);
  if (ocupados.some(([j, fim]) => j <= de && de < fim)) return 0;
  const proximo = Math.min(expediente[1], ...ocupados.map(([j]) => j).filter((j) => j > de));
  return Math.max(0, proximo - de);
}

export function proximoLivre(
  exp: Expediente,
  ocup: Ocupado[],
  barbeiroId: string,
  agora: string,
  ateDias = 30,
): { dia: string; hora: string } | null {
  for (let i = 0; i <= ateDias; i++) {
    const dia = addDias(agora.slice(0, 10), i);
    const [hora] = horariosLivres(exp, ocup, barbeiroId, dia, PASSO, agora);
    if (hora) return { dia, hora };
  }
  return null;
}

/** Horários livres de qualquer barbeiro, na ordem dos horários; barbeiros na ordem recebida. */
export function livresQualquerUm(
  exp: Expediente,
  ocup: Ocupado[],
  barbeiroIds: string[],
  dia: string,
  min: number,
  agora: string,
): { hora: string; barbeiroIds: string[] }[] {
  const porHora = new Map<string, string[]>();
  for (const id of barbeiroIds)
    for (const hora of horariosLivres(exp, ocup, id, dia, min, agora)) porHora.set(hora, [...(porHora.get(hora) ?? []), id]);
  return [...porHora]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([hora, ids]) => ({ hora, barbeiroIds: ids }));
}

/** Horários livres de 30 min somados entre os barbeiros, sobre o total do expediente. Dia fechado ou passado: 0. */
export function fracaoLivre(exp: Expediente, ocup: Ocupado[], barbeiroIds: string[], dia: string, agora: string): number {
  const expediente = exp[diaSemana(dia)];
  if (!expediente) return 0;
  const total = (barbeiroIds.length * (expediente[1] - expediente[0])) / PASSO;
  if (total <= 0) return 0;
  const livres = barbeiroIds.reduce((s, id) => s + horariosLivres(exp, ocup, id, dia, PASSO, agora).length, 0);
  return livres / total;
}

export function limparWhatsapp(s: string): string | null {
  let n = s.replace(/\D/g, "");
  if ((n.length === 12 || n.length === 13) && n.startsWith("55")) n = n.slice(2);
  return n.length === 10 || n.length === 11 ? n : null;
}
