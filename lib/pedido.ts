// Corpos dos pedidos públicos (marcar, remarcar, cancelar). Vêm de qualquer um: só passa o que foi conferido aqui,
// campo a campo. Quem marca (`cliente` por id, `origem`, `foraDaGrade`) nunca sai do corpo.
import { limparWhatsapp } from "./horarios.ts";
import type { PedidoAgendamento } from "./servidor/agendar.ts";

const texto = (v: unknown): v is string => typeof v === "string";
const opcional = (v: unknown): v is string | undefined => v === undefined || texto(v);

/** Null: não é objeto ou tem campo de tipo errado. As regras de negócio ficam em `agendar`. */
export function lerPedido(corpo: unknown): Omit<PedidoAgendamento, "barbeariaId" | "origem"> | null {
  if (typeof corpo !== "object" || corpo === null) return null;
  const { barbeiroId, inicio, servicoIds, whatsapp, nome, nascimento, lembretes } = corpo as Record<string, unknown>;
  if (!texto(barbeiroId) || !texto(inicio) || !texto(whatsapp) || typeof lembretes !== "boolean") return null;
  if (!Array.isArray(servicoIds) || !servicoIds.every(texto)) return null;
  // caractere de controle (\0) e metade de par substituto o banco não aceita
  if (!opcional(nome) || !opcional(nascimento) || /[\p{Cc}\p{Cs}]/u.test(nome ?? "")) return null;
  return { barbeiroId, inicio, servicoIds, cliente: { whatsapp, nome, nascimento, lembretes } };
}

type Mudanca = { whatsapp: string } & ({ acao: "cancelar" } | { acao: "remarcar"; inicio: string; barbeiroId?: string });

/**
 * O `w` é obrigatório: sem `whatsapp`, `remarcar` e `cancelar` agem como o dono da barbearia.
 * Null: falta o número ou há campo de tipo errado.
 */
export function lerMudanca(corpo: unknown): Mudanca | null {
  if (typeof corpo !== "object" || corpo === null) return null;
  const { w, acao, inicio, barbeiroId } = corpo as Record<string, unknown>;
  const whatsapp = texto(w) ? limparWhatsapp(w) : null;
  if (!whatsapp) return null;
  if (acao === "cancelar") return { acao, whatsapp };
  if (acao !== "remarcar" || !texto(inicio) || !opcional(barbeiroId)) return null;
  return { acao, whatsapp, inicio, barbeiroId };
}
