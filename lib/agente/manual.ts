// Enquanto o provedor de IA não é escolhido: ninguém responde sozinho, a conversa vai para o dono.
import { dados } from "../servidor/carregar.ts";
import type { Agente } from "./tipos.ts";

export const agenteManual: Agente = {
  async responder({ db, barbeariaId, conversaId }) {
    dados(
      await db
        .from("conversas")
        .update({ estado: "precisa_voce", motivo: "Sem agente: responda pelo painel" })
        .eq("barbearia_id", barbeariaId)
        .eq("id", conversaId),
    );
  },
};
