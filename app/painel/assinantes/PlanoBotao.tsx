"use client";

import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import type { Plano, Servico } from "@/lib/tipos";
import { botao, botaoEscuro, campo, Dialogo, Recado, rotulo, useEnvio } from "../agenda/Dialogo";
import { salvarPlano } from "./acoes";

type Props = { plano?: Plano; servicos: Servico[]; texto?: string };

/** Sem `plano`: o cartão de criar, escrito com `texto`. */
export function PlanoBotao(props: Props) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      {props.plano ? (
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label={`Editar o plano ${props.plano.nome}`}
          className={botao}
          onClick={() => setAberto(true)}
        >
          Editar
        </button>
      ) : (
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setAberto(true)}
          className="flex cursor-pointer items-center justify-center gap-1.5 rounded-[14px] border border-dashed border-line p-3.5 font-semibold text-suave hover:bg-card"
        >
          <Plus aria-hidden className="size-4" />
          {props.texto ?? "Novo plano"}
        </button>
      )}
      {aberto && <Formulario {...props} aoFechar={() => setAberto(false)} />}
    </>
  );
}

function Formulario({ plano, servicos, aoFechar }: Props & { aoFechar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const fechar = () => dialogo.current?.close();
  const { recado, enviando, enviar } = useEnvio(fechar);
  const [tipo, setTipo] = useState<Plano["tipo"]>(plano?.tipo ?? "cortes");

  return (
    <Dialogo ref={dialogo} titulo={plano ? "Editar plano" : "Novo plano"} aoFechar={aoFechar}>
      {/* onSubmit, e não action: a recusa não pode limpar o que foi digitado */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          enviar(() =>
            salvarPlano({
              id: plano?.id,
              nome: String(form.get("nome")),
              preco: Number(form.get("preco")),
              tipo,
              cortesMes: tipo === "cortes" ? Number(form.get("cortes")) : null,
              servicoIds: form.getAll("servico").map(String),
            }),
          );
        }}
        className="grid gap-3"
      >
        <label className={rotulo}>
          Nome
          <input name="nome" required maxLength={60} autoComplete="off" defaultValue={plano?.nome} className={campo} />
        </label>
        <label className={rotulo}>
          Preço por mês (R$)
          <input type="number" name="preco" required min="0.01" max="99999" step="0.01" defaultValue={plano?.preco} className={campo} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className={rotulo}>
            Tipo
            <select value={tipo} onChange={(e) => setTipo(e.target.value as Plano["tipo"])} className={campo}>
              <option value="cortes">Número de cortes</option>
              <option value="livre">À vontade</option>
            </select>
          </label>
          {tipo === "cortes" && (
            <label className={rotulo}>
              Cortes por mês
              <input type="number" name="cortes" required min="1" max="31" step="1" defaultValue={plano?.cortesMes ?? 4} className={campo} />
            </label>
          )}
        </div>
        <fieldset>
          <legend className={rotulo}>Serviços incluídos</legend>
          <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1">
            {servicos.map((s) => (
              <label key={s.id} className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  name="servico"
                  value={s.id}
                  defaultChecked={plano?.servicoIds.includes(s.id)}
                  className="size-4 shrink-0 cursor-pointer accent-text"
                />
                <span className="truncate">{s.nome}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <Recado texto={recado} />
          <div className="mt-1 flex justify-end gap-2">
            <button type="button" className={botao} onClick={fechar}>
              Fechar
            </button>
            <button type="submit" disabled={enviando} className={botaoEscuro}>
              {enviando ? "Salvando…" : "Salvar plano"}
            </button>
          </div>
        </div>
      </form>
    </Dialogo>
  );
}
