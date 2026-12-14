"use client"; // <dialog> nativo: prende o foco, fecha com Esc e devolve o foco a quem abriu

import { useEffect, useId, useState, useTransition, type ReactNode, type RefObject } from "react";

export const botao =
  "flex cursor-pointer items-center gap-1.5 rounded-[10px] border border-line bg-card px-3 py-1.5 text-xs font-semibold disabled:cursor-wait disabled:opacity-60";
export const botaoEscuro = `${botao} border-text! bg-text! text-white`;
export const rotulo = "block text-[11.5px] font-semibold text-suave";
export const campo = "mt-1 block w-full rounded-[10px] border border-line bg-card px-2.5 py-1.5 text-[13px] font-medium text-text";

/** Abre ao ser montado. Para fechar, `ref.current?.close()`: assim o foco volta para quem abriu. */
export function Dialogo({
  ref,
  titulo,
  aoFechar,
  children,
}: {
  ref: RefObject<HTMLDialogElement | null>;
  titulo: string;
  aoFechar: () => void;
  children: ReactNode;
}) {
  const id = useId();
  useEffect(() => ref.current?.showModal(), [ref]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onClose={aoFechar}
      className="m-auto max-h-[85dvh] w-[420px] overflow-y-auto rounded-[14px] border border-line bg-card p-4 text-left text-[13px] leading-normal text-text backdrop:bg-text/40"
    >
      <h2 id={id} className="mb-3 font-display text-base font-extrabold">
        {titulo}
      </h2>
      {children}
    </dialog>
  );
}

const FALHA = "Não deu para salvar. Tente de novo.";

/** Pares rótulo e valor do detalhe. */
export const Dados = ({ linhas }: { linhas: [string, string][] }) => (
  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
    {linhas.map(([nome, valor]) => (
      <div key={nome} className="contents">
        <dt className="text-suave">{nome}</dt>
        <dd className="font-semibold">{valor}</dd>
      </div>
    ))}
  </dl>
);

/** Envia uma ação; a recusa (ou a falha) fica em `recado`, o sucesso chama `aoDarCerto`. */
export function useEnvio(aoDarCerto: () => void) {
  const [recado, setRecado] = useState("");
  const [enviando, iniciar] = useTransition();
  const enviar = (acao: () => Promise<{ ok: boolean; mensagem?: string }>) =>
    iniciar(async () => {
      setRecado("");
      try {
        const r = await acao();
        if (r.ok) aoDarCerto();
        else setRecado(r.mensagem ?? FALHA);
      } catch {
        setRecado(FALHA);
      }
    });
  return { recado, enviando, enviar };
}

/** Segundo clique das ações que não têm volta. O foco começa no "Voltar". */
export function Confirmacao({
  pergunta,
  sim,
  enviando,
  aoVoltar,
  aoConfirmar,
}: {
  pergunta: string;
  sim: string;
  enviando: boolean;
  aoVoltar: () => void;
  aoConfirmar: () => void;
}) {
  return (
    <div role="group" aria-label="Confirmar" className="mt-4 flex items-center justify-end gap-2">
      <p className="mr-auto font-semibold">{pergunta}</p>
      <button type="button" autoFocus disabled={enviando} className={botao} onClick={aoVoltar}>
        Voltar
      </button>
      <button type="button" disabled={enviando} className={botaoEscuro} onClick={aoConfirmar}>
        {enviando ? "Salvando…" : sim}
      </button>
    </div>
  );
}

export const Recado = ({ texto }: { texto: string }) => (
  <p role="alert" className="mt-3 font-semibold text-red empty:hidden">
    {texto}
  </p>
);
