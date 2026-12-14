// Resultado das automações e números do mês. Funções puras sobre texto local ("YYYY-MM-DDTHH:mm"):
// comparar texto é comparar datas, e a aritmética de tempo usa dias + minutos, nunca `new Date()` local.
import { minutos } from "./horarios.ts";
import { diasEntre } from "./relogio.ts";

export type Envio = { sequenciaId: string; clienteId: string; passo: number; em: string; editada: boolean; comMimo: boolean };
export type Ag = { id: string; clienteId: string; criadoEm: string; inicio: string; total: number; status: "marcado" | "cancelado" | "faltou" };
export type Retorno = { sequenciaId: string; clienteId: string; agendamentoId: string; passo: number; dias: number; valor: number; em: string };
export type Taxa = { de: number; voltaram: number };

/** Minutos de `de` até `ate` (ambos "YYYY-MM-DDTHH:mm"). */
const decorrido = (de: string, ate: string) =>
  diasEntre(de.slice(0, 10), ate.slice(0, 10)) * 1440 + minutos(ate.slice(11)) - minutos(de.slice(11));

/** Agrupa os envios por sequência, na ordem em que a sequência aparece, cada grupo ordenado por `em`. */
function porSequencia(envios: Envio[]): Envio[][] {
  const grupos = new Map<string, Envio[]>();
  for (const x of envios) grupos.set(x.sequenciaId, [...(grupos.get(x.sequenciaId) ?? []), x]);
  return [...grupos.values()].map((g) => g.sort((a, b) => a.em.localeCompare(b.em)));
}

export function retornos(envios: Envio[], ags: Ag[], prazoDias: number): Retorno[] {
  const out: (Retorno & { envioEm: string })[] = [];
  for (const seq of porSequencia(envios)) {
    const candidatos = ags
      .filter((a) => a.clienteId === seq[0].clienteId && a.status !== "cancelado")
      .sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));
    for (const a of candidatos) {
      // Último envio feito até o momento do agendamento; se ele está dentro do prazo, qualquer envio anterior também estava.
      const envio = seq.findLast((x) => x.em <= a.criadoEm);
      if (!envio) continue;
      const min = decorrido(envio.em, a.criadoEm);
      if (min > prazoDias * 1440) continue;
      out.push({
        sequenciaId: envio.sequenciaId, clienteId: a.clienteId, agendamentoId: a.id,
        passo: envio.passo, dias: Math.floor(min / 1440), valor: a.total, em: a.criadoEm, envioEm: envio.em,
      });
      break;
    }
  }
  // Um agendamento é retorno uma vez só: fica com a sequência cujo envio foi o mais recente; empate, a primeira da entrada.
  return out
    .filter((r) => !out.some((o) => o.agendamentoId === r.agendamentoId && (o.envioEm > r.envioEm || (o.envioEm === r.envioEm && out.indexOf(o) < out.indexOf(r)))))
    .map(({ envioEm, ...r }) => r);
}

export function funil(envios: Envio[], respondidas: string[], rets: Retorno[], ags: Ag[], agora: string) {
  const sequencias = new Set(envios.map((x) => x.sequenciaId));
  const comRetorno = new Set(rets.map((r) => r.sequenciaId));
  const compareceram = rets.filter((r) => {
    const a = ags.find((g) => g.id === r.agendamentoId);
    return a !== undefined && a.inicio < agora && a.status === "marcado";
  }).length;
  return {
    enviadas: sequencias.size,
    responderam: new Set([...respondidas, ...comRetorno]).size,
    agendaram: comRetorno.size,
    compareceram,
  };
}

export function porPasso(envios: Envio[], rets: Retorno[]): { passo: number; de: number; voltaram: number }[] {
  const sequenciasDoPasso = new Map<number, Set<string>>();
  for (const x of envios) sequenciasDoPasso.set(x.passo, (sequenciasDoPasso.get(x.passo) ?? new Set()).add(x.sequenciaId));
  return [...sequenciasDoPasso.entries()]
    .sort(([a], [b]) => a - b)
    .map(([passo, seqs]) => ({ passo, de: seqs.size, voltaram: rets.filter((r) => r.passo === passo).length }));
}

/** Classifica a sequência inteira: editada se algum envio foi editado; com mimo se algum levou mimo. */
export function comparar(envios: Envio[], rets: Retorno[]): { editadas: Taxa; padrao: Taxa; comMimo: Taxa; semMimo: Taxa } {
  const voltou = new Set(rets.map((r) => r.sequenciaId));
  const seqs = porSequencia(envios).map((g) => ({
    id: g[0].sequenciaId, editada: g.some((x) => x.editada), mimo: g.some((x) => x.comMimo),
  }));
  const taxa = (filtro: (s: (typeof seqs)[number]) => boolean): Taxa => {
    const grupo = seqs.filter(filtro);
    return { de: grupo.length, voltaram: grupo.filter((s) => voltou.has(s.id)).length };
  };
  return { editadas: taxa((s) => s.editada), padrao: taxa((s) => !s.editada), comMimo: taxa((s) => s.mimo), semMimo: taxa((s) => !s.mimo) };
}

/** Faturamento de retorno por mês ("YYYY-MM"), na ordem de `meses`. */
export const porMes = (rets: Retorno[], meses: string[]): number[] =>
  meses.map((m) => rets.filter((r) => r.em.startsWith(m)).reduce((soma, r) => soma + r.valor, 0));

export function resumo(envios: Envio[], rets: Retorno[]) {
  return {
    mensagens: envios.length,
    clientesAgendaram: new Set(rets.map((r) => r.clienteId)).size,
    faturamento: rets.reduce((soma, r) => soma + r.valor, 0),
    tempoMedioDias: rets.length ? rets.reduce((soma, r) => soma + r.dias, 0) / rets.length : null,
  };
}

export function numerosDoMes(ags: Pick<Ag, "inicio" | "total" | "status">[], mes: string, agora: string) {
  const doMes = ags.filter((a) => a.inicio.startsWith(mes));
  const feitos = doMes.filter((a) => a.inicio < agora && a.status === "marcado");
  const faturamento = feitos.reduce((soma, a) => soma + a.total, 0);
  return {
    faturamento,
    atendimentos: feitos.length,
    ticketMedio: feitos.length ? faturamento / feitos.length : 0,
    faltas: doMes.filter((a) => a.status === "faltou").length,
  };
}
