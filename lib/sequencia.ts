import { addDias, hhmm, minutos } from "./horarios.ts";
import { diasEntre } from "./relogio.ts";
import type { Passo, PassoLembrete } from "./tipos.ts";

export type EstadoSeq = "na_sequencia" | "respondeu" | "voltou" | "sem_resposta" | "parou" | "pago" | "encerrada";
export type Seq = { estado: EstadoSeq; passoFeito: number; iniciadaEm: string; ultimoEnvio: string | null };

/** Passos numerados a partir de 1. O prazo conta do envio anterior (o primeiro, de `iniciadaEm`); com atraso, só o próximo sai. */
export function devido(
  s: Seq,
  passos: Passo[],
  hoje: string,
  esperaFinalDias: number,
): { acao: "enviar"; passo: number } | { acao: "encerrar" } | null {
  if (s.estado !== "na_sequencia") return null;
  const desde = diasEntre(s.ultimoEnvio ?? s.iniciadaEm, hoje);
  if (s.passoFeito >= passos.length) return desde >= esperaFinalDias ? { acao: "encerrar" } : null;
  return desde >= passos[s.passoFeito].aposDias ? { acao: "enviar", passo: s.passoFeito + 1 } : null;
}

export function aoEvento(
  e: EstadoSeq,
  ev: "agendou" | "respondeu" | "pediu_parar" | "pago" | "cancelou_plano",
): EstadoSeq {
  // quem só respondeu ainda volta, paga, cancela ou pede para parar
  if (e !== "na_sequencia" && !(e === "respondeu" && ev !== "respondeu")) return e;
  const destino = { agendou: "voltou", respondeu: "respondeu", pediu_parar: "parou", pago: "pago", cancelou_plano: "encerrada" } as const;
  return destino[ev];
}

/** A pausa só vale depois de `sem_resposta` e `respondeu`; sem data de encerramento, a conversa segue aberta. */
export function podeIniciar(
  ultima: { estado: EstadoSeq; encerradaEm: string | null } | null,
  hoje: string,
  pausaDias: number,
  pediuParar: boolean,
): boolean {
  if (pediuParar) return false;
  if (!ultima) return true;
  if (ultima.estado === "na_sequencia") return false;
  if (ultima.estado === "sem_resposta" || ultima.estado === "respondeu")
    return ultima.encerradaEm !== null && diasEntre(ultima.encerradaEm, hoje) >= pausaDias;
  return true;
}

/** "início menos N horas" por aritmética de dias e minutos, sem Date. */
function menosHoras(inicio: string, horas: number): string {
  const dia = inicio.slice(0, 10);
  const total = minutos(inicio.slice(11, 16)) - horas * 60;
  const deslocaDia = Math.floor(total / 1440);
  return `${addDias(dia, deslocaDia)}T${hhmm(total - deslocaDia * 1440)}`;
}

/** Último passo cuja hora já chegou e ainda não foi feito; nada depois do início do atendimento. */
export function lembreteDevido(passoFeito: number, inicio: string, agora: string, passos: PassoLembrete[]): number | null {
  if (agora >= inicio) return null;
  for (let i = passos.length; i > passoFeito; i--) {
    if (menosHoras(inicio, passos[i - 1].antesHoras) <= agora) return i;
  }
  return null;
}

/**
 * A próxima mensagem de uma sequência aberta e quando ela sai ("YYYY-MM-DDTHH:mm"); `devido`: já está na hora.
 * Com `inicio` (o atendimento) é lembrete, com os passos do mais distante ao mais próximo. Null: nada a enviar.
 */
export function proximoEnvio(
  s: Omit<Seq, "estado">,
  passos: (Passo | PassoLembrete)[],
  horario: string,
  agora: string,
  inicio?: string,
): { passo: number; quando: string; devido: boolean } | null {
  if (inicio) {
    if (agora >= inicio) return null;
    const atual = lembreteDevido(s.passoFeito, inicio, agora, passos as PassoLembrete[]);
    if (atual) return { passo: atual, quando: agora, devido: true };
    const passo = passos[s.passoFeito] as PassoLembrete | undefined;
    return passo ? { passo: s.passoFeito + 1, quando: menosHoras(inicio, passo.antesHoras), devido: false } : null;
  }
  const passo = passos[s.passoFeito] as Passo | undefined;
  if (!passo) return null;
  const hoje = agora.slice(0, 10);
  const dia = addDias(s.ultimoEnvio ?? s.iniciadaEm, passo.aposDias);
  return { passo: s.passoFeito + 1, quando: `${dia > hoje ? dia : hoje}T${horario}`, devido: dia <= hoje };
}
