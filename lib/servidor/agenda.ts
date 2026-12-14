// Leitura da agenda do painel. Sempre por período: cada barbearia passa de 1000 agendamentos.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Agendamento, Bloqueio } from "../agenda.ts";
import { addDias } from "../horarios.ts";
import { doBanco, paraBanco } from "../relogio.ts";
import { dados } from "./carregar.ts";

/** `de` e `ate` são dias "YYYY-MM-DD", inclusive. Vêm os cancelados também (a lista mostra). */
export async function carregarAgenda(
  db: SupabaseClient,
  barbeariaId: string,
  de: string,
  ate: string,
): Promise<{ agendamentos: Agendamento[]; bloqueios: Bloqueio[] }> {
  // ponytail: o PostgREST corta em 1000 linhas; uma semana fica longe disso, paginar se passar.
  const noPeriodo = (tabela: string, colunas: string) =>
    db
      .from(tabela)
      .select(colunas)
      .eq("barbearia_id", barbeariaId)
      .lt("inicio", paraBanco(`${addDias(ate, 1)}T00:00`))
      .gt("fim", paraBanco(`${de}T00:00`))
      .order("inicio")
      .order("id");
  const [agendamentos, bloqueios, servicos] = await Promise.all([
    noPeriodo("agendamentos", "id, barbeiro_id, inicio, fim, status, origem, usou_plano, servico_ids, total, clientes(nome, whatsapp)"),
    noPeriodo("bloqueios", "id, barbeiro_id, inicio, fim, motivo"),
    // inclui os desativados: horário antigo continua com nome de serviço
    db.from("servicos").select("id, nome").eq("barbearia_id", barbeariaId),
  ]);
  const nome = new Map((dados(servicos) ?? []).map((s) => [s.id as string, s.nome as string]));
  type Linha = { id: string; barbeiro_id: string; inicio: string; fim: string };
  type Marcado = Linha & {
    status: Agendamento["status"];
    origem: Agendamento["origem"];
    usou_plano: boolean;
    servico_ids: string[];
    total: number;
    clientes: { nome: string; whatsapp: string };
  };
  return {
    agendamentos: ((dados(agendamentos) ?? []) as unknown as Marcado[]).map((a) => ({
      id: a.id,
      barbeiroId: a.barbeiro_id,
      inicio: doBanco(a.inicio),
      fim: doBanco(a.fim),
      status: a.status,
      origem: a.origem,
      usouPlano: a.usou_plano,
      cliente: a.clientes.nome,
      whatsapp: a.clientes.whatsapp,
      total: Number(a.total),
      servicos: a.servico_ids.map((id) => nome.get(id) ?? "Serviço"),
    })),
    bloqueios: ((dados(bloqueios) ?? []) as unknown as (Linha & { motivo: string })[]).map((b) => ({
      id: b.id,
      barbeiroId: b.barbeiro_id,
      inicio: doBanco(b.inicio),
      fim: doBanco(b.fim),
      motivo: b.motivo,
    })),
  };
}
