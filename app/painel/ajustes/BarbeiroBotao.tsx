"use client";

import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import type { BarbeiroAjuste } from "@/lib/servidor/painel-ajustes";
import { botao, botaoEscuro, campo, Dialogo, Recado, rotulo, useEnvio } from "../agenda/Dialogo";
import { salvarBarbeiro } from "./acoes";

export function BarbeiroBotao({ barbeiro }: { barbeiro?: BarbeiroAjuste }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={barbeiro ? `Editar ${barbeiro.nome}` : undefined}
        className={botao}
        onClick={() => setAberto(true)}
      >
        {!barbeiro && <Plus aria-hidden className="size-3.5" />}
        {barbeiro ? "Editar" : "Novo barbeiro"}
      </button>
      {aberto && <Formulario barbeiro={barbeiro} aoFechar={() => setAberto(false)} />}
    </>
  );
}

function Formulario({ barbeiro, aoFechar }: { barbeiro?: BarbeiroAjuste; aoFechar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const fechar = () => dialogo.current?.close();
  const { recado, enviando, enviar } = useEnvio(fechar);

  return (
    <Dialogo ref={dialogo} titulo={barbeiro ? "Editar barbeiro" : "Novo barbeiro"} aoFechar={aoFechar}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          enviar(() =>
            salvarBarbeiro({
              id: barbeiro?.id,
              nome: String(form.get("nome")),
              cor: String(form.get("cor")),
              ativo: form.has("ativo"),
            }),
          );
        }}
        className="grid gap-3"
      >
        <label className={rotulo}>
          Nome
          <input name="nome" required maxLength={40} autoComplete="off" defaultValue={barbeiro?.nome} className={campo} />
        </label>
        <label className={rotulo}>
          Cor na agenda
          <input type="color" name="cor" defaultValue={barbeiro?.cor ?? "#4f7cf3"} className="mt-1 block h-9 w-20 cursor-pointer" />
        </label>
        <label className="flex cursor-pointer items-center gap-1.5 font-semibold">
          <input type="checkbox" name="ativo" defaultChecked={barbeiro?.ativo ?? true} className="size-4 cursor-pointer accent-text" />
          Ativo (aparece na agenda e no agendamento)
        </label>
        <div>
          <Recado texto={recado} />
          <div className="mt-1 flex justify-end gap-2">
            <button type="button" className={botao} onClick={fechar}>
              Fechar
            </button>
            <button type="submit" disabled={enviando} className={botaoEscuro}>
              {enviando ? "Salvando…" : "Salvar"}
            </button>
          </div>
        </div>
      </form>
    </Dialogo>
  );
}
