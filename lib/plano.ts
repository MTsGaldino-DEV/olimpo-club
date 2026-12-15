import { addMeses } from "./relogio.ts";
import type { Assinatura, Plano, Servico } from "./tipos.ts";

/** Início do ciclo mensal em curso: o maior `addMeses(inicio, k)` (k >= 0) que não passa de `hoje`. */
export function cicloInicio(assinaturaInicio: string, hoje: string): string {
  const meses = (d: string) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7));
  let k = Math.max(0, meses(hoje) - meses(assinaturaInicio));
  while (k > 0 && addMeses(assinaturaInicio, k) > hoje) k--;
  return addMeses(assinaturaInicio, k);
}

/** Quantos dos `dias` (atendimentos que usaram o plano) caem no ciclo que começa em `ciclo`. */
export const usosNoCiclo = (assinaturaInicio: string, dias: string[], ciclo: string) =>
  dias.filter((d) => d >= ciclo && cicloInicio(assinaturaInicio, d) === ciclo).length;

/** Área pública de barbearia real, para quem não é o aparelho do cadastro. Igual para todos: não revela plano. */
export const CONFERIR_PLANO = "Se você tem plano, o desconto é conferido na barbearia.";

type Item = { servicoId: string; preco: number; incluso: boolean };

export function aplicarPlano(e: {
  selecionados: string[];
  servicos: Servico[];
  plano: Plano | null;
  assinatura: Assinatura | null;
  usadosNoCiclo: number;
  hoje: string;
}): { itens: Item[]; total: number; usaPlano: boolean; aviso: string | null; uso: string | null } {
  const achar = (id: string) => e.servicos.find((s) => s.id === id);
  const normal = (aviso: string | null) => {
    const itens = e.selecionados.map((id) => ({ servicoId: id, preco: achar(id)?.preco ?? 0, incluso: false }));
    return { itens, total: itens.reduce((t, i) => t + i.preco, 0), usaPlano: false, aviso, uso: null };
  };

  const { plano, assinatura } = e;
  if (!plano || !assinatura || assinatura.situacao === "cancelada") return normal(null);
  if (e.hoje > assinatura.venceEm) return normal("Plano vencido, fale com a barbearia");
  if (plano.tipo === "cortes" && plano.cortesMes !== null && e.usadosNoCiclo >= plano.cortesMes)
    return normal(`Seu plano já usou ${e.usadosNoCiclo} de ${plano.cortesMes}`);

  const itens: Item[] = [];
  for (const id of e.selecionados) {
    const s = achar(id);
    const partes = s?.itens?.some((i) => plano.servicoIds.includes(i)) ? s.itens : [id];
    for (const p of partes) {
      const incluso = plano.servicoIds.includes(p);
      itens.push({ servicoId: p, preco: incluso ? 0 : (achar(p)?.preco ?? 0), incluso });
    }
  }
  const usaPlano = itens.some((i) => i.incluso);
  const uso = !usaPlano ? null : plano.tipo === "livre" ? "incluso" : `${e.usadosNoCiclo + 1} de ${plano.cortesMes}`;
  return { itens, total: itens.reduce((t, i) => t + i.preco, 0), usaPlano, aviso: null, uso };
}

/** "Corte incluso (2 de 4 usados). Você paga só a barba." `preco` é o de `aplicarPlano`, sem aviso. */
export function detalheDoPlano(preco: { itens: Item[] }, plano: Plano, usados: number, servicos: Servico[]): string {
  const nome = (i: Item) => servicos.find((s) => s.id === i.servicoId)?.nome ?? "";
  const inclusos = preco.itens.filter((i) => i.incluso).map(nome);
  if (inclusos.length === 0) return "Não cobre os serviços escolhidos.";
  // ponytail: artigo pela terminação (a barba, o pezinho); nome de gênero irregular sairia errado
  const pagar = preco.itens.filter((i) => !i.incluso).map((i) => nome(i).toLowerCase()).map((n) => `${/(a|ção)$/.test(n) ? "a" : "o"} ${n}`);
  const cota = plano.tipo === "cortes" ? ` (${usados} de ${plano.cortesMes} usados)` : "";
  const coberto = `${inclusos.join(" e ")} ${inclusos.length > 1 ? "inclusos" : "incluso"}${cota}.`;
  return `${coberto} ${pagar.length ? `Você paga só ${pagar.join(" e ")}.` : "Nada a pagar."}`;
}
