"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { useFormStatus } from "react-dom";
import { entrar } from "./acoes";

// text-base: abaixo de 16px o iPhone aproxima a tela ao focar o campo
const campo = "mt-1 block w-full rounded-xl border border-line bg-card px-3.5 py-3 text-base";

export function Formulario() {
  const [visivel, setVisivel] = useState(false);
  const Olho = visivel ? EyeOff : Eye;
  return (
    <form action={entrar} className="space-y-4 text-sm font-semibold">
      <label className="block">
        E-mail
        <input name="email" type="email" autoComplete="username" required className={campo} />
      </label>
      <div>
        <label htmlFor="senha">Senha</label>
        <div className="relative">
          <input
            id="senha"
            name="senha"
            type={visivel ? "text" : "password"}
            autoComplete="current-password"
            autoCapitalize="none"
            spellCheck={false}
            required
            className={`${campo} pr-14`}
          />
          <button
            type="button"
            aria-label={visivel ? "Ocultar senha" : "Mostrar senha"}
            aria-controls="senha"
            onClick={() => setVisivel(!visivel)}
            className="absolute inset-y-0 right-0 grid w-12 cursor-pointer place-items-center rounded-xl text-suave"
          >
            <Olho aria-hidden className="size-5" />
          </button>
        </div>
      </div>
      <Enviar />
    </form>
  );
}

function Enviar() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="min-h-12 w-full cursor-pointer rounded-xl bg-brand px-4 py-3 text-base disabled:cursor-wait disabled:opacity-60"
    >
      {pending ? "Entrando…" : "Entrar"}
    </button>
  );
}
