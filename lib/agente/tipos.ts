import type { SupabaseClient } from "@supabase/supabase-js";

/** `agora` é o da demo, em texto local "YYYY-MM-DDTHH:mm". */
export type EntradaAgente = { db: SupabaseClient; barbeariaId: string; conversaId: string; agora: string };

export interface Agente {
  /** Grava a própria resposta ou muda o estado da conversa. */
  responder(e: EntradaAgente): Promise<void>;
}
