// Assinatura de mudanças da barbearia (Supabase Realtime). O cliente precisa ter a sessão do dono: vale a RLS.
import type { RealtimePostgresChangesPayload, SupabaseClient } from "@supabase/supabase-js";

let proximoCanal = 0;

/** Chama `aoMudar` a cada linha gravada ou apagada. Devolve a função que desfaz a assinatura. */
export function assinarMudancas(
  db: SupabaseClient,
  barbeariaId: string,
  tabelas: string[],
  aoMudar: (mudanca: RealtimePostgresChangesPayload<{ id?: string }>) => void,
  aoStatus?: (status: string, erro?: Error) => void,
): () => void {
  // nome único: reaproveitar um canal já assinado estoura no `.on`
  const canal = db.channel(`ao-vivo:${barbeariaId}:${proximoCanal++}`, {
    // "SUBSCRIBED" só quando o banco já está sendo escutado
    config: { postgres_changes_options: { wait: true } },
  });
  for (const table of tabelas) {
    const alvo = { schema: "public", table };
    canal.on("postgres_changes", { ...alvo, event: "*", filter: `barbearia_id=eq.${barbeariaId}` }, aoMudar);
    // O DELETE não passa pelo filtro (a identidade de réplica é só a chave primária), então vai sem ele.
    // Com RLS o evento só traz o id; o de outra barbearia custa uma releitura à toa.
    canal.on("postgres_changes", { ...alvo, event: "DELETE" }, aoMudar);
  }
  let desfeita = false;
  // o token tem de estar no canal antes do pedido de assinatura: sem ele a RLS não entrega nada
  db.realtime.setAuth().then(
    () => {
      if (!desfeita) canal.subscribe(aoStatus);
    },
    (erro) => {
      if (!desfeita) aoStatus?.("CHANNEL_ERROR", erro);
    },
  );
  return () => {
    desfeita = true;
    void db.removeChannel(canal);
  };
}
