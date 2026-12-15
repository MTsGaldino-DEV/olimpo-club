"use client"; // modo, passos e regras de uma automação

import { Ban, CalendarCheck, CreditCard, MessageCircle, Plus, type LucideIcon } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { addDias } from "@/lib/horarios";
import { CAMPOS, preencher } from "@/lib/mensagens";
import { MAX_PASSOS } from "@/lib/rotulos";
import type { Automacao } from "@/lib/servidor/automacoes";
import type { Modo, Passo, PassoLembrete, TipoAutomacao } from "@/lib/tipos";
import { botao, botaoEscuro, campo, Recado, rotulo, useEnvio } from "../agenda/Dialogo";
import { salvarAutomacao, salvarRetornoDias } from "./acoes";
import { Mimo } from "./Lateral";

const MODOS: [Modo, string, string][] = [
  ["automatico", "Automático", "O sistema manda sozinho. Você só acompanha."],
  ["semi", "Semiautomático", "O sistema prepara a mensagem de cada cliente; você revisa, muda se quiser e envia."],
  ["manual", "Manual", "Só mostra a lista. Você escreve do zero."],
];

type Parada = [Icone: LucideIcon, titulo: string, texto: string];
const AGENDA: Parada = [CalendarCheck, "O cliente agenda", "Sai da sequência e conta como “voltou”."];
const RESPONDE: Parada = [
  MessageCircle,
  "O cliente responde",
  "A sequência pausa, o agente assume a conversa e o cliente vai para “Responderam”.",
];
const parar = (texto: string): Parada => [Ban, "Ele pede para parar", texto];

const PARADAS: Record<TipoAutomacao, Parada[]> = {
  lembrete: [
    [CalendarCheck, "O horário muda ou passa", "Cancelado ou já atendido, não há o que lembrar. Remarcado, o horário novo é lembrado."],
    [MessageCircle, "O cliente responde", "O agente assume a conversa e os lembretes continuam."],
    parar("Nunca mais recebe lembrete."),
  ],
  sumido: [AGENDA, RESPONDE, parar("Nunca mais entra em automação de chamar sumido.")],
  aniversario: [AGENDA, RESPONDE, parar("Nunca mais entra em automação de aniversário.")],
  plano_vencido: [
    [CreditCard, "O plano é pago ou cancelado", "Sai da sequência na hora."],
    AGENDA,
    RESPONDE,
    parar("Nunca mais entra em automação de plano vencido."),
  ],
};

const SEM_RESPOSTA = {
  aniversario: "O cliente sai da sequência e só recebe de novo no próximo aniversário.",
  plano_vencido: "O mesmo vencimento não é cobrado de novo. O próximo vencimento recomeça a sequência.",
};

/** Barbearia real não tem agente nem caixa de entrada: a resposta chega no WhatsApp do dono, e é ele quem para. */
const paradasDaReal = (tipo: TipoAutomacao): Parada[] =>
  PARADAS[tipo].map((p): Parada => {
    const [icone, titulo] = p;
    if (icone === MessageCircle)
      return [icone, titulo, "A resposta chega no seu WhatsApp. A sequência não para sozinha: decida em “Enviar hoje”."];
    if (icone === Ban)
      return [icone, titulo, "Em “Enviar hoje”, use “Pular” para saltar uma mensagem ou “Não chamar mais” para parar de vez."];
    return p;
  });

const caixa = "rounded-[14px] border border-line bg-card p-3.5";

/** Passo em edição. `chave` só identifica o cartão na tela: o servidor não grava. */
type Item = Passo & PassoLembrete & { chave: number };

