import Link from "next/link";
import { ORIGENS, SITUACOES, urlAgenda, type Agendamento, type Filtro } from "@/lib/agenda";
import { diaCurto } from "@/lib/rotulos";
import type { Barbeiro } from "@/lib/tipos";

const chip = "rounded-full px-2 py-0.5 text-[10.5px] font-bold";

/** Horários da semana em ordem. O filtro de barbeiros é o da lateral; origem e situação ficam aqui. */
export function Lista({
  agendamentos,
  barbeiros,
  filtro,
  hoje,
  ids,
}: {
  agendamentos: Agendamento[];
  barbeiros: Barbeiro[];
  filtro: Filtro;
  hoje: string;
  ids: string[];
}) {
  const linhas = agendamentos.flatMap((a) => {
    const barbeiro = barbeiros.find((b) => b.id === a.barbeiroId);
    const passa = (!filtro.origem || a.origem === filtro.origem) && (!filtro.situacao || a.status === filtro.situacao);
    return barbeiro && passa ? [{ a, barbeiro }] : [];
  });

  const grupo = (rotulo: string, chave: "origem" | "situacao", opcoes: Record<string, string>) => (
    <nav aria-label={`Filtrar por ${rotulo.toLowerCase()}`} className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 font-semibold text-suave">{rotulo}</span>
      {[["", "Todas"], ...Object.entries(opcoes)].map(([valor, nome]) => {
        const atual = (filtro[chave] ?? "") === valor;
        return (
          <Link
            key={valor}
            href={urlAgenda({ ...filtro, [chave]: valor || null }, hoje, ids)}
            aria-current={atual ? "true" : undefined}
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${atual ? "border-text bg-text text-white" : "border-line bg-card text-suave"}`}
          >
            {nome}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="m-3 space-y-3">
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        {grupo("Origem", "origem", ORIGENS)}
        {grupo("Situação", "situacao", SITUACOES)}
      </div>
      {linhas.length === 0 ? (
        <p className="rounded-[14px] border border-line bg-card px-4 py-8 text-center text-suave">Nenhum horário com esses filtros.</p>
      ) : (
        <ul className="rounded-[14px] border border-line bg-card">
          {linhas.map(({ a, barbeiro }) => (
            <li key={a.id} className="flex items-center gap-3 border-t border-line px-4 py-2.5 first:border-t-0">
              <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: barbeiro.cor }} />
              <p className="min-w-0 flex-1">
                <b className="block">
                  {diaCurto(a.inicio.slice(0, 10))} · {a.inicio.slice(11)}
                </b>
                <span className="block truncate text-suave">
                  {a.cliente} · {a.servicos.join(" + ")} · {barbeiro.nome}
                </span>
              </p>
              {a.status !== "marcado" && <span className={`${chip} bg-red/15`}>{SITUACOES[a.status]}</span>}
              {a.usouPlano && <span className={`${chip} bg-ok/25`}>Plano</span>}
              <span className={`${chip} ${a.origem === "encaixe" || a.origem === "agente" ? "bg-blue/15" : "bg-line"}`}>
                {ORIGENS[a.origem]}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
