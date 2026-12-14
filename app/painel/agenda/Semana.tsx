import { addDias, DIAS_CURTOS, diaSemana } from "@/lib/horarios";
import { Grade, type DadosGrade } from "./Grade";

export function Semana({ dias, barbeiros, ...dados }: DadosGrade & { dias: string[] }) {
  const colunas = dias.map((dia) => {
    const total = dados.agendamentos.filter(
      (a) => a.status !== "cancelado" && a.inicio.startsWith(dia) && barbeiros.some((b) => b.id === a.barbeiroId),
    ).length;
    const fechado = !dados.expediente[diaSemana(dia)];
    const hoje = dia === dados.agora.slice(0, 10);
    // fechado e sem nada para mostrar: cede a largura aos dias abertos
    const bloqueado = dados.bloqueios.some(
      (b) =>
        b.inicio < `${addDias(dia, 1)}T00:00` &&
        b.fim > `${dia}T00:00` &&
        (!b.barbeiroId || barbeiros.some((x) => x.id === b.barbeiroId)),
    );
    return {
      chave: dia,
      dia,
      pistas: barbeiros,
      estreita: fechado && total === 0 && !bloqueado,
      cabecalho: (
        <div aria-current={hoje ? "date" : undefined} className={`flex h-full flex-col items-center justify-center ${hoje ? "bg-blue/10" : ""}`}>
          <span className="text-[10.5px] font-semibold uppercase text-suave">{DIAS_CURTOS[diaSemana(dia)]}</span>
          <b className={`text-xl leading-6 ${fechado ? "text-suave" : ""}`}>{Number(dia.slice(8, 10))}</b>
          <span className="max-w-full truncate text-[10px] text-suave">
            {fechado && total === 0 ? "fechado" : `${total} ${total === 1 ? "horário" : "horários"}`}
          </span>
        </div>
      ),
    };
  });
  return <Grade colunas={colunas} {...dados} />;
}
