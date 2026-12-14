// Grade de horas das visões Semana e Dia: cada coluna é um dia, dividida em uma faixa por barbeiro.
import type { ReactNode } from "react";
import { faixaHoras, posicao, type Agendamento, type Bloqueio } from "@/lib/agenda";
import { diaSemana, hhmm, horaCurta, minutos } from "@/lib/horarios";
import type { Barbeiro, Expediente } from "@/lib/tipos";
import { Cartao } from "./Cartao";

const ALTURA_HORA = 96; // px: um horário de 30 min ainda mostra nome, hora, serviço e etiqueta
const px = (min: number) => (min * ALTURA_HORA) / 60;
const LISTRAS = "repeating-linear-gradient(135deg, transparent 0 10px, var(--color-bg) 10px 20px)";

export type DadosGrade = {
  barbeiros: Barbeiro[];
  agendamentos: Agendamento[];
  bloqueios: Bloqueio[];
  expediente: Expediente;
  agora: string;
};
export type Coluna = { chave: string; dia: string; pistas: Barbeiro[]; cabecalho: ReactNode; estreita?: boolean };

export function Grade({ colunas, agendamentos, bloqueios, expediente, agora }: Omit<DadosGrade, "barbeiros"> & { colunas: Coluna[] }) {
  const marcados = agendamentos.filter((a) => a.status !== "cancelado");
  const faixa = faixaHoras(expediente, marcados, bloqueios);
  const [de, ate] = faixa;
  const horas = Array.from({ length: (ate - de) / 60 }, (_, i) => hhmm(de + i * 60));
  const minutoAgora = minutos(agora.slice(11));

  return (
    <div
      className="m-3 grid rounded-[14px] border border-line bg-card"
      style={{ gridTemplateColumns: ["52px", ...colunas.map((c) => (c.estreita ? "56px" : "minmax(0, 1fr)"))].join(" ") }}
    >
      <div className="sticky top-0 z-10 flex h-[58px] items-end justify-center rounded-tl-[14px] border-b border-line bg-card pb-1.5 text-[10px] text-suave">
        GMT-3
      </div>
      {colunas.map((c, i) => (
        <div key={c.chave} className={`sticky top-0 z-10 h-[58px] min-w-0 overflow-hidden border-b border-l border-line bg-card ${i === colunas.length - 1 ? "rounded-tr-[14px]" : ""}`}>
          {c.cabecalho}
        </div>
      ))}

      <div aria-hidden>
        {horas.map((h) => (
          <div key={h} className="pr-2 pt-0.5 text-right text-[10.5px] text-suave" style={{ height: ALTURA_HORA }}>
            {h}
          </div>
        ))}
      </div>
      {colunas.map(({ chave, dia, pistas }) => {
        const aberto = expediente[diaSemana(dia)];
        const fechados = aberto
          ? [
              { de, ate: aberto[0], rotulo: "" },
              { de: aberto[1], ate, rotulo: `fecha ${horaCurta(aberto[1])}` },
            ]
          : [{ de, ate, rotulo: "fechado" }];
        const lado = (i: number, n: number) => ({
          left: `calc(${(i * 100) / n}% + 1px)`,
          width: `calc(${100 / n}% - 2px)`,
        });
        return (
          <div
            key={chave}
            className="relative min-w-0 border-l border-line"
            style={{
              height: px(ate - de),
              backgroundImage: `repeating-linear-gradient(180deg, transparent 0 ${ALTURA_HORA - 1}px, var(--color-line) ${ALTURA_HORA - 1}px ${ALTURA_HORA}px)`,
            }}
          >
            {fechados
              .filter((f) => f.ate > f.de)
              .map((f) => (
                <div
                  key={f.de}
                  className="absolute inset-x-0 flex items-center justify-center text-[11px] font-semibold text-suave"
                  style={{ top: px(f.de - de), height: px(f.ate - f.de), backgroundImage: LISTRAS }}
                >
                  {f.rotulo}
                </div>
              ))}

            {bloqueios.map((b) => {
              const p = posicao(b, dia, faixa);
              const i = b.barbeiroId ? pistas.findIndex((x) => x.id === b.barbeiroId) : 0;
              if (!p || i < 0) return null;
              return (
                <div
                  key={b.id}
                  title={`${b.motivo || "Bloqueado"} · ${b.inicio.slice(11)}–${b.fim.slice(11)}`}
                  className="absolute overflow-hidden rounded-lg border border-dashed border-suave/40 bg-line px-1.5 py-0.5 text-[10.5px] font-semibold text-suave"
                  style={{ top: px(p.topo), height: px(p.altura), ...lado(i, b.barbeiroId ? pistas.length : 1) }}
                >
                  <span className="block truncate">{b.motivo || "Bloqueado"}</span>
                </div>
              );
            })}

            {marcados.map((a) => {
              const p = posicao(a, dia, faixa);
              const i = pistas.findIndex((x) => x.id === a.barbeiroId);
              if (!p || i < 0) return null;
              return (
                <Cartao
                  key={a.id}
                  agendamento={a}
                  barbeiro={pistas[i]}
                  passou={a.inicio <= agora}
                  style={{ top: px(p.topo) + 1, height: px(p.altura) - 2, ...lado(i, pistas.length) }}
                />
              );
            })}

            {dia === agora.slice(0, 10) && minutoAgora >= de && minutoAgora <= ate && (
              <div
                role="img"
                aria-label={`Agora: ${agora.slice(11)}`}
                className="pointer-events-none absolute inset-x-0 z-[5] h-0.5 bg-red before:absolute before:-left-[5px] before:-top-1 before:size-2.5 before:rounded-full before:bg-red"
                style={{ top: px(minutoAgora - de) }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
