"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { brl } from "@/lib/horarios";
import { aplicarPlano, CONFERIR_PLANO, detalheDoPlano } from "@/lib/plano";
import { diaCurto, mascaraWhatsapp, whatsappCompleto } from "@/lib/rotulos";
import type { Resultado } from "@/lib/servidor/agendar";
import type { Assinatura, Plano, Servico } from "@/lib/tipos";
import { Titulo } from "./Titulo";

export type DadosCliente = { whatsapp: string; nome: string; nascimento: string; lembretes: boolean };
export type Marcado = Extract<Resultado, { ok: true }>["agendamento"] & { conferir?: boolean };

type Consulta =
  | { conhecido: false; conferir?: boolean }
  | { conhecido: true; nome: string; temNascimento: boolean; plano: Plano | null; assinatura: Assinatura | null; usadosNoCiclo: number };

const SEM_PLANO = { plano: null, assinatura: null, usadosNoCiclo: 0 };
const lista = new Intl.ListFormat("pt-BR");
const rotulo = "mt-3 block text-[11px] font-semibold text-mute";
const campo = "mt-1.5 block h-11 w-full rounded-xl border border-white/10 bg-ink px-3 text-base font-normal text-paper";

export function Cadastro({
  slug,
  servicos,
  selecionados,
  dia,
  hora,
  barbeiroId,
  barbeiro,
  hoje,
  dados,
  onMudar,
  enviando,
  onEnviando,
  recado,
  onRecado,
  onConfirmado,
  onOcupado,
}: {
  slug: string;
  servicos: Servico[];
  selecionados: string[];
  dia: string;
  hora: string;
  barbeiroId: string;
  barbeiro: string;
  hoje: string;
  dados: DadosCliente;
  onMudar: (d: DadosCliente) => void;
  enviando: boolean;
  onEnviando: (enviando: boolean) => void;
  /** Recusa do servidor. Fica no Fluxo porque o refresh pode levar a outro passo. */
  recado: string;
  onRecado: (mensagem: string) => void;
  /** `servicos`: nomes do que foi enviado, "Corte + Barba" */
  onConfirmado: (agendamento: Marcado, whatsapp: string, servicos: string) => void;
  onOcupado: (mensagem: string) => void;
}) {
  const router = useRouter();
  const numero = whatsappCompleto(dados.whatsapp);
  const [resposta, setResposta] = useState<{ numero: string; consulta: Consulta | null } | null>(null);
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    if (!numero) return;
    const controle = new AbortController();
    fetch(`/api/${slug}/cliente?w=${numero}&dia=${dia}`, { signal: controle.signal })
      .then(async (r) => (r.ok ? ((await r.json()) as Consulta) : null))
      .catch(() => null)
      .then((consulta) => {
        if (!controle.signal.aborted) setResposta({ numero, consulta });
      });
    return () => controle.abort();
  }, [slug, numero, dia, tentativa]);

  // resposta de outro número (ainda digitando) não vale
  const atual = resposta && resposta.numero === numero ? resposta : null;
  const consulta = atual?.consulta ?? null;
  const falhou = atual !== null && atual.consulta === null;

  // mesma conta do servidor: plano do ciclo do atendimento, "vencido" pelo hoje da demo
  const preco = aplicarPlano({ selecionados, servicos, hoje, ...(consulta?.conhecido ? consulta : SEM_PLANO) });
  const cheio = aplicarPlano({ selecionados, servicos, hoje, ...SEM_PLANO }).total;
  const novo = consulta?.conhecido === false;
  const pedeNascimento = novo || (consulta?.conhecido === true && !consulta.temNascimento);
  const nascimentoRuim = pedeNascimento && dados.nascimento !== "" && (dados.nascimento < "1900-01-01" || dados.nascimento >= hoje);

  const falta = [
    !numero && "telefone",
    (novo || !numero) && dados.nome.trim().length < 2 && "nome",
    nascimentoRuim && "data de nascimento válida",
  ].filter((f) => f !== false);
  const nomes = selecionados.map((id) => servicos.find((s) => s.id === id)?.nome).join(" + ");
  const botao = enviando
    ? "Confirmando…"
    : falta.length > 0
      ? `Falta ${lista.format(falta)}`
      : falhou
        ? "Telefone não conferido"
        : consulta
          ? `Confirmar · ${brl(preco.total)}`
          : "Conferindo o telefone…";

  async function confirmar() {
    onEnviando(true);
    onRecado("");
    const r = await fetch(`/api/${slug}/agendamentos`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        barbeiroId,
        inicio: `${dia}T${hora}`,
        servicoIds: selecionados,
        whatsapp: numero,
        nome: novo ? dados.nome : undefined,
        nascimento: pedeNascimento && dados.nascimento ? dados.nascimento : undefined,
        lembretes: dados.lembretes,
      }),
    }).catch(() => null);
    const corpo = await r?.json().catch(() => null);
    if (r?.status === 201) return onConfirmado(corpo.agendamento, numero!, nomes);
    onEnviando(false);
    if (r?.status === 409) return onOcupado(corpo.mensagem);
    onRecado(corpo?.mensagem ?? "Não deu para confirmar. Tente de novo.");
    if (r?.status === 400) router.refresh(); // horário que passou, serviço desativado: atualiza a tela
  }

  return (
    <div className="-mx-4 mt-4 -mb-6 flex flex-1 flex-col rounded-t-[26px] border-t border-white/10 bg-ink-2 px-4 pt-3 pb-6">
      <span aria-hidden className="mx-auto h-1 w-10 rounded-full bg-[#3a3a3f]" />
      <Titulo className="mt-3 text-[22px] leading-[1.05] font-extrabold">
        Seus <em className="text-accent not-italic">dados</em>
      </Titulo>

      <div className="mt-2.5 rounded-2xl bg-ink-3 p-3 text-[12.5px]">
        <p className="mb-1 text-xs font-bold text-accent">
          <span className="inline-block first-letter:uppercase">{diaCurto(dia)}</span> às {hora} · {barbeiro}
        </p>
        <p className="flex justify-between gap-3">
          <span>{nomes}</span>
          <span className="shrink-0">{brl(cheio)}</span>
        </p>
      </div>

      <form
        className="flex flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          confirmar();
        }}
      >
        <label className={rotulo}>
          WhatsApp
          <input
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            placeholder="(33) 9 0000-0000"
            value={dados.whatsapp}
            onChange={(e) => {
              onRecado("");
              onMudar({ ...dados, whatsapp: mascaraWhatsapp(e.target.value) });
            }}
            className={`${campo} ${consulta ? "border-ok!" : ""}`}
          />
        </label>

        <div aria-live="polite">
          {consulta?.conhecido && <p className="mt-1.5 text-[11px] text-ok">✓ Bem-vindo de volta, {consulta.nome}</p>}
          {consulta?.conhecido === false && consulta.conferir && <p className="mt-1.5 text-[11px] text-mute">{CONFERIR_PLANO}</p>}
          {consulta?.conhecido && consulta.plano && (
            <p
              className={`mt-2.5 rounded-xl border px-3 py-2.5 text-xs ${preco.aviso ? "border-accent/40 bg-accent/10" : "border-ok/35 bg-ok/10"}`}
            >
              {preco.aviso ?? (
                <>
                  <b className="text-ok">Plano {consulta.plano.nome} ativo</b> ·{" "}
                  {detalheDoPlano(preco, consulta.plano, consulta.usadosNoCiclo, servicos)}
                </>
              )}
            </p>
          )}
          {falhou && (
            <p className="mt-2 text-xs">
              Não deu para consultar o telefone.{" "}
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
        </div>

        {novo && (
          <label className={rotulo}>
            Nome
            <input
              autoComplete="name"
              maxLength={60}
              value={dados.nome}
              onChange={(e) => onMudar({ ...dados, nome: e.target.value })}
              className={campo}
            />
          </label>
        )}
        {pedeNascimento && (
          <label className={rotulo}>
            Data de nascimento
            <input
              type="date"
              autoComplete="bday"
              min="1900-01-01"
              max={hoje}
              value={dados.nascimento}
              onChange={(e) => onMudar({ ...dados, nascimento: e.target.value })}
              className={campo}
            />
          </label>
        )}

        <label className="mt-3 flex items-center gap-2.5 py-1 text-[12.5px]">
          <input
            type="checkbox"
            checked={dados.lembretes}
            onChange={(e) => onMudar({ ...dados, lembretes: e.target.checked })}
            className="size-5 shrink-0 accent-accent"
          />
          Quero lembretes no WhatsApp
        </label>

        {recado && (
          <p role="alert" className="mt-3 text-xs text-accent">
            {recado}
          </p>
        )}
        <button
          type="submit"
          disabled={enviando || falta.length > 0 || !consulta}
          className="mt-3.5 h-[52px] rounded-2xl bg-accent text-[15px] font-bold text-ink disabled:bg-[#3a3a3f] disabled:text-[#88888c]"
        >
          {botao}
        </button>
      </form>
    </div>
  );
}
