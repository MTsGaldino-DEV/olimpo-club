"use client";

import { useState } from "react";
import { hhmm } from "@/lib/horarios";
import type { Expediente } from "@/lib/tipos";
import { botaoEscuro, campo, Recado, useEnvio } from "../agenda/Dialogo";
import { salvarExpediente } from "./acoes";

const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const HORARIOS = Array.from({ length: 49 }, (_, i) => i * 30);
const hora = `${campo} mt-0! w-auto! disabled:opacity-40`;

export function ExpedienteForm({ expediente }: { expediente: Expediente }) {
  const [abertos, setAbertos] = useState(() => DIAS.map((_, d) => !!expediente[d]));
  const [salvo, setSalvo] = useState(false);
  const { recado, enviando, enviar } = useEnvio(() => setSalvo(true));

  return (
    <form
      onChange={() => setSalvo(false)}
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const semana: Expediente = Object.fromEntries(
          abertos.map((aberto, d) => [d, aberto ? [Number(form.get(`abre-${d}`)), Number(form.get(`fecha-${d}`))] : null]),
        );
        enviar(() => salvarExpediente(semana));
      }}
    >
      <ul className="grid gap-1.5">
        {DIAS.map((dia, d) => (
          <li key={dia} className="flex items-center gap-2">
            <label className="flex w-28 cursor-pointer items-center gap-1.5 font-semibold">
              <input
                type="checkbox"
                checked={abertos[d]}
                onChange={(e) => setAbertos(abertos.map((a, i) => (i === d ? e.target.checked : a)))}
                className="size-4 cursor-pointer accent-text"
              />
              {dia}
            </label>
            {(["abre", "fecha"] as const).map((ponta, i) => (
              <select
                key={ponta}
                name={`${ponta}-${d}`}
                aria-label={`${dia}: ${ponta}`}
                disabled={!abertos[d]}
                defaultValue={expediente[d]?.[i] ?? [540, 1140][i]}
                className={hora}
              >
                {HORARIOS.map((min) => (
                  <option key={min} value={min}>
                    {hhmm(min)}
                  </option>
                ))}
              </select>
            ))}
            {!abertos[d] && <span className="text-suave">Fechado</span>}
          </li>
        ))}
      </ul>
      <Recado texto={recado} />
      <div className="mt-3 flex items-center gap-2.5">
        <button type="submit" disabled={enviando} className={botaoEscuro}>
          {enviando ? "Salvando…" : "Salvar expediente"}
        </button>
        <p role="status" className="font-semibold text-[#1b7a52]">
          {salvo ? "Salvo" : ""}
        </p>
      </div>
    </form>
  );
}
