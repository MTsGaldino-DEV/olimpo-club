// Números do mês. O mês é o de Brasília e cada barbearia passa de 1000 agendamentos: lê paginado.
import type { SupabaseClient } from "@supabase/supabase-js";
import { addMeses, doBanco, paraBanco } from "../relogio.ts";
import { numerosDoMes, type Ag } from "../resultados.ts";
import { todas } from "./carregar.ts";
import { carregarBarbeiros } from "./painel-ajustes.ts";

/** `mes` é "YYYY-MM". Uma linha por barbeiro ativo, e por desativado que atendeu no mês. */
export async function carregarNumeros(db: SupabaseClient, barbeariaId: string, mes: string, agora: string) {
  const comeco = (dia: string) => paraBanco(`${dia}T00:00`);
  const [linhas, barbeiros] = await Promise.all([
    todas<{ barbeiro_id: string; inicio: string; total: number; status: Ag["status"] }>(() =>
      db
        .from("agendamentos")
        .select("barbeiro_id, inicio, total, status")
        .eq("barbearia_id", barbeariaId)
        .gte("inicio", comeco(`${mes}-01`))
        .lt("inicio", comeco(addMeses(`${mes}-01`, 1)))
        .order("inicio")
        .order("id"),
    ),
    carregarBarbeiros(db, barbeariaId),
  ]);
  const ags = linhas.map((l) => ({ barbeiroId: l.barbeiro_id, inicio: doBanco(l.inicio), total: Number(l.total), status: l.status }));
  return {
    total: numerosDoMes(ags, mes, agora),
    barbeiros: barbeiros
      .map((b) => ({ ...b, ...numerosDoMes(ags.filter((a) => a.barbeiroId === b.id), mes, agora) }))
      .filter((b) => b.ativo || b.atendimentos > 0),
  };
}
