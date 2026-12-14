// Relógio da demo. Tudo em texto local de Brasília, fuso fixo -03:00, sem depender do fuso do servidor:
// só `getUTC*`, nunca `getHours()`.
import { addDias, hhmm } from "./horarios.ts";

export const FUSO = "-03:00";
const DESLOCAMENTO_MS = 3 * 3600_000;

/** Instante -> "YYYY-MM-DDTHH:mm" em Brasília. */
function local(d: Date): string {
  const b = new Date(d.getTime() - DESLOCAMENTO_MS);
  return `${b.toISOString().slice(0, 10)}T${hhmm(b.getUTCHours() * 60 + b.getUTCMinutes())}`;
}

/** "Agora" da demo: relógio real em Brasília + deslocamento de dias. */
export function agoraDemo(deslocamentoDias: number, real: Date = new Date()): string {
  const l = local(real);
  return `${addDias(l.slice(0, 10), deslocamentoDias)}${l.slice(10)}`;
}

/** O agora da demo como instante, com segundos: `em` de mensagem, para ordenar as do mesmo minuto. */
export const instanteDemo = (deslocamentoDias: number, real: Date = new Date()) =>
  new Date(real.getTime() + deslocamentoDias * 86_400_000).toISOString();

export const hojeDemo = (deslocamentoDias: number, real: Date = new Date()) =>
  agoraDemo(deslocamentoDias, real).slice(0, 10);

/** "YYYY-MM-DDTHH:mm" local -> timestamptz com fuso fixo. */
export const paraBanco = (texto: string) => `${texto}:00${FUSO}`;

/** timestamptz (qualquer fuso) -> "YYYY-MM-DDTHH:mm" local. */
export const doBanco = (iso: string) => local(new Date(iso));

export const diasEntre = (de: string, ate: string) =>
  Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);

/** Soma meses; o dia do mês fica preso ao último dia do mês de destino. */
export function addMeses(dia: string, n: number): string {
  const mesTotal = Number(dia.slice(0, 4)) * 12 + Number(dia.slice(5, 7)) - 1 + n;
  const ano = Math.floor(mesTotal / 12);
  const mes = (mesTotal % 12) + 1;
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const d = Math.min(Number(dia.slice(8, 10)), ultimo);
  return `${ano}-${String(mes).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
