"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { brl } from "@/lib/horarios";
import { CONFERIR_PLANO } from "@/lib/plano";
import { diaCurto } from "@/lib/rotulos";
import type { Marcado } from "./Cadastro";
import { Titulo } from "./Titulo";

export type Remarcacao = {
  agendamentoId: string;
  whatsapp: string;
  barbeiroId: string;
  /** "Corte + Barba" */
  servicos: string;
  min: number;
  total: number;
  /** `total` é o de tabela: o do aparelho vem de `GET /agendamentos`. */
  conferir: boolean;
};

/** Último passo ao remarcar: o cliente já é conhecido e os serviços não mudam. */
export function NovoHorario({
  slug,
  remarcar,
  dia,
  hora,
  barbeiroId,
  barbeiro,
  enviando,
  onEnviando,
  recado,
  onRecado,
  onConfirmado,
  onOcupado,
}: {
  slug: string;
  remarcar: Remarcacao;
  dia: string;
  hora: string;
  barbeiroId: string;
  barbeiro: string;
  enviando: boolean;
  onEnviando: (enviando: boolean) => void;
  recado: string;
  onRecado: (mensagem: string) => void;
  onConfirmado: (agendamento: Marcado) => void;
  onOcupado: (mensagem: string) => void;
}) {
  const router = useRouter();
  const [preco, setPreco] = useState<{ total: number; conferir?: boolean }>(remarcar);
  const { agendamentoId, whatsapp, conferir } = remarcar;

  useEffect(() => {
    if (!conferir) return;
    const controle = new AbortController();
    fetch(`/api/${slug}/agendamentos?w=${whatsapp}`, { signal: controle.signal })
      .then(async (r) => (r.ok ? ((await r.json()) as { id: string; total: number; conferir?: boolean }[]) : []))
      .then((horarios) => {
        const este = horarios.find((h) => h.id === agendamentoId);
        if (este) setPreco(este);
      })
      .catch(() => {}); // fica o preço de tabela
    return () => controle.abort();
  }, [slug, agendamentoId, whatsapp, conferir]);

  async function confirmar() {
    onEnviando(true);
    onRecado("");
    const r = await fetch(`/api/${slug}/agendamentos/${remarcar.agendamentoId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ w: remarcar.whatsapp, acao: "remarcar", inicio: `${dia}T${hora}`, barbeiroId }),
    }).catch(() => null);
    const corpo = await r?.json().catch(() => null);
    if (r?.status === 200) return onConfirmado(corpo.agendamento);
    onEnviando(false);
    if (r?.status === 409) return onOcupado(corpo.mensagem);
    onRecado(corpo?.mensagem ?? "Não deu para remarcar. Tente de novo.");
    if (r?.status === 400) router.refresh();
  }

  return (
    <>
      <Titulo>
        Novo <em className="text-accent not-italic">horário</em>
      </Titulo>
      <div className="mt-4 rounded-2xl bg-ink-3 p-3 text-[12.5px]">
        <p className="mb-1 text-xs font-bold text-accent">
          <span className="inline-block first-letter:uppercase">{diaCurto(dia)}</span> às {hora} · {barbeiro}
        </p>
        <p className="flex justify-between gap-3">
          <span>{remarcar.servicos}</span>
          <span className="shrink-0">{brl(preco.total)}</span>
        </p>
      </div>
      {preco.conferir && <p className="mt-2 text-xs text-mute">{CONFERIR_PLANO}</p>}
      {recado && (
        <p role="alert" className="mt-3 text-xs text-accent">
          {recado}
        </p>
      )}
      <button
        type="button"
        disabled={enviando}
        onClick={confirmar}
        className="mt-3.5 h-[52px] rounded-2xl bg-accent text-[15px] font-bold text-ink disabled:bg-[#3a3a3f] disabled:text-[#88888c]"
      >
        {enviando ? "Confirmando…" : "Confirmar novo horário"}
      </button>
    </>
  );
}
