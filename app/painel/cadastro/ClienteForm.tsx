"use client"; // dados do cliente: o mesmo formulário cria (no diálogo) e edita (na ficha)

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { addDias } from "@/lib/horarios";
import { AUTOMACOES_NOMES, mascaraWhatsapp } from "@/lib/rotulos";
import type { FichaCadastro } from "@/lib/servidor/painel-cadastro";
import { botao, botaoEscuro, campo, Dialogo, Recado, rotulo, useEnvio } from "../agenda/Dialogo";
import { salvarCliente } from "./acoes";

type Cliente = Pick<FichaCadastro, "id" | "nome" | "whatsapp" | "nascimento" | "lembretes" | "naoChamar">;
const marcar = "size-4 shrink-0 cursor-pointer accent-text";

/** `aoSalvar` recebe o id do cliente gravado. */
export function ClienteForm({ cliente: c, hoje, aoSalvar }: { cliente?: Cliente; hoje: string; aoSalvar?: (id: string) => void }) {
  const [salvo, setSalvo] = useState(false);
  const { recado, enviando, enviar } = useEnvio(() => setSalvo(true));

  return (
    // onSubmit, e não action: a recusa não pode limpar o que foi digitado
    <form
      onChange={() => setSalvo(false)}
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        enviar(async () => {
          const r = await salvarCliente({
            id: c?.id,
            nome: String(form.get("nome")),
            whatsapp: String(form.get("whatsapp")),
            nascimento: String(form.get("nascimento")),
            lembretes: form.has("lembretes"),
            naoChamar: form.getAll("naoChamar").map(String),
          });
          if (r.ok) aoSalvar?.(r.id!);
          return r;
        });
      }}
    >
      {/* a chave refaz os campos quando o banco muda */}
      <div key={JSON.stringify(c && [c.nome, c.whatsapp, c.nascimento, c.lembretes, c.naoChamar])} className="grid gap-3">
        <label className={rotulo}>
          Nome
          <input name="nome" required minLength={2} maxLength={60} autoComplete="off" defaultValue={c?.nome} className={campo} />
        </label>
        <label className={rotulo}>
          WhatsApp
          <input
            type="tel"
            name="whatsapp"
            required
            autoComplete="off"
            placeholder="(33) 9 9999-9999"
            defaultValue={mascaraWhatsapp(c?.whatsapp ?? "")}
            onChange={(e) => (e.target.value = mascaraWhatsapp(e.target.value))}
            className={campo}
          />
        </label>
        <label className={rotulo}>
          Nascimento (opcional)
          <input type="date" name="nascimento" min="1900-01-01" max={addDias(hoje, -1)} defaultValue={c?.nascimento ?? ""} className={campo} />
        </label>
        <label className="flex cursor-pointer items-center gap-1.5">
          <input type="checkbox" name="lembretes" defaultChecked={c?.lembretes ?? true} className={marcar} />
          Receber lembretes do horário
        </label>
        <fieldset>
          <legend className={rotulo}>Não chamar (mensagens que o cliente não quer)</legend>
          <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1">
            {Object.entries(AUTOMACOES_NOMES).map(([tipo, nome]) => (
              <label key={tipo} className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  name="naoChamar"
                  value={tipo}
                  defaultChecked={c?.naoChamar.some((t) => t === tipo)}
                  className={marcar}
                />
                {nome}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <Recado texto={recado} />
      <div className="mt-3 flex items-center justify-end gap-2.5">
        <p role="status" className="font-semibold text-[#1b7a52]">
          {salvo ? "Salvo" : ""}
        </p>
        <button type="submit" disabled={enviando} className={botaoEscuro}>
          {enviando ? "Salvando…" : "Salvar"}
        </button>
      </div>
    </form>
  );
}

export function NovoCliente({ hoje }: { hoje: string }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" className={botaoEscuro} onClick={() => setAberto(true)}>
        <Plus aria-hidden className="size-3.5" />
        Novo cliente
      </button>
      {aberto && <Novo hoje={hoje} aoFechar={() => setAberto(false)} />}
    </>
  );
}

function Novo({ hoje, aoFechar }: { hoje: string; aoFechar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  return (
    <Dialogo ref={dialogo} titulo="Novo cliente" aoFechar={aoFechar}>
      <ClienteForm hoje={hoje} aoSalvar={(id) => router.push(`/painel/cadastro/${id}`)} />
      <button type="button" className={`${botao} mt-2`} onClick={() => dialogo.current?.close()}>
        Fechar
      </button>
    </Dialogo>
  );
}
