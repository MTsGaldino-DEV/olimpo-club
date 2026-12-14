"use client";

import { useState } from "react";
import { botaoEscuro, campo, Recado, rotulo, useEnvio } from "../painel/agenda/Dialogo";
import { criar } from "./acoes";
import { SenhaProvisoria } from "./SenhaProvisoria";

export function NovaBarbearia() {
  const [criada, setCriada] = useState<{ email: string; senha: string } | null>(null);
  const { recado, enviando, enviar } = useEnvio(() => {});

  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const formulario = e.currentTarget;
          const form = new FormData(formulario);
          const [nome, slug, email, cidade] = ["nome", "slug", "email", "cidade"].map((c) => String(form.get(c)));
          setCriada(null);
          enviar(async () => {
            const r = await criar({ nome, slug, email, cidade });
            if (r.ok) {
              setCriada({ email, senha: r.senha });
              formulario.reset();
            }
            return r;
          });
        }}
        className="grid grid-cols-2 gap-3"
      >
        <label className={rotulo}>
          Nome
          <input name="nome" required maxLength={60} autoComplete="off" className={campo} />
        </label>
        <label className={rotulo}>
          Endereço (em branco, sai do nome)
          <input
            name="slug"
            pattern="[a-z0-9\-]{3,40}"
            title="De 3 a 40 letras minúsculas, números ou hífens"
            maxLength={40}
            autoComplete="off"
            className={campo}
          />
        </label>
        <label className={rotulo}>
          E-mail do dono
          <input type="email" name="email" required maxLength={254} autoComplete="off" className={campo} />
        </label>
        <label className={rotulo}>
          Cidade
          <input name="cidade" maxLength={60} autoComplete="off" className={campo} />
        </label>
        <div className="col-span-2 flex justify-end">
          <button type="submit" disabled={enviando} className={botaoEscuro}>
            {enviando ? "Criando…" : "Criar barbearia"}
          </button>
        </div>
      </form>
      <Recado texto={recado} />
      {criada && (
        <div role="status" className="mt-3 border-t border-line pt-3">
          <p className="mb-1.5">Barbearia criada. Acesso: {criada.email}</p>
          <SenhaProvisoria senha={criada.senha} />
        </div>
      )}
    </>
  );
}
