import { addMeses } from "@/lib/relogio";
import { barbeariaDoDono } from "@/lib/servidor/painel";
import { carregarAutomacoes } from "@/lib/servidor/painel-clientes";
import { dadosResultados, lerPeriodo } from "@/lib/servidor/resultados";
import { Abas } from "./Abas";
import { SeletorPeriodo, VisaoGeral } from "./Resultados";

export default async function Pagina({ searchParams }: { searchParams: Promise<{ periodo?: string | string[] }> }) {
  const { db, barbearia, agora, temPlano } = await barbeariaDoDono();
  const periodo = lerPeriodo((await searchParams).periodo);
  const [automacoes, d, seisMeses] = await Promise.all([
    carregarAutomacoes(db, barbearia.id),
    dadosResultados(db, barbearia, null, periodo, agora),
    dadosResultados(db, barbearia, null, "6m", agora),
  ]);
  const visiveis = automacoes.filter((a) => temPlano || a.tipo !== "plano_vencido");
  const meses = [-5, -4, -3, -2, -1, 0].map((n) => addMeses(agora.slice(0, 10), n).slice(0, 7));

  return (
    <div className="px-5 py-[18px]">
      <Abas automacoes={visiveis} />
      <div className="mt-3.5">
        <SeletorPeriodo atual={periodo} url={(p) => `/painel/clientes?periodo=${p}`} />
        <VisaoGeral
          automacoes={visiveis}
          d={d}
          seisMeses={seisMeses}
          meses={meses}
          agora={agora}
          periodo={periodo}
          retornoDias={barbearia.retornoDias}
        />
      </div>
    </div>
  );
}
