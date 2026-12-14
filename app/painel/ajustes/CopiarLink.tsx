"use client";

import { useRef, useState } from "react";
import { botaoEscuro, campo } from "../agenda/Dialogo";

export function CopiarLink({ link }: { link: string }) {
  const entrada = useRef<HTMLInputElement>(null);
  const [recado, setRecado] = useState("");
  return (
    <>
      <div className="flex items-center gap-2">
        <input ref={entrada} readOnly value={link} aria-label="Link de agendamento" className={`${campo} mt-0! flex-1`} />
        <button
          type="button"
          className={botaoEscuro}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link);
              setRecado("Copiado");
            } catch {
              // sem https fora do localhost o navegador não deixa copiar
              entrada.current?.select();
              setRecado("Não deu para copiar. O link está selecionado: use Ctrl+C.");
            }
          }}
        >
          Copiar
        </button>
      </div>
      <p role="status" className="mt-1.5 font-semibold text-suave empty:hidden">
        {recado}
      </p>
    </>
  );
}
