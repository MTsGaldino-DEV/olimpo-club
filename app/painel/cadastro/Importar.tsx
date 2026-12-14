"use client"; // o CSV vai para o servidor como arquivo; a leitura é lá

import { Upload } from "lucide-react";
import { useRef, useState } from "react";
import { ARQUIVO_GRANDE, MAX_BYTES, MAX_LINHAS } from "@/lib/importar";
import { botao, botaoEscuro, campo, Dialogo, Recado, rotulo, useEnvio } from "../agenda/Dialogo";
import { importar } from "./acoes";

const MOSTRAR = 20;

export function Importar() {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" className={botao} onClick={() => setAberto(true)}>
        <Upload aria-hidden className="size-3.5" />
        Importar CSV
      </button>
      {aberto && <Formulario aoFechar={() => setAberto(false)} />}
    </>
  );
}

function Formulario({ aoFechar }: { aoFechar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const { recado, enviando, enviar } = useEnvio(() => {});
  const [resultado, setResultado] = useState<Awaited<ReturnType<typeof importar>> | null>(null);
  const invalidos = resultado?.invalidos ?? [];

  return (
    <Dialogo ref={dialogo} titulo="Importar clientes" aoFechar={aoFechar}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          setResultado(null);
          enviar(async () => {
            // o Next derruba um envio grande demais sem explicar: confere antes de mandar
            if ((form.get("arquivo") as File).size > MAX_BYTES) return { ok: false, mensagem: ARQUIVO_GRANDE };
            const r = await importar(form);
            if (r.ok) setResultado(r);
            return r;
          });
        }}
        className="grid gap-3"
      >
        <p className="text-suave">
          Arquivo CSV com as colunas nome, whatsapp e, se tiver, nascimento (dd/mm/aaaa). Até {MAX_LINHAS} linhas e 1 MB.
          Quem já está no cadastro não muda.
        </p>
        <label className={rotulo}>
          Arquivo
          <input type="file" name="arquivo" required accept=".csv,text/csv" onChange={() => setResultado(null)} className={campo} />
        </label>
        <Recado texto={recado} />
        <div role="status" className="empty:hidden">
          {resultado && (
            <>
              <p className="font-semibold text-[#1b7a52]">
                Novos: {resultado.novos} · já existiam: {resultado.jaExistiam} · linhas com problema: {invalidos.length}
              </p>
              {invalidos.length > 0 && (
                <ul className="mt-1 text-[11.5px] text-suave">
                  {invalidos.slice(0, MOSTRAR).map((i) => (
                    <li key={i.linha}>
                      Linha {i.linha}: {i.motivo}
                    </li>
                  ))}
                  {invalidos.length > MOSTRAR && <li>E mais {invalidos.length - MOSTRAR}.</li>}
                </ul>
              )}
            </>
          )}
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className={botao} onClick={() => dialogo.current?.close()}>
            Fechar
          </button>
          <button type="submit" disabled={enviando} className={botaoEscuro}>
            {enviando ? "Importando…" : "Importar"}
          </button>
        </div>
      </form>
    </Dialogo>
  );
}
