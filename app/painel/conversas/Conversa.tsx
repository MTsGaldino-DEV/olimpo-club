"use client";

import { SendHorizontal } from "lucide-react";
import { useState } from "react";
import { FORA_DA_JANELA } from "@/lib/mensagens";
import { mascaraWhatsapp, quando } from "@/lib/rotulos";
import type { ConversaAberta, Estado, Mensagem } from "@/lib/servidor/conversas";
import { botao, botaoEscuro, campo, Recado, useEnvio } from "../agenda/Dialogo";
import { mover, responder } from "./acoes";

const ESTADOS: Record<Estado, [string, string]> = {
  agente: ["Com o agente", "bg-[#eef2ff] text-[#3c5fd6]"],
  dono: ["Com você", "bg-[#e9f8f1] text-[#1b7a52]"],
  precisa_voce: ["Precisa de você", "bg-[#fdecec] text-[#c23a3e]"],
  fechada: ["Fechada", "bg-[#f0f1f4] text-suave"],
};

const AUTOR: Record<Mensagem["autor"], string> = { cliente: "", barbearia: "você", agente: "agente", automacao: "modelo" };

export function Conversa({ conversa: c, hoje }: { conversa: ConversaAberta; hoje: string }) {
  const [texto, setTexto] = useState("");
  const envio = useEnvio(() => setTexto(""));
  const acao = useEnvio(() => {});
  const [estado, cor] = ESTADOS[c.estado];
  const botaoDe = (para: "agente" | "dono" | "fechada", rotulo: string, classe: string) =>
    c.estado !== para && (
      <button type="button" disabled={acao.enviando} className={classe} onClick={() => acao.enviar(() => mover(c.id, para))}>
        {rotulo}
      </button>
    );

  return (
    <section aria-label="Conversa" className="flex min-w-0 flex-1 flex-col">
      <header className="flex items-center gap-2.5 border-b border-line bg-card px-4 py-2.5">
        <div className="min-w-0">
          <h2 className="truncate font-bold">{c.nome ?? "Número sem cadastro"}</h2>
          <p className="text-[11.5px] text-suave">{mascaraWhatsapp(c.whatsapp)}</p>
        </div>
        <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${cor}`}>{estado}</span>
        <div className="ml-auto flex gap-2">
          {botaoDe("dono", "Assumir conversa", botaoEscuro)}
          {botaoDe("agente", "Devolver ao agente", botao)}
          {botaoDe("fechada", "Fechar", botao)}
        </div>
      </header>
      {c.estado === "precisa_voce" && c.motivo && <p className="bg-[#fdecec] px-4 py-1.5 text-xs font-semibold text-[#c23a3e]">{c.motivo}</p>}
      <div className="px-4">
        <Recado texto={acao.recado} />
      </div>

      {/* coluna invertida: a rolagem já abre na última mensagem */}
      <div className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto">
        <ol aria-label="Mensagens" className="flex flex-col gap-2 p-4">
          {c.temMais && <li className="text-center text-[11px] text-suave">Só as mensagens mais recentes aparecem aqui.</li>}
          {c.mensagens.map((m) => (
            <li
              key={m.id}
              className={`max-w-[70%] rounded-[14px] border px-3 py-2 ${m.autor === "cliente" ? "self-start rounded-bl-[3px] border-line bg-card" : "self-end rounded-br-[3px] border-[#cfd9fb] bg-[#eef2ff]"}`}
            >
              <p className="whitespace-pre-wrap break-words">{m.texto}</p>
              <p className="mt-0.5 flex items-center justify-end gap-1.5 text-[10.5px] text-suave">
                {AUTOR[m.autor] && <span className="rounded bg-card px-1.5 font-bold">{AUTOR[m.autor]}</span>}
                {quando(m.em.slice(0, 10), m.em.slice(11), hoje)}
              </p>
            </li>
          ))}
          {c.mensagens.length === 0 && <li className="text-center text-suave">Sem mensagens.</li>}
        </ol>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          envio.enviar(() => responder({ conversaId: c.id, texto }));
        }}
        className="border-t border-line bg-card px-4 py-3"
      >
        <div className="flex items-end gap-2">
          <input
            aria-label="Resposta"
            aria-describedby={c.janela ? undefined : "janela"}
            disabled={!c.janela}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            required
            maxLength={1000}
            autoComplete="off"
            placeholder="Escreva uma resposta"
            className={`${campo} mt-0! disabled:bg-bg`}
          />
          <button type="submit" disabled={!c.janela || envio.enviando} className={botaoEscuro}>
            <SendHorizontal aria-hidden className="size-3.5" />
            Enviar
          </button>
        </div>
        {!c.janela && (
          <p id="janela" className="mt-1.5 text-xs text-suave">
            {FORA_DA_JANELA}
          </p>
        )}
        <Recado texto={envio.recado} />
      </form>
    </section>
  );
}
