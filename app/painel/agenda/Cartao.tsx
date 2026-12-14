"use client"; // clicar no cartão abre o detalhe

import { useRef, useState, type CSSProperties } from "react";
import { ORIGENS, SITUACOES, type Agendamento } from "@/lib/agenda";
import { brl } from "@/lib/horarios";
import { diaCurto, mascaraWhatsapp } from "@/lib/rotulos";
import type { Barbeiro } from "@/lib/tipos";
import { cancelarNoPainel, marcarFalta } from "./acoes";
import { botao, Confirmacao, Dados, Dialogo, Recado, useEnvio } from "./Dialogo";

type Props = { agendamento: Agendamento; barbeiro: Barbeiro };

/** Um horário na grade, na cor do barbeiro. `style` traz a posição; `passou`: já dá para marcar falta. */
export function Cartao({ agendamento: a, barbeiro, passou, style }: Props & { passou: boolean; style: CSSProperties }) {
  const [aberto, setAberto] = useState(false);
  const etiquetas = [
    a.origem === "encaixe" && "Encaixe",
    a.origem === "agente" && "Agente",
    a.usouPlano && "Plano",
    a.status === "faltou" && "Faltou",
  ].filter((e) => e !== false);
  const hora = a.inicio.slice(11);
  const servicos = a.servicos.join(" + ");

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setAberto(true)}
        // em faixa estreita o texto corta: o resumo inteiro aparece ao passar o mouse
        title={[a.cliente, `${hora}–${a.fim.slice(11)}`, servicos, barbeiro.nome, ...etiquetas].join(" · ")}
        className="absolute flex cursor-pointer flex-col items-stretch justify-start overflow-hidden rounded-lg border border-l-[3px] px-1 text-left text-[10px] leading-[11px]"
        style={{ ...style, borderColor: barbeiro.cor, background: `color-mix(in srgb, ${barbeiro.cor} 14%, white)` }}
      >
        <b className="block truncate text-[11px]">{a.cliente}</b>
        <span className="block truncate text-suave">{hora}</span>
        <span className="block truncate text-suave">{servicos}</span>
        {etiquetas.length > 0 && (
          <span className="flex flex-wrap gap-0.5">
            {etiquetas.map((e) => (
              <span key={e} className="rounded bg-card px-0.5 text-[9px] font-bold text-suave">
                {e}
              </span>
            ))}
          </span>
        )}
      </button>
      {aberto && <Detalhe agendamento={a} barbeiro={barbeiro} passou={passou} aoFechar={() => setAberto(false)} />}
    </>
  );
}

const ACOES = {
  cancelar: { pergunta: "Cancelar este horário?", sim: "Sim, cancelar", executar: cancelarNoPainel },
  falta: { pergunta: "Marcar que o cliente faltou?", sim: "Sim, marcar falta", executar: marcarFalta },
};

function Detalhe({ agendamento: a, barbeiro, passou, aoFechar }: Props & { passou: boolean; aoFechar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const fechar = () => dialogo.current?.close();
  const { recado, enviando, enviar } = useEnvio(fechar);
  const [confirmando, setConfirmando] = useState<keyof typeof ACOES | null>(null);
  const linhas: [string, string][] = [
    ["WhatsApp", mascaraWhatsapp(a.whatsapp)],
    ["Quando", `${diaCurto(a.inicio.slice(0, 10))} · ${a.inicio.slice(11)}–${a.fim.slice(11)}`],
    ["Barbeiro", barbeiro.nome],
    ["Serviços", a.servicos.join(" + ")],
    ["Total", `${brl(a.total)}${a.usouPlano ? " (plano)" : ""}`],
    ["Origem", ORIGENS[a.origem]],
    ["Situação", SITUACOES[a.status]],
  ];

  return (
    <Dialogo ref={dialogo} titulo={a.cliente} aoFechar={aoFechar}>
      <Dados linhas={linhas} />
      <Recado texto={recado} />
      {confirmando ? (
        <Confirmacao
          {...ACOES[confirmando]}
          enviando={enviando}
          aoVoltar={() => setConfirmando(null)}
          aoConfirmar={() => enviar(() => ACOES[confirmando].executar(a.id))}
        />
      ) : (
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={`${botao} mr-auto`} onClick={fechar}>
            Fechar
          </button>
          {a.status === "marcado" && (
            <>
              {passou && (
                <button type="button" className={botao} onClick={() => setConfirmando("falta")}>
                  Marcar falta
                </button>
              )}
              <button type="button" className={`${botao} text-red`} onClick={() => setConfirmando("cancelar")}>
                Cancelar
              </button>
            </>
          )}
        </div>
      )}
    </Dialogo>
  );
}
