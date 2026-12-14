// Textos curtos das telas de agendamento.
import { addDias, DIAS_CURTOS, diaSemana, limparWhatsapp } from "./horarios.ts";
import type { TipoAutomacao } from "./tipos.ts";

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

/** "(33) 9 9812-4471" (celular) ou "(33) 3271-4455" (fixo), enquanto se digita. Aceita colar com +55. */
export function mascaraWhatsapp(texto: string): string {
  let n = texto.replace(/\D/g, "");
  if (n.length > 11 && n.startsWith("55")) n = n.slice(2);
  n = n.slice(0, 11);
  if (n.length <= 2) return n && `(${n}`;
  const celular = n[2] === "9";
  const resto = n.slice(celular ? 3 : 2);
  const local = resto.length > 4 ? `${resto.slice(0, 4)}-${resto.slice(4)}` : resto;
  return [`(${n.slice(0, 2)})`, celular ? "9" : "", local].filter(Boolean).join(" ");
}

/** Só os dígitos quando o número está completo: 11 no celular (9 depois do DDD), 10 no fixo. */
export function whatsappCompleto(texto: string): string | null {
  const n = limparWhatsapp(texto);
  return n && !(n.length === 10 && n[2] === "9") ? n : null;
}

/** Na ordem das abas de Clientes. */
export const AUTOMACOES_NOMES: Record<TipoAutomacao, string> = {
  lembrete: "Lembrete",
  sumido: "Chamar sumido",
  aniversario: "Aniversário",
  plano_vencido: "Plano vencido",
};

export const MAX_PASSOS = 10;
