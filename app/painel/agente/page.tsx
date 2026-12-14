import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { MESES } from "@/lib/agenda";
import { carregarConfig } from "@/lib/agente/ferramentas";
import { brl } from "@/lib/horarios";
import { barbeariaDoDono } from "@/lib/servidor/painel";
import { resultadosDoAgente } from "@/lib/servidor/painel-agente";
import { AgenteForm } from "./AgenteForm";

const caixa = "rounded-[14px] border border-line bg-card p-3.5";
const titulo = "font-display text-[15px] font-extrabold";

export default async function Agente() {
  const { db, barbearia, agora } = await barbeariaDoDono();
  const [config, { fechados, faturamento }] = await Promise.all([
    carregarConfig(db, barbearia.id),
    resultadosDoAgente(db, barbearia.id, agora),
  ]);
  // a mesma regra de `escolherAgente`
  const desligado = (process.env.AGENTE_PROVEDOR || "manual") === "manual";
  const mes = `${MESES[Number(agora.slice(5, 7)) - 1]} de ${agora.slice(0, 4)}`;

  return (
    <div className="max-w-[900px] px-5 py-[18px]">
      {desligado && (
        <p className="mb-3.5 rounded-[10px] bg-[#fdecec] px-3 py-2 font-semibold text-[#c23a3e]">
          Agente desligado: as conversas vão para Precisa de você.
        </p>
      )}
      <Link href="/painel/conversas" className="flex w-fit items-center gap-1 text-xs font-semibold text-suave">
        <ChevronLeft aria-hidden className="size-4" />
        Conversas
      </Link>
      <h1 className="mt-1 mb-3.5 font-display text-lg font-extrabold">Configurar agente</h1>
      <div className="grid gap-3.5">
        <section>
          <h2 className={`${titulo} mb-2`}>Resultados de {mes}</h2>
          <dl className="grid grid-cols-2 gap-2.5">
            {[
              ["Horários fechados pelo agente", String(fechados)],
              ["Faturamento", brl(faturamento)],
            ].map(([nome, valor]) => (
              <div key={nome} className={caixa}>
                <dt className="text-[11.5px] font-semibold text-suave">{nome}</dt>
                <dd className="mt-1 font-display text-2xl font-extrabold">{valor}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-[11.5px] text-suave">
            Cancelamentos ficam de fora. O faturamento conta só o que já foi atendido até agora, como em Números.
          </p>
        </section>

        <section className={caixa}>
          <h2 className={`${titulo} mb-2`}>Como o agente atende</h2>
          <AgenteForm config={config} />
        </section>
      </div>
    </div>
  );
}
