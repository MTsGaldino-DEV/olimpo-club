import { addDias } from "./horarios.ts";
import { diasEntre } from "./relogio.ts";

export type Ritmo = {
  intervalo: number | null;
  limiteDias: number;
  viraSumidoEm: string | null;
  faltam: number | null;
  usaPadrao: boolean;
};

/** `visitas`: dias de atendimentos já feitos, em qualquer ordem e com repetidos (ordena e deduplica aqui). */
export function ritmo(visitasBrutas: string[], cfg: { padraoDias: number; usarRitmo: boolean }, hoje: string): Ritmo {
  const visitas = [...new Set(visitasBrutas)].sort();
  const usaRitmo = cfg.usarRitmo && visitas.length >= 3;
  let intervalo: number | null = null;
  let limiteDias = cfg.padraoDias;
  if (usaRitmo) {
    intervalo = Math.round(diasEntre(visitas[0], visitas[visitas.length - 1]) / (visitas.length - 1));
    limiteDias = Math.max(21, Math.ceil(1.5 * intervalo));
  }
  if (visitas.length === 0) return { intervalo, limiteDias, viraSumidoEm: null, faltam: null, usaPadrao: true };
  const viraSumidoEm = addDias(visitas[visitas.length - 1], limiteDias);
  return { intervalo, limiteDias, viraSumidoEm, faltam: diasEntre(hoje, viraSumidoEm), usaPadrao: !usaRitmo };
}

/** Recalcula com `hoje`, sem confiar no `faltam` gravado. */
export function ehSumido(r: Ritmo, temHorarioFuturo: boolean, hoje: string): boolean {
  return r.viraSumidoEm !== null && !temHorarioFuturo && diasEntre(hoje, r.viraSumidoEm) <= 0;
}

export function textoRitmo(r: Ritmo): string {
  if (r.faltam === null) return "Sem visitas ainda";
  const inicio = r.usaPadrao ? `Ritmo: padrão de ${r.limiteDias} dias` : `Ritmo: a cada ${r.intervalo} dias`;
  const dias = (n: number) => `${n} ${n === 1 ? "dia" : "dias"}`;
  const fim = r.faltam > 0 ? `faltam ${dias(r.faltam)}` : r.faltam === 0 ? "vira sumido hoje" : `sumido há ${dias(-r.faltam)}`;
  return `${inicio} · vira sumido no dia ${r.limiteDias} · ${fim}`;
}

/** A coluna "Ritmo" da lista: "a cada 21 dias · faltam 6". */
export function ritmoCurto(r: Ritmo): string {
  if (r.faltam === null) return "sem visitas";
  const inicio = r.usaPadrao ? `padrão de ${r.limiteDias} dias` : `a cada ${r.intervalo} dias`;
  const fim = r.faltam > 0 ? `faltam ${r.faltam}` : r.faltam === 0 ? "vira sumido hoje" : `sumido há ${-r.faltam}`;
  return `${inicio} · ${fim}`;
}
