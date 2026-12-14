"use client"; // clicar no bloqueio abre o detalhe

import { useRef, useState, type CSSProperties } from "react";
import type { Bloqueio } from "@/lib/agenda";
import { diaCurto } from "@/lib/rotulos";
import { removerBloqueio } from "./acoes";
import { botao, Confirmacao, Dados, Dialogo, Recado, useEnvio } from "./Dialogo";

type Props = { bloqueio: Bloqueio; barbeiro: string };

/** Um bloqueio na grade. `style` traz a posição; `barbeiro` é o nome, ou "Todos". */
export function Bloqueado({ bloqueio: b, barbeiro, style }: Props & { style: CSSProperties }) {
  const [aberto, setAberto] = useState(false);
  const resumo = `${b.motivo || "Bloqueado"} · ${b.inicio.slice(11)}–${b.fim.slice(11)}`;

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`Bloqueio: ${resumo}`}
        title={resumo}
        onClick={() => setAberto(true)}
        className="absolute flex cursor-pointer flex-col items-stretch justify-start overflow-hidden rounded-lg border border-dashed border-suave/40 bg-line px-1.5 py-0.5 text-left text-[10.5px] font-semibold text-suave"
        style={style}
      >
        <span className="block truncate">{b.motivo || "Bloqueado"}</span>
      </button>
      {aberto && <Detalhe bloqueio={b} barbeiro={barbeiro} aoFechar={() => setAberto(false)} />}
    </>
  );
}

function Detalhe({ bloqueio: b, barbeiro, aoFechar }: Props & { aoFechar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const fechar = () => dialogo.current?.close();
  const { recado, enviando, enviar } = useEnvio(fechar);
  const [confirmando, setConfirmando] = useState(false);
  const [de, ate] = [b.inicio.slice(0, 10), b.fim.slice(0, 10)];

  return (
    <Dialogo ref={dialogo} titulo="Bloqueio" aoFechar={aoFechar}>
      <Dados
        linhas={[
          ["Barbeiro", barbeiro],
          ["Dia", diaCurto(de)],
          ["Das", b.inicio.slice(11)],
          ["Até", de === ate ? b.fim.slice(11) : `${diaCurto(ate)} ${b.fim.slice(11)}`],
          ["Motivo", b.motivo || "Sem motivo"],
        ]}
      />
      <Recado texto={recado} />
      {confirmando ? (
        <Confirmacao
          pergunta="Remover este bloqueio?"
          sim="Sim, remover"
          enviando={enviando}
          aoVoltar={() => setConfirmando(false)}
          aoConfirmar={() => enviar(() => removerBloqueio(b.id))}
        />
      ) : (
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={`${botao} mr-auto`} onClick={fechar}>
            Fechar
          </button>
          <button type="button" className={`${botao} text-red`} onClick={() => setConfirmando(true)}>
            Remover bloqueio
          </button>
        </div>
      )}
    </Dialogo>
  );
}
