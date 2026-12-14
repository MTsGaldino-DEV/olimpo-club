"use client"; // o celular do cliente: as mensagens dele à direita, as da barbearia à esquerda

import { SendHorizontal } from "lucide-react";
import { useState } from "react";
import { mascaraWhatsapp, quando } from "@/lib/rotulos";
import type { Mensagem } from "@/lib/servidor/conversas";
import { Recado, useEnvio } from "../agenda/Dialogo";
import { enviarComoCliente } from "../conversas/acoes";

type Props = { barbearia: string; whatsapp: string; nome: string | null; mensagens: Mensagem[]; temMais: boolean; hoje: string };

export function Simulador({ barbearia, whatsapp, nome, mensagens, temMais, hoje }: Props) {
  const [texto, setTexto] = useState("");
  const { recado, enviando, enviar } = useEnvio(() => setTexto(""));

  return (
    <div className="flex h-full max-h-[720px] w-[370px] flex-col overflow-hidden rounded-[36px] border-[10px] border-text bg-[#efe7de]">
      <header className="bg-[#1f5f55] px-4 py-3 text-white">
        <h2 className="truncate text-sm font-bold">{barbearia}</h2>
        <p className="truncate text-[11px]">
          Celular de {nome ?? "número novo"} · {mascaraWhatsapp(whatsapp)}
        </p>
      </header>

      <div className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto">
        <ol aria-label="Mensagens" className="flex flex-col gap-1.5 p-3">
          {temMais && <li className="text-center text-[11px] text-suave">Só as mensagens mais recentes aparecem aqui.</li>}
          {mensagens.map((m) => (
            <li
              key={m.id}
              className={`max-w-[85%] rounded-xl px-2.5 py-1.5 shadow-sm ${m.autor === "cliente" ? "self-end rounded-tr-[3px] bg-[#d9fdd3]" : "self-start rounded-tl-[3px] bg-card"}`}
            >
              <p className="whitespace-pre-wrap break-words">{m.texto}</p>
              <p className="text-right text-[10px] text-suave">{quando(m.em.slice(0, 10), m.em.slice(11), hoje)}</p>
            </li>
          ))}
        </ol>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          enviar(() => enviarComoCliente({ whatsapp, texto }));
        }}
        className="px-2.5 pb-3 pt-1"
      >
        <div className="flex items-center gap-2">
          <input
            aria-label="Mensagem do cliente"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            required
            maxLength={1000}
            autoComplete="off"
            placeholder="Mensagem"
            className="min-w-0 flex-1 rounded-full bg-card px-4 py-2 text-[13px]"
          />
          <button
            type="submit"
            disabled={enviando}
            aria-label="Enviar"
            className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full bg-[#1f5f55] text-white disabled:cursor-wait disabled:opacity-60"
          >
            <SendHorizontal aria-hidden className="size-4" />
          </button>
        </div>
        <Recado texto={recado} />
      </form>
    </div>
  );
}
