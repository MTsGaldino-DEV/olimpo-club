"use client"; // as caixinhas de barbeiro trocam a URL

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { diasDoMes, nomeMes, semanaDe, urlAgenda, type Filtro } from "@/lib/agenda";
import { addMeses } from "@/lib/relogio";
import type { Barbeiro } from "@/lib/tipos";

const caixa = "rounded-[14px] border border-line bg-card p-3";
const seta = "rounded-md p-0.5 text-suave hover:bg-bg";
const ddmm = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

/** `contagem`: horários da semana por barbeiro, sem os cancelados. */
export function Lateral({
  filtro,
  hoje,
  barbeiros,
  contagem,
}: {
  filtro: Filtro;
  hoje: string;
  barbeiros: Barbeiro[];
  contagem: Record<string, number>;
}) {
  const router = useRouter();
  const [, iniciar] = useTransition();
  // vale o que já foi clicado enquanto a página nova não chega: um clique rápido não desfaz o anterior
  const [marcados, setMarcados] = useOptimistic(filtro.barbeiros);
  const ids = barbeiros.map((b) => b.id);
  const href = (mudanca: Partial<Filtro>) => urlAgenda({ ...filtro, ...mudanca }, hoje, ids);
  const semana = semanaDe(filtro.dia);
  const total = ids.reduce((soma, id) => soma + contagem[id], 0);

  // fatias da rosca: cada barbeiro começa onde o anterior termina
  const fatias = barbeiros.map((b, i) => {
    const ate = (fim: number) => (ids.slice(0, fim).reduce((s, id) => s + contagem[id], 0) / total) * 100;
    return `${b.cor} ${ate(i)}% ${ate(i + 1)}%`;
  });

  return (
    <aside className="flex w-[250px] shrink-0 flex-col gap-3 self-stretch border-r border-line px-3.5 py-4">
      <div className={caixa}>
        <div className="flex items-center justify-between">
          <p className="text-[12.5px] font-bold first-letter:uppercase">
            {nomeMes(filtro.dia)} {filtro.dia.slice(0, 4)}
          </p>
          <div className="flex gap-1">
            <Link href={href({ dia: addMeses(filtro.dia, -1) })} aria-label="Mês anterior" className={seta}>
              <ChevronLeft aria-hidden className="size-4" />
            </Link>
            <Link href={href({ dia: addMeses(filtro.dia, 1) })} aria-label="Próximo mês" className={seta}>
              <ChevronRight aria-hidden className="size-4" />
            </Link>
          </div>
        </div>
        <div className="mt-2 grid grid-cols-7 gap-y-0.5 text-center text-[11px]">
          {["D", "S", "T", "Q", "Q", "S", "S"].map((letra, i) => (
            <b key={i} aria-hidden className="text-[10px] font-semibold text-suave">
              {letra}
            </b>
          ))}
          {diasDoMes(filtro.dia).map((dia) => {
            const naSemana = semana.includes(dia);
            const cor =
              dia === hoje
                ? "rounded-md bg-blue font-bold text-white"
                : `${naSemana ? "bg-blue/10" : "rounded-md hover:bg-bg"} ${dia.slice(0, 7) === filtro.dia.slice(0, 7) ? "font-medium" : "text-suave/70"}`;
            return (
              <Link
                key={dia}
                href={href({ dia, visao: filtro.visao === "lista" ? "lista" : "semana" })}
                prefetch={false}
                aria-label={`Ir para a semana de ${ddmm(dia)}`}
                aria-current={dia === hoje ? "date" : undefined}
                className={`py-1 ${cor}`}
              >
                {Number(dia.slice(8, 10))}
              </Link>
            );
          })}
        </div>
      </div>

      <div className={caixa}>
        <div className="flex justify-between text-[12.5px]">
          <p className="font-bold">Resumo da semana</p>
          <p className="text-suave">
            {ddmm(semana[0])} a {ddmm(semana[6])}
          </p>
        </div>
        <div className="mt-2.5 flex items-center gap-3">
          <div
            className="grid size-[86px] shrink-0 place-items-center rounded-full bg-line"
            style={total ? { background: `conic-gradient(${fatias.join(", ")})` } : undefined}
          >
            <div className="grid size-[62px] place-content-center rounded-full bg-card text-center leading-none">
              <b className="text-lg">{total}</b>
              <span className="text-[9.5px] text-suave">{total === 1 ? "horário" : "horários"}</span>
            </div>
          </div>
          <ul className="grid min-w-0 gap-1 text-[11.5px]">
            {barbeiros.map((b) => (
              <li key={b.id} className="flex items-center gap-1.5">
                <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: b.cor }} />
                <span className="truncate">{b.nome}</span> {contagem[b.id]}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <fieldset className={caixa}>
        <legend className="sr-only">Barbeiros na agenda</legend>
        <p aria-hidden className="text-[12.5px] font-bold">
          Barbeiros
        </p>
        <div className="mt-2 grid gap-2">
          {barbeiros.map((b) => {
            const marcado = marcados.includes(b.id);
            const alternar = () => {
              const novos = ids.filter((id) => (id === b.id ? !marcado : marcados.includes(id)));
              // desmarcar o último volta a mostrar todos
              const escolhidos = novos.length ? novos : ids;
              iniciar(() => {
                setMarcados(escolhidos);
                router.replace(href({ barbeiros: escolhidos }), { scroll: false });
              });
            };
            return (
              <label key={b.id} className="flex cursor-pointer items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={marcado}
                  onChange={alternar}
                  className="size-4 cursor-pointer"
                  style={{ accentColor: b.cor }}
                />
                <span className="truncate">{b.nome}</span>
                <span className="ml-auto text-suave">{contagem[b.id]}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
    </aside>
  );
}
