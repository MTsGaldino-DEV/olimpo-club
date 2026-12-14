// Textos curtos das telas de agendamento.
import { addDias, DIAS_CURTOS, diaSemana } from "./horarios.ts";

/** "ter 15/12" */
export const diaCurto = (dia: string) => `${DIAS_CURTOS[diaSemana(dia)]} ${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

/** "hoje 15:30", "amanhã 09:00" ou "qui 17/12 10:00" */
export function quando(dia: string, hora: string, hoje: string): string {
  if (dia === hoje) return `hoje ${hora}`;
  return `${dia === addDias(hoje, 1) ? "amanhã" : diaCurto(dia)} ${hora}`;
}

/** "45 min", "1h", "1h15" */
export function duracao(min: number): string {
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, "0") : ""}`;
}

export const iniciais = (nome: string) =>
  nome
    .split(" ")
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join("");
