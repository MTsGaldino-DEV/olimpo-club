"use client";

import { useState, useTransition } from "react";
import { acaoReiniciar, acaoSimularDia } from "./acoes-demo";

const botao = "cursor-pointer rounded-[10px] border border-line bg-card px-3 py-1.5 text-xs font-semibold disabled:cursor-wait disabled:opacity-60";
const escuro = `${botao} border-text! bg-text! text-white`;

/** `hoje` já vem escrito ("seg 14/12"); `deslocamento` é quantos dias a demo está à frente. */
export function BarraDemo({ hoje, deslocamento }: { hoje: string; deslocamento: number }) {
  const [confirmando, setConfirmando] = useState(false);
  const [ocupado, iniciar] = useTransition();

  return (
    <div className="ml-auto flex items-center gap-2">
      {confirmando ? (
        <>
          <p role="alert" className="mr-1 font-semibold">
            Apagar o que foi feito e voltar aos dados de exemplo?
          </p>
          <button
            type="button"
            disabled={ocupado}
            className={escuro}
            onClick={() =>
              iniciar(async () => {
                await acaoReiniciar();
                setConfirmando(false);
              })
            }
          >
            {ocupado ? "Reiniciando..." : "Sim, reiniciar"}
          </button>
          <button type="button" disabled={ocupado} className={botao} autoFocus onClick={() => setConfirmando(false)}>
            Cancelar
          </button>
        </>
      ) : (
        <>
          <p className="mr-1" aria-live="polite">
            Hoje na demo: <b>{hoje}</b>
            {deslocamento > 0 && (
              <span className="ml-1.5 text-[#5b6272]">
                +{deslocamento} {deslocamento === 1 ? "dia" : "dias"}
              </span>
            )}
          </p>
          <button type="button" disabled={ocupado} className={escuro} onClick={() => iniciar(() => acaoSimularDia())}>
            {ocupado ? "Simulando..." : "Simular próximo dia"}
          </button>
          <button type="button" disabled={ocupado} className={botao} onClick={() => setConfirmando(true)}>
            Reiniciar demonstração
          </button>
        </>
      )}
    </div>
  );
}