export function Configuracoes({
  automacao: a,
  exemplo,
  retornoDias,
  hoje,
  demo,
}: {
  automacao: Automacao;
  exemplo: { nome: string; campos: Record<string, string> } | null;
  retornoDias: number;
  hoje: string;
  demo: boolean;
}) {
  const lembrete = a.tipo === "lembrete";
  const [modo, setModo] = useState(a.modo);
  const [passos, setPassos] = useState(() => a.passos.map((p, chave) => ({ ...p, chave }) as Item));
  const [config, setConfig] = useState(a.config);
  const [salvo, setSalvo] = useState(false);
  const { recado, enviando, enviar } = useEnvio(() => setSalvo(true));

  const mudarPassos = (mudar: (lista: Item[]) => Item[]) => {
    setSalvo(false);
    setPassos(mudar);
  };
  const mudarConfig = (mudanca: Automacao["config"]) => {
    setSalvo(false);
    setConfig((c) => ({ ...c, ...mudanca }));
  };
  const adicionar = () =>
    mudarPassos((lista) => {
      const chave = Math.max(-1, ...lista.map((p) => p.chave)) + 1;
      const novo = { chave, nome: "Novo passo", modelo: "", ...(lembrete ? { antesHoras: 1 } : { aposDias: 3, mimo: null }) };
      return [...lista, novo as Item];
    });

  const validade = addDias(hoje, config.validadeDias || 15);
  /** Como a mensagem do passo ficaria para o cliente de exemplo. */
  const previa = (p: Item) =>
    preencher(p.modelo, {
      ...exemplo?.campos,
      validade: `${validade.slice(8)}/${validade.slice(5, 7)}`,
      ...(p.mimo && { mimo: p.mimo }),
      ...(config.comoPagar && { como_pagar: config.comoPagar }),
    });

  const numero = (nome: string, chave: "padraoDias" | "pausaDias" | "validadeDias", min: number, max: number, ajuda?: string) => (
    <Regra nome={nome} ajuda={ajuda}>
      <input
        type="number"
        aria-label={nome}
        required
        min={min}
        max={max}
        value={config[chave] ?? ""}
        onChange={(e) => mudarConfig({ [chave]: e.target.value === "" ? undefined : Number(e.target.value) })}
        className={`${campo} mt-0! w-20!`}
      />
      <span className="text-suave">dias</span>
    </Regra>
  );
  const chaveada = (nome: string, chave: "usarRitmo" | "naoChamarAssinantes", ajuda?: string) => (
    <Regra nome={nome} ajuda={ajuda}>
      <input
        type="checkbox"
        aria-label={nome}
        checked={config[chave] ?? true}
        onChange={(e) => mudarConfig({ [chave]: e.target.checked })}
        className="size-4 cursor-pointer accent-text"
      />
    </Regra>
  );

  return (
    <div className="grid grid-cols-[1.5fr_1fr] items-start gap-3.5">
      {/* onSubmit, e não action: a recusa não pode limpar o que foi digitado */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setSalvo(false);
          enviar(() => salvarAutomacao(a.tipo, { ligada: a.ligada, modo, passos, config }));
        }}
        className="grid gap-3.5"
      >
        <fieldset className={caixa}>
          <legend className="sr-only">Como enviar</legend>
          <p aria-hidden className="font-bold">
            Como enviar
          </p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {MODOS.map(([valor, nome, texto]) => {
              // envio sozinho só na demonstração; o servidor recusa também
              const desligado = valor === "automatico" && !demo;
              return (
                <label
                  key={valor}
                  className={`${desligado ? "cursor-not-allowed opacity-60" : "cursor-pointer"} rounded-[10px] border p-2.5 has-focus-visible:outline-2 has-focus-visible:outline-blue ${modo === valor ? "border-text bg-bg" : "border-line"}`}
                >
                  <input
                    type="radio"
                    name="modo"
                    disabled={desligado}
                    checked={modo === valor}
                    onChange={() => {
                      setSalvo(false);
                      setModo(valor);
                    }}
                    className="sr-only"
                  />
                  <b className="block">{nome}</b>
                  <span className="text-[11.5px] text-suave">
                    {desligado ? "Disponível quando o WhatsApp oficial for ligado" : texto}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <ol aria-label="Passos da sequência" className="grid gap-2.5">
          {passos.map((p, i) => (
            <PassoCartao
              key={p.chave}
              tipo={a.tipo}
              numero={i + 1}
              passo={p}
              previa={previa(p)}
              exemplo={exemplo?.nome}
              aoMudar={(m) => mudarPassos((lista) => lista.map((x) => (x.chave === p.chave ? { ...x, ...m } : x)))}
              aoRemover={passos.length > 1 ? () => mudarPassos((lista) => lista.filter((x) => x.chave !== p.chave)) : undefined}
            />
          ))}
          {a.tipo !== "lembrete" && (
            <li className="rounded-[14px] border border-dashed border-line p-3.5 text-[11.5px] text-suave">
              <b className="block text-[13px] text-text">Sem resposta</b>
              {a.tipo === "sumido"
                ? `O cliente sai da sequência e só volta a ser chamado depois de ${config.pausaDias ?? 60} dias. Ninguém recebe mensagem toda semana.`
                : SEM_RESPOSTA[a.tipo]}
            </li>
          )}
        </ol>
        <button type="button" disabled={passos.length >= MAX_PASSOS} onClick={adicionar} className={`${botao} justify-self-start`}>
          <Plus aria-hidden className="size-3.5" />
          Adicionar passo
        </button>

        <fieldset className={`${caixa} grid gap-2.5`}>
          <legend className="sr-only">Regras</legend>
          <p aria-hidden className="font-bold">
            Regras
          </p>
          {a.tipo === "sumido" && (
            <>
              {numero("Considerar sumido depois de", "padraoDias", 1, 365, "sem vir e sem horário marcado")}
              {chaveada("Usar o ritmo de cada cliente", "usarRitmo", "quem vem a cada 15 dias é chamado antes")}
              {numero("Pausa sem resposta", "pausaDias", 0, 365)}
              {chaveada("Não chamar assinantes", "naoChamarAssinantes")}
            </>
          )}
          {a.tipo === "aniversario" && numero("Validade do presente", "validadeDias", 1, 90)}
          {a.tipo === "plano_vencido" && (
            <label className={rotulo}>
              Como pagar
              <input
                required
                maxLength={200}
                value={config.comoPagar ?? ""}
                onChange={(e) => mudarConfig({ comoPagar: e.target.value })}
                className={campo}
              />
            </label>
          )}
          {lembrete ? (
            <p className="text-suave">Só recebe quem aceitou lembretes.</p>
          ) : (
            <Regra nome="Horário de envio" ajuda="só em dia que a barbearia abre">
              <input
                type="time"
                aria-label="Horário de envio"
                required
                value={config.horarioEnvio ?? "10:00"}
                onChange={(e) => mudarConfig({ horarioEnvio: e.target.value })}
                className={`${campo} mt-0! w-28!`}
              />
            </Regra>
          )}
        </fieldset>

        <div className="flex items-center justify-end gap-3">
          <Recado texto={recado} />
          <p role="status" className="font-semibold text-[#1b7a52] empty:hidden">
            {salvo ? "Configurações salvas." : ""}
          </p>
          <button type="submit" disabled={enviando} className={botaoEscuro}>
            {enviando ? "Salvando…" : "Salvar configurações"}
          </button>
        </div>
      </form>

      <div className="grid gap-3.5">
        <section className={caixa}>
          <h2 className="font-bold">A sequência para quando</h2>
          <ul className="mt-2 grid gap-2.5">
            {(demo ? PARADAS[a.tipo] : paradasDaReal(a.tipo)).map(([Icone, titulo, texto]) => (
              <li key={titulo} className="flex gap-2">
                <Icone aria-hidden className="mt-0.5 size-4 shrink-0 text-suave" />
                <span className="text-[11.5px] text-suave">
                  <b className="block text-[13px] text-text">{titulo}</b>
                  {texto}
                </span>
              </li>
            ))}
          </ul>
        </section>
        <Retorno dias={retornoDias} />
        {a.tipo === "sumido" && (
          <section className={`${caixa} grid gap-2 text-[12px] leading-relaxed`}>
            <h2 className="text-[13px] font-bold">Como funciona o ritmo</h2>
            <p>
              O ritmo é o intervalo médio entre as visitas do cliente. Ele vira sumido quando passa 1,5 vez esse intervalo sem vir e sem
              horário marcado, com mínimo de 21 dias.
            </p>
            <p>Exemplos: quem vem a cada 14 dias vira sumido no dia 21. Quem vem a cada 21 dias, no dia 32. Quem vem a cada 30 dias, no dia 45.</p>
            <p>Com menos de 3 visitas, vale o padrão da barbearia ({config.padraoDias || 30} dias).</p>
          </section>
        )}
      </div>
    </div>
  );
}

/** Vale para a barbearia inteira: salva sozinho, fora do formulário da automação. */
function Retorno({ dias }: { dias: number }) {
  const [valor, setValor] = useState(String(dias));
  const [salvo, setSalvo] = useState(false);
  const { recado, enviando, enviar } = useEnvio(() => setSalvo(true));
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setSalvo(false);
        enviar(() => salvarRetornoDias(Number(valor)));
      }}
      className={caixa}
    >
      <Regra nome="Prazo de retorno" ajuda="vale para todas as automações">
        <input
          type="number"
          aria-label="Prazo de retorno em dias"
          required
          min={1}
          max={30}
          value={valor}
          onChange={(e) => {
            setSalvo(false);
            setValor(e.target.value);
          }}
          className={`${campo} mt-0! w-16!`}
        />
        <span className="text-suave">dias</span>
        <button type="submit" disabled={enviando} className={botao}>
          Salvar
        </button>
      </Regra>
      <p className="mt-1.5 text-[11.5px] text-suave">Quem marca horário até esse prazo depois de uma mensagem conta como retorno.</p>
      <Recado texto={recado} />
      <p role="status" className="mt-1.5 font-semibold text-[#1b7a52] empty:hidden">
        {salvo ? "Prazo salvo." : ""}
      </p>
    </form>
  );
}

