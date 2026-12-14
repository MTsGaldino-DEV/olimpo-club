// O ciclo do agente: o modelo pede ferramentas, recebe os resultados e repete até responder só com texto.
import type { Ferramenta, Modelo, MsgModelo } from "./modelo.ts";

export const PASSAR = "passar_para_barbeiro";

/** O motivo vai para a tela do dono: sem caractere que o banco recusa e sem texto quilométrico. */
function lerMotivo(args: unknown): string {
  const m = (args as { motivo?: unknown } | null)?.motivo;
  const limpo = typeof m === "string" ? m.replace(/[\p{Cc}\p{Cs}]/gu, " ").trim() : "";
  return Array.from(limpo).slice(0, 200).join("") || "O agente pediu ajuda";
}

export async function rodarAgente(
  modelo: Modelo,
  sistema: string,
  historico: MsgModelo[],
  ferramentas: Ferramenta[],
  maxVoltas = 5,
): Promise<{ texto: string; passou: boolean; motivo?: string }> {
  const mensagens = [...historico];
  const defs = ferramentas.map(({ nome, descricao, parametros }) => ({ nome, descricao, parametros }));
  for (let volta = 0; volta < maxVoltas; volta++) {
    let r: Awaited<ReturnType<Modelo["gerar"]>>;
    try {
      r = await modelo.gerar({ sistema, mensagens, ferramentas: defs });
    } catch (e) {
      console.error("modelo:", e);
      return { texto: "", passou: true, motivo: "Erro do modelo" };
    }
    if (!r.chamadas.length) return { texto: r.texto, passou: false };

    mensagens.push({ papel: "agente", texto: r.texto, chamadas: r.chamadas });
    let motivo: string | undefined;
    for (const { id, nome, args } of r.chamadas) {
      if (nome === PASSAR) motivo = lerMotivo(args);
      const ferramenta = ferramentas.find((f) => f.nome === nome);
      let resultado = `Erro: ferramenta desconhecida ${nome}`;
      if (ferramenta)
        try {
          resultado = await ferramenta.executar(args);
        } catch (e) {
          console.error(`ferramenta ${nome}:`, e);
          resultado = `Erro: a ferramenta ${nome} falhou`;
        }
      mensagens.push({ papel: "ferramenta", id, resultado });
    }
    if (motivo) return { texto: r.texto, passou: true, motivo };
  }
  return { texto: "", passou: true, motivo: "O agente não chegou a uma resposta" };
}
