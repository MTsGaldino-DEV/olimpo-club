"use client"; // o interruptor de cada automação e o "Rodar agora"

import Link from "next/link";
import { useState } from "react";
import { AUTOMACOES_NOMES } from "@/lib/rotulos";
import type { Automacao } from "@/lib/servidor/automacoes";
import type { TipoAutomacao } from "@/lib/tipos";
import { botao, Recado, useEnvio } from "../agenda/Dialogo";
import { rodarAgora, salvarAutomacao } from "./acoes";

const aba = (atual: boolean) =>
  `flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${atual ? "border-text bg-text text-white" : "border-line bg-card text-suave"}`;

/** `atual` indefinido: Visão geral. */
export function Abas({ automacoes, atual }: { automacoes: Automacao[]; atual?: TipoAutomacao }) {
  return (
    <>
      <h1 className="font-display text-lg font-extrabold">Follow-up e automações</h1>
      <nav aria-label="Automações" className="mt-3">
        <ul className="flex flex-wrap gap-1.5">
          <li>
            <Link href="/painel/clientes" aria-current={atual ? undefined : "page"} className={aba(!atual)}>
              Visão geral
            </Link>
          </li>
          {automacoes.map((a) => (
            <li key={a.tipo} className={aba(a.tipo === atual)}>
              <Link href={`/painel/clientes/${a.tipo}`} aria-current={a.tipo === atual ? "page" : undefined}>
                {AUTOMACOES_NOMES[a.tipo]}
              </Link>
              <Interruptor automacao={a} />
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}

function Interruptor({ automacao: a }: { automacao: Automacao }) {
  const { recado, enviando, enviar } = useEnvio(() => {});
  return (
    <>
      <button
        type="button"
        role="switch"
        aria-checked={a.ligada}
        aria-label={`${AUTOMACOES_NOMES[a.tipo]} ligada`}
        title={a.ligada ? "Ligada. Clique para desligar." : "Desligada. Clique para ligar."}
        disabled={enviando}
        onClick={() =>
          enviar(() => salvarAutomacao(a.tipo, { ligada: !a.ligada, modo: a.modo, passos: a.passos, config: a.config }))
        }
        className={`relative h-4 w-7 shrink-0 cursor-pointer rounded-full disabled:cursor-wait disabled:opacity-60 ${a.ligada ? "bg-[#2fb57d]" : "bg-[#c9ced8]"}`}
      >
        <span aria-hidden className={`absolute top-0.5 size-3 rounded-full bg-white ${a.ligada ? "left-3.5" : "left-0.5"}`} />
      </button>
      <Recado texto={recado} />
    </>
  );
}

export function RodarAgora({ demo }: { demo: boolean }) {
  const [feito, setFeito] = useState("");
  const { recado, enviando, enviar } = useEnvio(() => {});
  return (
    <div className="flex shrink-0 items-center gap-2">
      <p aria-live="polite" className="text-xs text-suave">
        {feito}
      </p>
      <Recado texto={recado} />
      <button
        type="button"
        disabled={enviando}
        title="Roda as automações com os dados de agora"
        className={botao}
        onClick={() => {
          setFeito("");
          enviar(async () => {
            const r = await rodarAgora();
            // barbearia real não envia sozinha: só prepara
            const enviadas = demo ? `Enviadas: ${r.enviadas} · para` : "Para";
            setFeito(`${enviadas} revisar: ${r.paraRevisar} · encerradas: ${r.encerradas}`);
            return r;
          });
        }}
      >
        {enviando ? "Rodando…" : "Rodar agora"}
      </button>
    </div>
  );
}
