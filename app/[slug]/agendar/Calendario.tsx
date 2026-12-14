import { useState } from "react";
import { addDias, diaSemana, fracaoLivre } from "@/lib/horarios";
import { addMeses } from "@/lib/relogio";
import type { Expediente, Ocupado } from "@/lib/tipos";
import { Titulo } from "./Titulo";

const formatar = (dia: string, opcoes: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("pt-BR", { ...opcoes, timeZone: "UTC" }).format(new Date(`${dia}T12:00:00Z`));

const seta = "grid size-[30px] place-items-center rounded-[10px] bg-ink-3 text-sm disabled:opacity-35";

export function Calendario({
  expediente,
  ocupacao,
  barbeiroIds,
  agora,
  escolhido,
  onEscolher,
}: {
  expediente: Expediente;
  ocupacao: Ocupado[];
  barbeiroIds: string[];
  agora: string;
  escolhido: string;
  onEscolher: (dia: string) => void;
}) {
  const hoje = agora.slice(0, 10);
  const ultimo = addDias(hoje, 60); // mesmo limite do servidor
  const [primeiro, setPrimeiro] = useState(`${(escolhido || hoje).slice(0, 7)}-01`);
  const dias: string[] = [];
  for (let d = primeiro; d.slice(0, 7) === primeiro.slice(0, 7); d = addDias(d, 1)) dias.push(d);

  return (
    <>
      <Titulo>
        Escolha o <em className="text-accent not-italic">dia</em>
      </Titulo>
      <div className="mt-4 rounded-[20px] border border-white/10 bg-ink-2 px-3 py-3.5">
        <div className="flex items-center justify-between">
          <h2 aria-live="polite" className="font-display text-xl font-bold">
            <span className="inline-block first-letter:uppercase">{formatar(primeiro, { month: "long" })}</span>
            <span className="ml-1 text-[13px] text-accent">{primeiro.slice(0, 4)}</span>
          </h2>
          <div className="flex gap-1.5">
            <button
              type="button"
              aria-label="Mês anterior"
              disabled={primeiro <= hoje}
              onClick={() => setPrimeiro(addMeses(primeiro, -1))}
              className={seta}
            >
              ←
            </button>
            <button
              type="button"
              aria-label="Próximo mês"
              disabled={addMeses(primeiro, 1) > ultimo}
              onClick={() => setPrimeiro(addMeses(primeiro, 1))}
              className={seta}
            >
              →
            </button>
          </div>
        </div>

        <div aria-hidden className="mt-3 grid grid-cols-7 gap-[5px] text-center text-[10px] text-mute">
          {["D", "S", "T", "Q", "Q", "S", "S"].map((letra, i) => (
            <span key={i}>{letra}</span>
          ))}
        </div>
        <div className="mt-1.5 grid grid-cols-7 gap-[5px]">
          {Array.from({ length: diaSemana(primeiro) }, (_, i) => (
            <span key={i} />
          ))}
          {dias.map((d) => {
            const passado = d < hoje;
            const fechado = !expediente[diaSemana(d)];
            const fora = d > ultimo;
            const fracao = passado || fora ? 0 : fracaoLivre(expediente, ocupacao, barbeiroIds, d, agora);
            const aberto = !passado && !fechado && !fora;
            const lotado = aberto && fracao === 0;
            const marcado = d === escolhido && fracao > 0;
            const estado = passado
              ? "já passou"
              : fechado
                ? "fechado"
                : fora
                  ? "fora do período"
                  : lotado
                    ? "lotado"
                    : `${Math.ceil(fracao * 100)}% livre`;
            return (
              <button
                key={d}
                type="button"
                disabled={fracao === 0}
                aria-pressed={fracao > 0 ? marcado : undefined}
                aria-label={`${formatar(d, { weekday: "long", day: "numeric", month: "long" })}${d === hoje ? ", hoje" : ""}, ${estado}`}
                onClick={() => onEscolher(d)}
                className={`flex aspect-[1/1.12] flex-col justify-between rounded-[10px] p-[5px] text-left text-xs font-semibold ${
                  marcado ? "bg-accent text-ink" : aberto ? "bg-ink-3 disabled:text-mute" : "text-white/25"
                } ${passado ? "line-through" : ""} ${d === hoje ? "ring-[1.5px] ring-accent" : ""}`}
              >
                {Number(d.slice(8))}
                {aberto && (
                  <span
                    className={`h-[3px] rounded-sm ${marcado ? "bg-ink" : lotado ? "bg-white/20" : "bg-accent"}`}
                    // barra cheia = muito livre; o mínimo mantém visível o dia quase lotado
                    style={{ width: lotado ? "100%" : `${Math.max(12, fracao * 100)}%` }}
                  />
                )}
              </button>
            );
          })}
        </div>

        <p className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[10.5px] text-mute">
          <span>
            <i aria-hidden className="mr-1.5 inline-block h-[3px] w-3.5 rounded-sm bg-accent align-middle" />
            horário livre
          </span>
          <span>
            <i aria-hidden className="mr-1.5 inline-block h-[3px] w-3.5 rounded-sm bg-white/20 align-middle" />
            lotado
          </span>
          <span>cinza: fechado ou passou</span>
        </p>
      </div>
    </>
  );
}
