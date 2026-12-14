// Arquivo de agenda (.ics). Só aritmética sobre o texto local de Brasília: nada lê o relógio nem o fuso do servidor.
import { addDias, hhmm, minutos } from "./horarios.ts";

/** Soma minutos a "YYYY-MM-DDTHH:mm" e devolve no mesmo formato. */
function somar(local: string, min: number): string {
  const total = minutos(local.slice(11)) + min;
  return `${addDias(local.slice(0, 10), Math.floor(total / 1440))}T${hhmm(total % 1440)}`;
}

const compacto = (local: string) => `${local.slice(0, 10).replaceAll("-", "")}T${local.slice(11, 13)}${local.slice(14, 16)}00`;
const escapar = (t: string) => t.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");

// Fuso fixo de Brasília (sem horário de verão desde 2019): um único bloco STANDARD.
const VTIMEZONE = [
  "BEGIN:VTIMEZONE",
  "TZID:America/Sao_Paulo",
  "BEGIN:STANDARD",
  "DTSTART:19700101T000000",
  "TZOFFSETFROM:-0300",
  "TZOFFSETTO:-0300",
  "TZNAME:-03",
  "END:STANDARD",
  "END:VTIMEZONE",
];

export function ics(e: { titulo: string; inicio: string; min: number; local: string; id?: string }): string {
  const tz = "TZID=America/Sao_Paulo";
  const ini = compacto(e.inicio);
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Olimpo Club//Demo//PT",
    ...VTIMEZONE,
    "BEGIN:VEVENT",
    `UID:${e.id ?? `${ini}-${e.min}`}@olimpo-club`,
    `DTSTAMP:${compacto(somar(e.inicio, 180))}Z`, // início em UTC (Brasília + 3h), sem ler o relógio
    `DTSTART;${tz}:${ini}`,
    `DTEND;${tz}:${compacto(somar(e.inicio, e.min))}`,
    `SUMMARY:${escapar(e.titulo)}`,
    `LOCATION:${escapar(e.local)}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
