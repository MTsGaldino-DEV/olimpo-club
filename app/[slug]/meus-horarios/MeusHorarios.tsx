"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { brl } from "@/lib/horarios";
import { CONFERIR_PLANO } from "@/lib/plano";
import { diaCurto, mascaraWhatsapp, whatsappCompleto } from "@/lib/rotulos";
import { Titulo } from "../agendar/Titulo";
import { Topo } from "../Topo";

type Horario = { id: string; inicio: string; barbeiro: string; servicos: string[]; total: number; conferir?: boolean };

const botao = "grid h-11 flex-1 place-items-center rounded-xl border border-white/10 text-sm font-semibold disabled:opacity-35";

export function MeusHorarios({
  slug,
  nome,
  logoSvg,
  whatsappInicial,
  demo,
}: {
  slug: string;
  nome: string;
  logoSvg: string;
  whatsappInicial: string;
  demo: boolean;
}) {
  const [whatsapp, setWhatsapp] = useState(() => mascaraWhatsapp(whatsappInicial));
  const numero = whatsappCompleto(whatsapp);
  const [resposta, setResposta] = useState<{ numero: string; horarios: Horario[] | null } | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [confirmando, setConfirmando] = useState(""); // id esperando o "sim" do cancelamento
  const [cancelando, setCancelando] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    if (!numero) return;
    const controle = new AbortController();
    fetch(`/api/${slug}/agendamentos?w=${numero}`, { signal: controle.signal })
      .then(async (r) => (r.ok ? ((await r.json()) as Horario[]) : null))
      .catch(() => null)
      .then((horarios) => {
        if (!controle.signal.aborted) setResposta({ numero, horarios });
      });
    return () => controle.abort();
  }, [slug, numero, tentativa]);

  // resposta de outro número (ainda digitando) não vale
  const atual = resposta && resposta.numero === numero ? resposta : null;

  async function cancelar(id: string) {
    setCancelando(true);
    setErro("");
    const r = await fetch(`/api/${slug}/agendamentos/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ w: numero, acao: "cancelar" }),
    }).catch(() => null);
    if (r?.ok) {
      setResposta((a) => a && { ...a, horarios: a.horarios?.filter((h) => h.id !== id) ?? null });
    } else {
      const corpo = await r?.json().catch(() => null);
      setErro(corpo?.mensagem ?? "Não deu para cancelar. Tente de novo.");
      setTentativa((t) => t + 1); // a lista pode ter mudado
    }
    setCancelando(false);
    setConfirmando("");
  }

  return (
    <main className="flex flex-1 flex-col px-4 pt-[18px] pb-6 scheme-dark">
      <Topo nome={nome} logoSvg={logoSvg} />
      <Link href={`/${slug}`} className="mt-4 self-start py-1 text-xs text-mute">
        ← Voltar
      </Link>
      <Titulo>
        Meus <em className="text-accent not-italic">horários</em>
      </Titulo>

      <label className="mt-4 block text-[11px] font-semibold text-mute">
        WhatsApp
        <input
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          placeholder="(33) 9 0000-0000"
          value={whatsapp}
          onChange={(e) => {
            setErro("");
            setConfirmando("");
            setWhatsapp(mascaraWhatsapp(e.target.value));
          }}
          className="mt-1.5 block h-11 w-full rounded-xl border border-white/10 bg-ink-2 px-3 text-base font-normal text-paper"
        />
      </label>

      {erro && (
        <p role="alert" className="mt-3 text-xs text-accent">
          {erro}
        </p>
      )}

      <div aria-live="polite">
        {numero && !atual && <p className="mt-4 text-xs text-mute">Buscando…</p>}
        {atual && !atual.horarios && (
          <p className="mt-4 text-xs">
            Não deu para consultar.{" "}
            <button
              type="button"
              className="font-bold text-accent underline"
              onClick={() => {
                setResposta(null);
                setTentativa((t) => t + 1);
              }}
            >
              Tentar de novo
            </button>
          </p>
        )}

        {atual?.horarios?.length === 0 && (
          <div className="mt-8 text-center">
            <p className="text-sm font-bold">Nenhum horário marcado</p>
            {!demo && (
              <p className="mt-1.5 text-xs text-mute">
                Só aparecem aqui os horários marcados neste aparelho. Para os outros, fale com a barbearia.
              </p>
            )}
            <Link
              href={`/${slug}/agendar`}
              className="mt-4 grid h-[52px] place-items-center rounded-2xl bg-accent text-[15px] font-bold text-ink"
            >
              Agendar horário
            </Link>
          </div>
        )}

        {atual?.horarios?.some((h) => h.conferir) && <p className="mt-4 text-xs text-mute">{CONFERIR_PLANO}</p>}

        <ul className="mt-4 grid gap-2.5">
          {atual?.horarios?.map((h) => (
            <li key={h.id} className="rounded-[18px] border border-white/10 bg-ink-2 p-3.5 text-[13px]">
              <p className="font-bold text-accent">
                <span className="inline-block first-letter:uppercase">{diaCurto(h.inicio.slice(0, 10))}</span> às{" "}
                {h.inicio.slice(11)} · {h.barbeiro}
              </p>
              <p className="mt-1 flex justify-between gap-3">
                <span>{h.servicos.join(" + ")}</span>
                <span className="shrink-0 font-bold">{brl(h.total)}</span>
              </p>

              {confirmando === h.id ? (
                <div role="group" aria-label="Confirmar cancelamento" className="mt-3">
                  <p className="mb-2 text-xs">Cancelar este horário?</p>
                  <div className="flex gap-2">
                    <button type="button" autoFocus disabled={cancelando} onClick={() => setConfirmando("")} className={botao}>
                      Manter
                    </button>
                    <button
                      type="button"
                      disabled={cancelando}
                      onClick={() => cancelar(h.id)}
                      className={`${botao} border-accent! text-accent`}
                    >
                      {cancelando ? "Cancelando…" : "Sim, cancelar"}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-3 flex gap-2">
                  <Link href={`/${slug}/agendar?remarcar=${h.id}&w=${numero}`} className={botao}>
                    Remarcar
                  </Link>
                  <button
                    type="button"
                    disabled={cancelando}
                    onClick={() => {
                      setErro("");
                      setConfirmando(h.id);
                    }}
                    className={botao}
                  >
                    Cancelar
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