const Regra = ({ nome, ajuda, children }: { nome: string; ajuda?: string; children: ReactNode }) => (
  <div className="flex items-center justify-between gap-3">
    <span className="font-semibold">
      {nome}
      {ajuda && <small className="block text-[11px] font-normal text-suave">{ajuda}</small>}
    </span>
    <span className="flex shrink-0 items-center gap-1.5">{children}</span>
  </div>
);

function PassoCartao({
  tipo,
  numero,
  passo: p,
  previa,
  exemplo,
  aoMudar,
  aoRemover,
}: {
  tipo: TipoAutomacao;
  numero: number;
  passo: Item;
  previa: string;
  exemplo?: string;
  aoMudar: (m: Partial<Item>) => void;
  aoRemover?: () => void;
}) {
  const mensagem = useRef<HTMLTextAreaElement>(null);
  const lembrete = tipo === "lembrete";
  const chave = lembrete ? "antesHoras" : "aposDias";
  const prazo = lembrete
    ? "Horas antes do horário"
    : numero > 1
      ? "Dias depois do anterior"
      : tipo === "sumido"
        ? "Dias depois de virar sumido"
        : tipo === "aniversario"
          ? "Dias depois do aniversário"
          : "Dias depois do vencimento";

  return (
    <li className={`${caixa} grid gap-2.5`}>
      <div className="flex items-end gap-2">
        <span className="grid size-6 shrink-0 place-items-center self-center rounded-full bg-text text-[11px] font-bold text-white">{numero}</span>
        <label className={`${rotulo} flex-1`}>
          Nome
          <input required maxLength={40} value={p.nome} onChange={(e) => aoMudar({ nome: e.target.value })} className={campo} />
        </label>
        <label className={`${rotulo} w-44`}>
          {prazo}
          <input
            type="number"
            required
            min={lembrete || numero > 1 ? 1 : 0}
            max={lembrete ? 168 : 365}
            value={Number.isNaN(p[chave]) ? "" : p[chave]}
            onChange={(e) => aoMudar({ [chave]: e.target.valueAsNumber })}
            className={campo}
          />
        </label>
        {aoRemover && (
          <button type="button" onClick={aoRemover} aria-label={`Remover o passo ${numero}`} className={`${botao} text-red`}>
            Remover
          </button>
        )}
      </div>
      <div>
        <label className={rotulo}>
          Mensagem
          <textarea
            ref={mensagem}
            required
            rows={3}
            maxLength={1000}
            value={p.modelo}
            onChange={(e) => aoMudar({ modelo: e.target.value })}
            className={`${campo} resize-y`}
          />
        </label>
        <div role="group" aria-label="Inserir campo" className="mt-1.5 flex flex-wrap gap-1">
          {CAMPOS[tipo].map((c) => (
            <button
              key={c}
              type="button"
              className="cursor-pointer rounded-md bg-[#eef2ff] px-1.5 py-0.5 text-[11px] font-semibold text-[#3c5fd6]"
              onClick={() => {
                const el = mensagem.current!;
                el.setRangeText(`{${c}}`, el.selectionStart, el.selectionEnd, "end");
                aoMudar({ modelo: el.value });
                el.focus();
              }}
            >
              {`{${c}}`}
            </button>
          ))}
        </div>
      </div>
      {!lembrete && <Mimo legenda="Mimo" valor={p.mimo} aoMudar={(mimo) => aoMudar({ mimo })} />}
      <p className="whitespace-pre-wrap break-words rounded-[10px] bg-bg px-3 py-2 text-[12px]">
        <span className="block text-[11px] font-semibold text-suave">Prévia{exemplo ? ` com ${exemplo}` : ""}</span>
        {previa}
      </p>
    </li>
  );
}
