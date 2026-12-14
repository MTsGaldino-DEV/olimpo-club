// Configurar agente e os resultados dele. Como em painel-agenda.ts: o cliente tem a sessão do dono (vale a
// RLS), a barbearia vem da sessão e o resto chega do navegador, conferido aqui.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ConfigAgente } from "../agente/instrucoes.ts";
import { addMeses, doBanco, paraBanco } from "../relogio.ts";
import { numerosDoMes, type Ag } from "../resultados.ts";
import { achado, todas } from "./carregar.ts";
import { HORA, objeto, recusa, type Resposta } from "./painel-agenda.ts";

// os textos entram nas instruções do modelo: uma linha só, sem caracteres de controle
const linha = (v: unknown, max: number) =>
  typeof v === "string" && !/[\p{Cc}\p{Cs}]/u.test(v) && v.trim() && v.trim().length <= max ? v.trim() : null;
const hora = (v: unknown): v is string => typeof v === "string" && HORA.test(v);

/** Grava em `barbearias.agente` só as chaves de `ConfigAgente`. */
export async function gravarAgente(db: SupabaseClient, barbeariaId: string, pedido: unknown): Promise<Resposta> {
  const { jeito, mimoMaximo, podeResponder, horario } = objeto(pedido);
  const jeitoLimpo = linha(jeito, 200);
  const mimoLimpo = linha(mimoMaximo, 100);
  if (!jeitoLimpo) return recusa("O jeito de falar vai de 1 a 200 caracteres.");
  if (!mimoLimpo) return recusa("O mimo máximo vai de 1 a 100 caracteres.");
  const { precos, endereco, pagamento } = objeto(podeResponder);
  if (typeof precos !== "boolean" || typeof endereco !== "boolean" || typeof pagamento !== "boolean")
    return recusa("Marque de novo o que o agente pode responder.");
  const { de, ate } = objeto(horario);
  if (!hora(de) || !hora(ate)) return recusa("Horário inválido.");
  if (de >= ate) return recusa("O começo do atendimento vem antes do fim.");

  const agente: ConfigAgente = {
    jeito: jeitoLimpo,
    mimoMaximo: mimoLimpo,
    podeResponder: { precos, endereco, pagamento },
    horario: { de, ate },
  };
  const mudadas = achado(await db.from("barbearias").update({ agente }).eq("id", barbeariaId).select("id"));
  return mudadas?.length ? { ok: true } : recusa("Barbearia não encontrada.");
}

/**
 * O mês atual, como em Números (pelo dia do atendimento, em -03:00): `fechados` são os horários que o agente
 * marcou, sem os cancelados; `faturamento` é só o que já foi atendido.
 */
export async function resultadosDoAgente(db: SupabaseClient, barbeariaId: string, agora: string) {
  const mes = agora.slice(0, 7);
  const comeco = (dia: string) => paraBanco(`${dia}T00:00`);
  const linhas = await todas<{ inicio: string; total: number; status: Ag["status"] }>(() =>
    db
      .from("agendamentos")
      .select("inicio, total, status")
      .eq("barbearia_id", barbeariaId)
      .eq("origem", "agente")
      .neq("status", "cancelado")
      .gte("inicio", comeco(`${mes}-01`))
      .lt("inicio", comeco(addMeses(`${mes}-01`, 1)))
      .order("inicio")
      .order("id"),
  );
  const ags = linhas.map((l) => ({ inicio: doBanco(l.inicio), total: Number(l.total), status: l.status }));
  return { fechados: ags.length, faturamento: numerosDoMes(ags, mes, agora).faturamento };
}
