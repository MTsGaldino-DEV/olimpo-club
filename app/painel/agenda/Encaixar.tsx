"use client";

import { Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { addDias } from "@/lib/horarios";
import { duracao, mascaraWhatsapp } from "@/lib/rotulos";
import type { ClienteAchado } from "@/lib/servidor/painel-agenda";
import { alternar, somar } from "@/lib/servicos";
import type { Barbeiro, Servico } from "@/lib/tipos";
import { buscarClientes, encaixar } from "./acoes";
import { botao, botaoEscuro, campo, Dialogo, Recado, rotulo, useEnvio } from "./Dialogo";

type Props = { barbeiros: Barbeiro[]; servicos: Servico[]; dia: string; hoje: string };

const ligacao = "cursor-pointer text-xs font-semibold underline";

export function Encaixar(props: Props) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" className={botaoEscuro} onClick={() => setAberto(true)}>
        <Plus aria-hidden className="size-3.5" />
        Encaixar cliente
      </button>
      {aberto && <Formulario {...props} aoFechar={() => setAberto(false)} />}
    </>
  );
}

function Formulario({ barbeiros, servicos, dia, hoje, aoFechar }: Props & { aoFechar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const fechar = () => dialogo.current?.close();
  const { recado, enviando, enviar } = useEnvio(fechar);
  const [cliente, setCliente] = useState<ClienteAchado | null>(null);
  const [novo, setNovo] = useState(false);
  const [whatsapp, setWhatsapp] = useState("");
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const ultimoDia = addDias(hoje, 60);

  return (
    <Dialogo ref={dialogo} titulo="Encaixar cliente" aoFechar={aoFechar}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const valor = (nome: string) => String(form.get(nome) ?? "");
          enviar(() =>
            encaixar({
              clienteId: cliente?.id,
              novo: novo ? { nome: valor("nome"), whatsapp } : undefined,
              barbeiroId: valor("barbeiro"),
              inicio: `${valor("dia")}T${valor("hora")}`,
              servicoIds: selecionados,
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
            <button type="button" className={ligacao} onClick={() => setCliente(null)}>
              Trocar
            </button>
          </p>
        ) : novo ? (
          <div className="grid gap-2">
            <label className={rotulo}>
              Nome
              <input name="nome" required maxLength={60} autoComplete="off" className={campo} />
            </label>
            <label className={rotulo}>
              WhatsApp
              <input
                type="tel"
                required
                autoComplete="off"
                placeholder="(33) 9 9999-9999"
                value={whatsapp}
                onChange={(e) => setWhatsapp(mascaraWhatsapp(e.target.value))}
                className={campo}
              />
            </label>
            <button type="button" className={`${ligacao} justify-self-start`} onClick={() => setNovo(false)}>
              Buscar cliente cadastrado
            </button>
          </div>
        ) : (
          <Busca aoEscolher={setCliente} aoCadastrar={() => setNovo(true)} />
        )}

        <label className={rotulo}>
          Barbeiro
          <select name="barbeiro" required defaultValue="" className={campo}>
            <option value="" disabled>
              Escolha o barbeiro
            </option>
            {barbeiros.map((b) => (
              <option key={b.id} value={b.id}>
                {b.nome}
              </option>
            ))}
          </select>
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className={rotulo}>
            Dia
            <input type="date" name="dia" required min={hoje} max={ultimoDia} defaultValue={dia < ultimoDia ? dia : ultimoDia} className={campo} />
          </label>
          <label className={rotulo}>
            Hora
            {/* step 60: encaixe vale em qualquer minuto */}
            <input type="time" name="hora" required step="60" className={campo} />
          </label>
        </div>

        <fieldset>
          <legend className={rotulo}>Serviços</legend>
          <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1">
            {servicos.map((s) => (
              <label key={s.id} className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={selecionados.includes(s.id)}
                  onChange={() => setSelecionados(alternar(selecionados, s.id, servicos))}
                  className="size-4 shrink-0 cursor-pointer accent-text"
                />
                <span className="truncate">{s.nome}</span>
              </label>
            ))}
          </div>
          {selecionados.length > 0 && <p className="mt-1 text-xs text-suave">Duração: {duracao(somar(selecionados, servicos).min)}</p>}
        </fieldset>

        <div>
          <Recado texto={recado} />
          <div className="mt-1 flex justify-end gap-2">
            <button type="button" className={botao} onClick={fechar}>
              Fechar
            </button>
            <button type="submit" disabled={enviando} className={botaoEscuro}>
              {enviando ? "Encaixando…" : "Encaixar"}
            </button>
          </div>
        </div>
      </form>
    </Dialogo>
  );
}

/** Busca de cliente cadastrado. Sem `aoCadastrar`, não oferece "Cliente novo". */
export function Busca({ aoEscolher, aoCadastrar }: { aoEscolher: (c: ClienteAchado) => void; aoCadastrar?: () => void }) {
  const [texto, setTexto] = useState("");
  const [resposta, setResposta] = useState<{ texto: string; clientes: ClienteAchado[] | null } | null>(null);
  const curto = texto.trim().length < 2;

  useEffect(() => {
    if (curto) return;
    let vale = true;
    const espera = setTimeout(async () => {
      const clientes = await buscarClientes(texto).catch(() => null);
      if (vale) setResposta({ texto, clientes });
    }, 250);
    return () => {
      vale = false;
      clearTimeout(espera);
    };
  }, [texto, curto]);

  // resposta de um texto anterior não vale
  const atual = !curto && resposta?.texto === texto ? resposta : null;
  const aviso = !atual ? "" : !atual.clientes ? "Não deu para buscar. Tente de novo." : !atual.clientes.length && "Nenhum cliente encontrado.";

  return (
    <div>
      <label className={rotulo}>
        Cliente
        <input
          type="search"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          // Enter na busca não envia o encaixe
          onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
          placeholder="Nome ou WhatsApp"
          autoComplete="off"
          className={campo}
        />
      </label>
      <p role="status" className="mt-1 text-xs text-suave empty:hidden">
        {aviso}
      </p>
      {atual?.clientes && atual.clientes.length > 0 && (
        <ul aria-label="Clientes encontrados" className="mt-1 max-h-40 overflow-y-auto rounded-[10px] border border-line">
          {atual.clientes.map((c) => (
            <li key={c.id} className="border-t border-line first:border-t-0">
              <button type="button" onClick={() => aoEscolher(c)} className="flex w-full cursor-pointer justify-between gap-2 px-2.5 py-1.5 text-left hover:bg-bg">
                <span className="truncate font-semibold">{c.nome}</span>
                <span className="shrink-0 text-suave">{mascaraWhatsapp(c.whatsapp)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {aoCadastrar && (
        <button type="button" className={`${ligacao} mt-1.5`} onClick={aoCadastrar}>
          Cliente novo
        </button>
      )}
    </div>
  );
}
