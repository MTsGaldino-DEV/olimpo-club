import { Grade, type DadosGrade } from "./Grade";

export function Dia({ dia, barbeiros, ...dados }: DadosGrade & { dia: string }) {
  const colunas = barbeiros.map((b) => {
    const total = dados.agendamentos.filter((a) => a.status !== "cancelado" && a.inicio.startsWith(dia) && a.barbeiroId === b.id).length;
    return {
      chave: b.id,
      dia,
      pistas: [b],
      cabecalho: (
        <div className="flex h-full flex-col items-center justify-center">
          <p className="flex max-w-full items-center gap-1.5 font-bold">
            <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: b.cor }} />
            <span className="truncate">{b.nome}</span>
          </p>
          <p className="text-[10px] text-suave">
            {total} {total === 1 ? "horário" : "horários"}
          </p>
        </div>
      ),
    };
  });
  return <Grade colunas={colunas} {...dados} />;
}
