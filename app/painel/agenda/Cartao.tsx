import type { CSSProperties } from "react";
import type { Agendamento } from "@/lib/agenda";
import type { Barbeiro } from "@/lib/tipos";

/** Um horário na grade, na cor do barbeiro. `style` traz a posição. */
export function Cartao({ agendamento: a, barbeiro, style }: { agendamento: Agendamento; barbeiro: Barbeiro; style: CSSProperties }) {
  const etiquetas = [
    a.origem === "encaixe" && "Encaixe",
    a.origem === "agente" && "Agente",
    a.usouPlano && "Plano",
    a.status === "faltou" && "Faltou",
  ].filter((e) => e !== false);
  const hora = a.inicio.slice(11);
  const servicos = a.servicos.join(" + ");

  return (
    <div
      // em faixa estreita o texto corta: o resumo inteiro aparece ao passar o mouse
      title={[a.cliente, `${hora}–${a.fim.slice(11)}`, servicos, barbeiro.nome, ...etiquetas].join(" · ")}
      className="absolute overflow-hidden rounded-lg border border-l-[3px] px-1 text-[10px] leading-[11px]"
      style={{ ...style, borderColor: barbeiro.cor, background: `color-mix(in srgb, ${barbeiro.cor} 14%, white)` }}
    >
      <b className="block truncate text-[11px]">{a.cliente}</b>
      <span className="block truncate text-suave">{hora}</span>
      <span className="block truncate text-suave">{servicos}</span>
      {etiquetas.length > 0 && (
        <span className="flex flex-wrap gap-0.5">
          {etiquetas.map((e) => (
            <span key={e} className="rounded bg-card px-0.5 text-[9px] font-bold text-suave">
              {e}
            </span>
          ))}
        </span>
      )}
    </div>
  );
}
