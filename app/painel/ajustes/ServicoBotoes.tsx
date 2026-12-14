"use client";

import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import { brl } from "@/lib/horarios";
import { duracao } from "@/lib/rotulos";
import { somar } from "@/lib/servicos";
import type { Servico } from "@/lib/tipos";
import { botao, botaoEscuro, campo, Confirmacao, Dados, Dialogo, Recado, rotulo, useEnvio } from "../agenda/Dialogo";
import { arquivarServico, salvarServico } from "./acoes";

/** `simples`: os avulsos, que um combo pode juntar. */
type Props = { servico?: Servico; combo: boolean; simples: Servico[] };

export function ServicoBotao(props: Props) {
  const [aberto, setAberto] = useState(false);
  const { servico, combo } = props;
  const nomeNovo = combo ? "Novo combo" : "Novo serviço";
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={servico ? `Editar ${servico.nome}` : undefined}
        className={botao}
        onClick={() => setAberto(true)}
      >
        {!servico && <Plus aria-hidden className="size-3.5" />}
        {servico ? "Editar" : nomeNovo}
      </button>
      {aberto && <Formulario {...props} titulo={servico ? `Editar ${combo ? "combo" : "serviço"}` : nomeNovo} aoFechar={() => setAberto(false)} />}
    </>
  );
}

function Formulario({ servico, combo, simples, titulo, aoFechar }: Props & { titulo: string; aoFechar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const fechar = () => dialogo.current?.close();
  const { recado, enviando, enviar } = useEnvio(fechar);
  const [itens, setItens] = useState(servico?.itens ?? []);
  const avulso = somar(itens, simples);
  const grupos = [...new Set(simples.map((s) => s.tipo))];

  return (
    <Dialogo ref={dialogo} titulo={titulo} aoFechar={aoFechar}>
      {/* onSubmit, e não action: a recusa não pode limpar o que foi digitado */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          enviar(() =>
            salvarServico({
              id: servico?.id,
              nome: String(form.get("nome")),
              tipo: combo ? (servico?.tipo ?? "Combo") : String(form.get("tipo")),
              preco: Number(form.get("preco")),
              min: Number(form.get("min")),
              itens: combo ? itens : null,
            }),
          );
        }}
        className="grid gap-3"
      >
        <label className={rotulo}>
          Nome
          <input name="nome" required maxLength={60} autoComplete="off" defaultValue={servico?.nome} className={campo} />
        </label>
        {combo ? (
          <fieldset>
            <legend className={rotulo}>Serviços do combo (2 ou mais)</legend>
            <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1">
              {simples.map((s) => (
                <label key={s.id} className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={itens.includes(s.id)}
                    onChange={(e) => setItens(e.target.checked ? [...itens, s.id] : itens.filter((i) => i !== s.id))}
                    className="size-4 shrink-0 cursor-pointer accent-text"
                  />
                  <span className="truncate">{s.nome}</span>
                </label>
              ))}
            </div>
            {itens.length > 0 && (
              <p className="mt-1.5 text-[11.5px] text-suave">
                Avulsos: {brl(avulso.preco)} · {duracao(avulso.min)}
              </p>
            )}
          </fieldset>
        ) : (
          <label className={rotulo}>
            Grupo
            <input name="tipo" required maxLength={40} list="grupos" autoComplete="off" defaultValue={servico?.tipo} className={campo} />
            <datalist id="grupos">
              {grupos.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
          </label>
        )}
        <div className="grid grid-cols-2 gap-3">
          <label className={rotulo}>
            Preço (R$)
            <input type="number" name="preco" required min="0.01" max="99999" step="0.01" defaultValue={servico?.preco} className={campo} />
          </label>
          <label className={rotulo}>
            Duração (minutos)
            <input type="number" name="min" required min="15" max="480" step="15" defaultValue={servico?.min} className={campo} />
          </label>
        </div>
        <div>
          <Recado texto={recado} />
          <div className="mt-1 flex justify-end gap-2">
            <button type="button" className={botao} onClick={fechar}>
              Fechar
            </button>
            <button type="submit" disabled={enviando} className={botaoEscuro}>
              {enviando ? "Salvando…" : "Salvar"}
            </button>
          </div>
        </div>
      </form>
    </Dialogo>
  );
}

export function ArquivarBotao({ servico }: { servico: Servico }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`Arquivar ${servico.nome}`}
        className={`${botao} text-red`}
        onClick={() => setAberto(true)}
      >
        Arquivar
      </button>
      {aberto && <Arquivar servico={servico} aoFechar={() => setAberto(false)} />}
    </>
  );
}

function Arquivar({ servico, aoFechar }: { servico: Servico; aoFechar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const fechar = () => dialogo.current?.close();
  const { recado, enviando, enviar } = useEnvio(fechar);
  return (
    <Dialogo ref={dialogo} titulo="Arquivar" aoFechar={aoFechar}>
      <Dados
        linhas={[
          [servico.itens ? "Combo" : "Serviço", servico.nome],
          ["Preço", brl(servico.preco)],
        ]}
      />
      <p className="mt-3 text-suave">Sai da lista de agendamento. Os horários já marcados continuam.</p>
      <Recado texto={recado} />
      <Confirmacao
        pergunta="Arquivar?"
        sim="Sim, arquivar"
        enviando={enviando}
        aoVoltar={fechar}
        aoConfirmar={() => enviar(() => arquivarServico(servico.id))}
      />
    </Dialogo>
  );
}
