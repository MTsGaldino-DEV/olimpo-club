"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { folgaApos } from "@/lib/horarios";
import { diaCurto } from "@/lib/rotulos";
import { somar } from "@/lib/servicos";
import type { Barbeiro, Expediente, Ocupado, Servico } from "@/lib/tipos";
import { Topo } from "../Topo";
import { Cadastro, type DadosCliente, type Marcado } from "./Cadastro";
import { Calendario } from "./Calendario";
import { Confirmado } from "./Confirmado";
import { EscolherBarbeiro } from "./EscolherBarbeiro";
import { Horarios } from "./Horarios";
import { NovoHorario, type Remarcacao } from "./NovoHorario";
import { Servicos } from "./Servicos";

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
  barbearia: { slug: string; nome: string; logoSvg: string; expediente: Expediente; local: string };
  barbeiros: Barbeiro[];
  servicos: Servico[];
  ocupacao: Ocupado[];
  agora: string;
  /** Presente: move esse horário (mesmos serviços e duração) em vez de criar outro. */
  remarcar?: Remarcacao;
}) {
  // ponytail: os passos não entram no histórico do navegador; "Voltar" é o da tela.
  const [passo, setPasso] = useState<Passo>("barbeiro");
  // undefined: ainda não escolheu (nenhum cartão destacado ao abrir)
  const [escolhido, setEscolhido] = useState(remarcar?.barbeiroId);
  // barbeiro que saiu da barbearia não pode deixar o calendário sem dia nenhum
  const barbeiroId = barbeiros.some((b) => b.id === escolhido) ? escolhido! : "qualquer";
  const [dia, setDia] = useState("");
  const [hora, setHora] = useState("");
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);

  const [dados, setDados] = useState<DadosCliente>(() => ({
    whatsapp: "",
    nome: "",
    nascimento: "",
    lembretes: true,
  }));
  const [marcado, setMarcado] = useState<{ agendamento: Marcado; whatsapp: string; servicos: string } | null>(null);
  const [recado, setRecado] = useState(""); // recusa do servidor na hora de confirmar
  const router = useRouter();

  const { expediente, slug } = barbearia;
  const ids = barbeiros.map((b) => b.id).filter((id) => barbeiroId === "qualquer" || id === barbeiroId);
  const nomeBarbeiro = barbeiros.find((b) => b.id === barbeiroId)?.nome ?? "Qualquer um";
  /** Maior tempo corrido livre a partir da hora, entre os barbeiros em jogo. */
  const folgaEm = (h: string) => Math.max(0, ...ids.map((id) => folgaApos(expediente, ocupacao, id, dia, h)));

  function escolherHora(h: string) {
    // a escolha anterior de serviços só fica se couber no horário novo
    if (somar(selecionados, servicos).min > folgaEm(h)) setSelecionados([]);
    setHora(h);
    setRecado("");
    setPasso(remarcar ? "dados" : "servicos");
  }

  function horarioTomado(mensagem: string) {
    setRecado(mensagem);
    setHora("");
    setPasso("hora");
    router.refresh();
  }

  // o refresh trouxe o catálogo sem um serviço escolhido: tira da escolha e volta para a lista
  const existentes = selecionados.filter((id) => servicos.some((s) => s.id === id));
  if (existentes.length < selecionados.length) {
    setSelecionados(existentes);
    if (passo === "dados") setPasso("servicos");
  }

  // a ocupação muda sob os pés (refresh depois de um 409): escolha que não cabe mais volta aos horários
  const semVaga =
    (passo === "servicos" || passo === "dados") &&
    folgaEm(hora) < (remarcar?.min ?? Math.max(1, somar(selecionados, servicos).min));
  const tela: Passo = semVaga ? "hora" : passo;

  const voltar: Record<Exclude<Passo, "barbeiro">, Passo> = {
    dia: "barbeiro",
    hora: "dia",
    servicos: "hora",
    dados: remarcar ? "hora" : "servicos",
  };
  const classeVoltar = "mt-4 self-start py-1 text-xs text-mute";

  if (marcado)
    return (
      <main className="flex flex-1 flex-col scheme-dark">
        <div className="flex flex-1 flex-col px-4">
          <Confirmado
            barbearia={barbearia}
            agendamento={marcado.agendamento}
            // com "qualquer", quem atende é o que o servidor escolheu
            barbeiro={barbeiros.find((b) => b.id === marcado.agendamento.barbeiroId)?.nome ?? nomeBarbeiro}
            servicos={marcado.servicos}
            whatsapp={marcado.whatsapp}
            // ao remarcar não perguntamos sobre lembretes: não prometer
            lembretes={!remarcar && dados.lembretes}
          />
        </div>
      </main>
    );

  return (
    <main className="flex flex-1 flex-col scheme-dark">
      <div className="flex flex-1 flex-col px-4 pt-[18px] pb-6">
        <Topo nome={barbearia.nome} logoSvg={barbearia.logoSvg} />
        {tela === "barbeiro" ? (
          <Link href={remarcar ? `/${slug}/meus-horarios?w=${remarcar.whatsapp}` : `/${slug}`} className={classeVoltar}>
            ← Voltar
          </Link>
        ) : (
          <button
            type="button"
            disabled={enviando}
            onClick={() => {
              setRecado("");
              setPasso(voltar[tela]);
            }}
            className={`${classeVoltar} disabled:opacity-35`}
          >
            ← Voltar
          </button>
        )}

        {remarcar && tela !== "dados" && <p className="mt-2 text-xs text-mute">Remarcando: {remarcar.servicos}</p>}

        {(tela === "dia" || tela === "hora") && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            <span className={migalha}>
              <span className="mr-1 text-mute">com</span>
              {nomeBarbeiro}
            </span>
            {tela === "hora" && (
              <button type="button" onClick={() => setPasso("dia")} className={migalha} aria-label={`Trocar o dia: ${diaCurto(dia)}`}>
                {diaCurto(dia)} ✎
              </button>
            )}
          </div>
        )}

        {/* no passo "dados" o recado fica junto do botão */}
        {tela !== "dados" && recado && (
          <p role="alert" className="mt-3 rounded-xl border border-accent/40 bg-accent/10 px-3 py-2.5 text-xs">
            {recado}
          </p>
        )}

        {tela === "barbeiro" && (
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
        {tela === "dia" && (
          <Calendario
            expediente={expediente}
            ocupacao={ocupacao}
            barbeiroIds={ids}
            agora={agora}
            escolhido={dia}
            onEscolher={(d) => {
              setDia(d);
              setHora("");
              setRecado("");
              setPasso("hora");
            }}
          />
        )}
        {tela === "hora" && (
          <Horarios
            expediente={expediente}
            ocupacao={ocupacao}
            barbeiroIds={ids}
            agora={agora}
            dia={dia}
            escolhida={hora}
            min={remarcar?.min}
            onEscolher={escolherHora}
            onOutroDia={() => setPasso("dia")}
          />
        )}
        {tela === "servicos" && (
          <Servicos
            servicos={servicos}
            selecionados={selecionados}
            onMudar={setSelecionados}
            dia={dia}
            hora={hora}
            barbeiro={nomeBarbeiro}
            folga={folgaEm(hora)}
            onContinuar={() => {
              setRecado("");
              setPasso("dados");
            }}
          />
        )}
        {tela === "dados" && remarcar && (
          <NovoHorario
            slug={slug}
            remarcar={remarcar}
            dia={dia}
            hora={hora}
            barbeiroId={barbeiroId}
            barbeiro={nomeBarbeiro}
            enviando={enviando}
            onEnviando={setEnviando}
            recado={recado}
            onRecado={setRecado}
            onConfirmado={(agendamento) =>
              setMarcado({ agendamento, whatsapp: remarcar.whatsapp, servicos: remarcar.servicos })
            }
            onOcupado={horarioTomado}
          />
        )}
        {tela === "dados" && !remarcar && (
          <Cadastro
            slug={slug}
            servicos={servicos}
            selecionados={selecionados}
            dia={dia}
            hora={hora}
            barbeiroId={barbeiroId}
            barbeiro={nomeBarbeiro}
            hoje={agora.slice(0, 10)}
            dados={dados}
            onMudar={setDados}
            enviando={enviando}
            onEnviando={setEnviando}
            recado={recado}
            onRecado={setRecado}
            onConfirmado={(agendamento, whatsapp, servicos) => setMarcado({ agendamento, whatsapp, servicos })}
            onOcupado={horarioTomado}
          />
        )}
      </div>
    </main>
  );
}
