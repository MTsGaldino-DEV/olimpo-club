"use client";

import { Ban } from "lucide-react";
import { useRef, useState } from "react";
import type { Barbeiro } from "@/lib/tipos";
import { bloquear } from "./acoes";
import { botao, botaoEscuro, campo, Dialogo, Recado, rotulo, useEnvio } from "./Dialogo";

type Props = { barbeiros: Barbeiro[]; dia: string; hoje: string };

export function Bloquear(props: Props) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" className={botao} onClick={() => setAberto(true)}>
        <Ban aria-hidden className="size-3.5" />
        Bloquear
      </button>
      {aberto && <Formulario {...props} aoFechar={() => setAberto(false)} />}
    </>
  );
}

function Formulario({ barbeiros, dia, hoje, aoFechar }: Props & { aoFechar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const fechar = () => dialogo.current?.close();
  const { recado, enviando, enviar } = useEnvio(fechar);

  return (
    <Dialogo ref={dialogo} titulo="Bloquear horário" aoFechar={aoFechar}>
      {/* onSubmit, e não action: a recusa não pode limpar o que foi digitado */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const valor = (nome: string) => String(form.get(nome) ?? "");
          enviar(() =>
            bloquear({
              barbeiroId: valor("barbeiro") || null,
              dia: valor("dia"),
              de: valor("de"),
              ate: valor("ate"),
              motivo: valor("motivo"),
            }),
          );
        }}
        className="grid gap-3"
      >
        <label className={rotulo}>
          Barbeiro
          <select name="barbeiro" className={campo}>
            <option value="">Todos os barbeiros</option>
            {barbeiros.map((b) => (
              <option key={b.id} value={b.id}>
                {b.nome}
              </option>
            ))}
          </select>
        </label>
        <label className={rotulo}>
          Dia
          <input type="date" name="dia" required min={hoje} max="2100-12-31" defaultValue={dia} className={campo} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className={rotulo}>
            Das
            <input type="time" name="de" required className={campo} />
          </label>
          <label className={rotulo}>
            Até
            <input type="time" name="ate" required className={campo} />
          </label>
        </div>
        <label className={rotulo}>
          Motivo (opcional)
          <input name="motivo" maxLength={60} placeholder="Almoço, médico…" className={campo} />
        </label>
        <div>
          <Recado texto={recado} />
          <div className="mt-1 flex justify-end gap-2">
            <button type="button" className={botao} onClick={fechar}>
              Fechar
            </button>
            <button type="submit" disabled={enviando} className={botaoEscuro}>
              {enviando ? "Bloqueando…" : "Bloquear"}
            </button>
          </div>
        </div>
      </form>
    </Dialogo>
  );
}
