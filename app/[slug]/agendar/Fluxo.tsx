"use client";

import Link from "next/link";
import { useState } from "react";
import { folgaApos } from "@/lib/horarios";
import { diaCurto } from "@/lib/rotulos";
import { somar } from "@/lib/servicos";
import type { Barbeiro, Expediente, Ocupado, Servico } from "@/lib/tipos";
import { Topo } from "../Topo";
import { Calendario } from "./Calendario";
import { EscolherBarbeiro } from "./EscolherBarbeiro";
import { Horarios } from "./Horarios";
import { Servicos } from "./Servicos";
import { Titulo } from "./Titulo";

type Passo = "barbeiro" | "dia" | "hora" | "servicos" | "dados";

const migalha = "rounded-full bg-ink-3 px-2.5 py-1.5 text-[11px]";

export function Fluxo({
  barbearia,
  barbeiros,
  servicos,
  ocupacao,
  agora,
  remarcar,
}: {
  barbearia: { slug: string; nome: string; logoSvg: string; expediente: Expediente };
  barbeiros: Barbeiro[];
  servicos: Servico[];
  ocupacao: Ocupado[];
  agora: string;
  remarcar?: { agendamentoId: string; whatsapp: string; servicoIds: string[]; barbeiroId: string };
}) {
  // ponytail: os passos não entram no histórico do navegador; "Voltar" é o da tela.
  const [passo, setPasso] = useState<Passo>("barbeiro");
  // undefined: ainda não escolheu (nenhum cartão destacado ao abrir)
  const [escolhido, setEscolhido] = useState(remarcar?.barbeiroId);
  const barbeiroId = escolhido ?? "qualquer";
  const [dia, setDia] = useState("");
  const [hora, setHora] = useState("");
  const [selecionados, setSelecionados] = useState<string[]>(
    () => remarcar?.servicoIds.filter((id) => servicos.some((s) => s.id === id)) ?? [],
  );

  const { expediente, slug } = barbearia;
  const ids = barbeiros.map((b) => b.id).filter((id) => barbeiroId === "qualquer" || id === barbeiroId);
  const nomeBarbeiro = barbeiros.find((b) => b.id === barbeiroId)?.nome ?? "Qualquer um";
  /** Maior tempo corrido livre a partir da hora, entre os barbeiros em jogo. */
  const folgaEm = (h: string) => Math.max(0, ...ids.map((id) => folgaApos(expediente, ocupacao, id, dia, h)));

  function escolherHora(h: string) {
    // a escolha anterior de serviços só fica se couber no horário novo
    if (somar(selecionados, servicos).min > folgaEm(h)) setSelecionados([]);
    setHora(h);
    setPasso("servicos");
  }

  const voltar: Record<Exclude<Passo, "barbeiro">, Passo> = { dia: "barbeiro", hora: "dia", servicos: "hora", dados: "servicos" };
  const classeVoltar = "mt-4 self-start py-1 text-xs text-mute";

  return (
    <main className="flex flex-1 flex-col scheme-dark">
      <div className="flex flex-1 flex-col px-4 pt-[18px] pb-6">
        <Topo nome={barbearia.nome} logoSvg={barbearia.logoSvg} />
        {passo === "barbeiro" ? (
          <Link href={`/${slug}`} className={classeVoltar}>
            ← Voltar
          </Link>
        ) : (
          <button type="button" onClick={() => setPasso(voltar[passo])} className={classeVoltar}>
            ← Voltar
          </button>
        )}

        {(passo === "dia" || passo === "hora") && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            <span className={migalha}>
              <span className="mr-1 text-mute">com</span>
              {nomeBarbeiro}
            </span>
            {passo === "hora" && (
              <button type="button" onClick={() => setPasso("dia")} className={migalha} aria-label={`Trocar o dia: ${diaCurto(dia)}`}>
                {diaCurto(dia)} ✎
              </button>
            )}
          </div>
        )}

        {passo === "barbeiro" && (
          <EscolherBarbeiro
            barbeiros={barbeiros}
            expediente={expediente}
            ocupacao={ocupacao}
            agora={agora}
            escolhido={escolhido}
            onEscolher={(id) => {
              setEscolhido(id);
              setPasso("dia");
            }}
          />
        )}
        {passo === "dia" && (
          <Calendario
            expediente={expediente}
            ocupacao={ocupacao}
            barbeiroIds={ids}
            agora={agora}
            escolhido={dia}
            onEscolher={(d) => {
              setDia(d);
              setHora("");
              setPasso("hora");
            }}
          />
        )}
        {passo === "hora" && (
          <Horarios
            expediente={expediente}
            ocupacao={ocupacao}
            barbeiroIds={ids}
            agora={agora}
            dia={dia}
            escolhida={hora}
            onEscolher={escolherHora}
            onOutroDia={() => setPasso("dia")}
          />
        )}
        {passo === "servicos" && (
          <Servicos
            servicos={servicos}
            selecionados={selecionados}
            onMudar={setSelecionados}
            dia={dia}
            hora={hora}
            barbeiro={nomeBarbeiro}
            folga={folgaEm(hora)}
            onContinuar={() => setPasso("dados")}
          />
        )}
        {/* a Tarefa 13 troca este trecho pelo cadastro e a confirmação */}
        {passo === "dados" && (
          <>
            <Titulo>
              Seus <em className="text-accent not-italic">dados</em>
            </Titulo>
            <p className="mt-1.5 text-[12.5px] text-mute">O cadastro e a confirmação ainda não estão disponíveis.</p>
          </>
        )}
      </div>
    </main>
  );
}
