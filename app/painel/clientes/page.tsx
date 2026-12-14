import { barbeariaDoDono } from "@/lib/servidor/painel";
import { carregarAutomacoes } from "@/lib/servidor/painel-clientes";
import { Abas } from "./Abas";

export default async function VisaoGeral() {
  const { db, barbearia, temPlano } = await barbeariaDoDono();
  const automacoes = await carregarAutomacoes(db, barbearia.id);
  return (
    <div className="px-5 py-[18px]">
      <Abas automacoes={automacoes.filter((a) => temPlano || a.tipo !== "plano_vencido")} />
      {/* Tarefa 22: números somados de todas as automações */}
      <p className="mt-4 rounded-[14px] border border-dashed border-line p-6 text-center text-suave">
        A visão geral das automações ainda não está disponível.
      </p>
    </div>
  );
}
