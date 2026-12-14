"use client";

import { useRef, useState } from "react";
import { botaoEscuro, campo, Recado, rotulo, useEnvio } from "../agenda/Dialogo";
import { mudarSenha } from "./acoes";

export function SenhaForm() {
  const formulario = useRef<HTMLFormElement>(null);
  const [salvo, setSalvo] = useState(false);
  const { recado, enviando, enviar } = useEnvio(() => {
    formulario.current?.reset();
    setSalvo(true);
  });

  return (
    <form
      ref={formulario}
      onInput={() => setSalvo(false)}
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const valor = (nome: string) => String(form.get(nome));
        enviar(() => mudarSenha({ atual: valor("atual"), nova: valor("nova"), confirma: valor("confirma") }));
      }}
    >
      <div className="grid grid-cols-3 gap-3">
        <label className={rotulo}>
          Senha atual
          <input name="atual" type="password" required autoComplete="current-password" className={campo} />
        </label>
        <label className={rotulo}>
          Senha nova (8 ou mais caracteres)
          <input name="nova" type="password" required minLength={8} maxLength={72} autoComplete="new-password" className={campo} />
        </label>
        <label className={rotulo}>
          Repita a senha nova
          <input name="confirma" type="password" required minLength={8} maxLength={72} autoComplete="new-password" className={campo} />
        </label>
      </div>
      <Recado texto={recado} />
      <div className="mt-3 flex items-center gap-2.5">
        <button type="submit" disabled={enviando} className={botaoEscuro}>
          {enviando ? "Salvando…" : "Trocar senha"}
        </button>
        <p role="status" className="font-semibold text-[#1b7a52]">
          {salvo ? "Senha trocada" : ""}
        </p>
      </div>
    </form>
  );
}
