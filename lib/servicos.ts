import type { Servico } from "./tipos.ts";

/** Serviços avulsos que `id` faz: dois pedidos que fazem o mesmo avulso não vão juntos. */
const partes = (id: string, servicos: Servico[]) => servicos.find((s) => s.id === id)?.itens ?? [id];

/** Marca ou desmarca `id`. O novo tira quem repete serviço dele (item, combo ou outro combo) e vai para o fim. */
export function alternar(selecionados: string[], id: string, servicos: Servico[]): string[] {
  if (selecionados.includes(id)) return selecionados.filter((s) => s !== id);
  const novas = partes(id, servicos);
  return [...selecionados.filter((s) => !partes(s, servicos).some((p) => novas.includes(p))), id];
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

/** Quanto o combo sai mais barato que os avulsos, contado em centavos para não sobrar resto de float. */
export const economiaDoCombo = (combo: Servico, servicos: Servico[]) =>
  (Math.round(somar(combo.itens ?? [], servicos).preco * 100) - Math.round(combo.preco * 100)) / 100;

/** Marcar `id` faria a soma passar da folga (minutos livres)? */
export const naoCabe = (id: string, selecionados: string[], servicos: Servico[], folga: number) =>
  somar(alternar(selecionados, id, servicos), servicos).min > folga;

/** Não vazio, todos existem e nenhum serviço avulso feito duas vezes (nem repetido, nem dentro de combo). */
export function pedidoValido(selecionados: string[], servicos: Servico[]): boolean {
  if (selecionados.length === 0 || !selecionados.every((id) => servicos.some((s) => s.id === id))) return false;
  const feitos = selecionados.flatMap((id) => partes(id, servicos));
  return new Set(feitos).size === feitos.length;
}
