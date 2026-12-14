"use client";

import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import { brl } from "@/lib/horarios";
import { addMeses } from "@/lib/relogio";
import { mascaraWhatsapp } from "@/lib/rotulos";
import type { ClienteAchado } from "@/lib/servidor/painel-agenda";
import type { Plano } from "@/lib/tipos";
import { botao, botaoEscuro, campo, Dialogo, Recado, rotulo, useEnvio } from "../agenda/Dialogo";
import { Busca } from "../agenda/Encaixar";
import { novaAssinatura } from "./acoes";

type Props = { planos: Plano[]; hoje: string };

export function NovaAssinatura(props: Props) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" className={botaoEscuro} onClick={() => setAberto(true)}>
        <Plus aria-hidden className="size-3.5" />
        Nova assinatura
      </button>
      {aberto && <Formulario {...props} aoFechar={() => setAberto(false)} />}
    </>
  );
}

function Formulario({ planos, hoje, aoFechar }: Props & { aoFechar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const fechar = () => dialogo.current?.close();
  const { recado, enviando, enviar } = useEnvio(fechar);
  const [cliente, setCliente] = useState<ClienteAchado | null>(null);

  return (
    <Dialogo ref={dialogo} titulo="Nova assinatura" aoFechar={aoFechar}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          enviar(() =>
            novaAssinatura({
              clienteId: cliente?.id ?? "",
              planoId: String(form.get("plano")),
              inicio: String(form.get("inicio")),
            }),
          );
        }}
        className="grid gap-3"
      >
        {cliente ? (
          <p className="flex items-center gap-2 rounded-[10px] bg-bg px-2.5 py-2">
            <span className="min-w-0 flex-1 truncate">
              <b>{cliente.nome}</b> · {mascaraWhatsapp(cliente.whatsapp)}
            </span>
            <button type="button" className="cursor-pointer text-xs font-semibold underline" onClick={() => setCliente(null)}>
              Trocar
            </button>
          </p>
        ) : (
          <Busca aoEscolher={setCliente} />
        )}
        <label className={rotulo}>
          Plano
          <select name="plano" required defaultValue="" className={campo}>
            <option value="" disabled>
              Escolha o plano
            </option>
            {planos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome} · {brl(p.preco)}/mês
              </option>
            ))}
          </select>
        </label>
        <label className={rotulo}>
          Começa em
          <input type="date" name="inicio" required min={addMeses(hoje, -12)} max={hoje} defaultValue={hoje} className={campo} />
        </label>
        <div>
          <Recado texto={recado} />
          <div className="mt-1 flex justify-end gap-2">
            <button type="button" className={botao} onClick={fechar}>
              Fechar
            </button>
            <button type="submit" disabled={enviando || !cliente} className={botaoEscuro}>
              {enviando ? "Salvando…" : "Assinar"}
            </button>
          </div>
        </div>
      </form>
    </Dialogo>
  );
}
