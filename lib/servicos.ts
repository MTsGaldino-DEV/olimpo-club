import type { Servico } from "./tipos.ts";

/** Marca ou desmarca `id`. Combo tira os itens dele; item tira o combo que o contém. O novo vai para o fim. */
export function alternar(selecionados: string[], id: string, servicos: Servico[]): string[] {
  if (selecionados.includes(id)) return selecionados.filter((s) => s !== id);
  const novo = servicos.find((s) => s.id === id);
  const conflita = (outro: string) => {
    const o = servicos.find((s) => s.id === outro);
    return !!(novo?.itens?.includes(outro) || o?.itens?.includes(id));
  };
  return [...selecionados.filter((s) => !conflita(s)), id];
}

export function somar(selecionados: string[], servicos: Servico[]): { min: number; preco: number } {
  let min = 0;
  let preco = 0;
  for (const id of selecionados) {
    const s = servicos.find((x) => x.id === id);
    if (s) {
      min += s.min;
      preco += s.preco;
    }
  }
  return { min, preco };
}

/** Marcar `id` faria a soma passar da folga (minutos livres)? */
export const naoCabe = (id: string, selecionados: string[], servicos: Servico[], folga: number) =>
  somar(alternar(selecionados, id, servicos), servicos).min > folga;

/** Não vazio, todos existem, sem repetição, sem combo junto com item dele. */
export function pedidoValido(selecionados: string[], servicos: Servico[]): boolean {
  if (selecionados.length === 0 || new Set(selecionados).size !== selecionados.length) return false;
  const achados = selecionados.map((id) => servicos.find((s) => s.id === id));
  if (achados.some((s) => !s)) return false;
  return !achados.some((s) => s?.itens?.some((i) => selecionados.includes(i)));
}
