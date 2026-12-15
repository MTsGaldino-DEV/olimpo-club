"use client"; // a ficha do cliente: histórico e a mensagem dele nesta automação

import { X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { addDias } from "@/lib/horarios";
import { diaCurto, mascaraWhatsapp, quando } from "@/lib/rotulos";
import type { Ficha } from "@/lib/servidor/painel-clientes";
import type { Modo, TipoAutomacao } from "@/lib/tipos";
import { botao, botaoEscuro, campo, Confirmacao, Dados, Recado, rotulo, useEnvio } from "../agenda/Dialogo";
import { peloWhatsapp } from "../enviar/peloWhatsapp";
import { agendarEnvio, editarRascunho, enviarAgora, pular, voltarAoPadrao } from "./acoes";

const PRONTOS = ["pezinho grátis", "10% off"];

const ESTADOS: Record<NonNullable<Ficha["sequencia"]>["estado"], string> = {
  na_sequencia: "Na sequência",
  respondeu: "Respondeu",
  voltou: "Voltou",
  sem_resposta: "Sem resposta",
  parou: "Pediu para parar",
  pago: "Plano pago",
  encerrada: "Encerrada",
};

/** Nenhum, um dos brindes prontos ou um escrito à mão. */
export function Mimo({ legenda, valor, aoMudar }: { legenda: string; valor: string | null; aoMudar: (v: string | null) => void }) {
  const [outro, setOutro] = useState(valor !== null && !PRONTOS.includes(valor));
  const opcao = (texto: string, marcada: boolean, escolher: () => void) => (
    <button
      key={texto}
      type="button"
      aria-pressed={marcada}
      onClick={escolher}
      className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs font-semibold ${marcada ? "border-text bg-text text-white" : "border-line text-suave"}`}
    >
      {texto}
    </button>
  );
  const pronto = (v: string | null) => () => {
    setOutro(false);
    aoMudar(v);
  };
  return (
    <fieldset>
      <legend className={rotulo}>{legenda}</legend>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {opcao("nenhum", !outro && valor === null, pronto(null))}
        {PRONTOS.map((p) => opcao(p, !outro && valor === p, pronto(p)))}
        {opcao("outro…", outro, () => {
          setOutro(true);
          aoMudar("");
        })}
      </div>
      {outro && (
        <input
          aria-label="Outro mimo"
          required
          maxLength={40}
          value={valor ?? ""}
          onChange={(e) => aoMudar(e.target.value)}
          className={campo}
        />
      )}
    </fieldset>
  );
}

export function Lateral({
  ficha: f,
  tipo,
  modo,
  ligada,
  agora,
  sugestao,
  fechar,
  demo,
}: {
  ficha: Ficha;
  tipo: TipoAutomacao;
  modo: Modo;
  ligada: boolean;
  agora: string;
  sugestao: string;
  fechar: string;
  demo: boolean;
}) {
  // o recado de uma recusa fica aqui: a mensagem embaixo é remontada quando o rascunho muda
  const acao = useEnvio(() => {});
  const e = f.envio;
  return (
    <aside aria-label={`Ficha de ${f.nome}`} className="flex w-[340px] shrink-0 flex-col gap-3.5 overflow-y-auto border-l border-line bg-card p-4">
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate font-display text-base font-extrabold">{f.nome}</h2>
          <p className="text-[11.5px] text-suave">
            {mascaraWhatsapp(f.whatsapp)} · cliente desde {f.desde.slice(5, 7)}/{f.desde.slice(0, 4)}
          </p>
        </div>
        <Link href={fechar} aria-label="Fechar a ficha" className="rounded-lg p-1 text-suave hover:bg-bg">
          <X aria-hidden className="size-4" />
        </Link>
      </header>

      <Dados
        linhas={[
          ["Último corte", f.ultimoCorte ? `${diaCurto(f.ultimoCorte.dia)} · ${f.ultimoCorte.servicos}` : "—"],
          ["Barbeiro", f.barbeiro ?? "—"],
          ["Gasto total", f.gasto.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })],
          ...(f.sequencia
            ? ([["Sequência", `${ESTADOS[f.sequencia.estado]} · ${f.sequencia.passo} de ${f.sequencia.total} enviadas`]] as [string, string][])
            : []),
        ]}
      />
      <p className="text-[11.5px] text-suave">{f.ritmo}</p>

      {f.naoChamar && (
        <p className="rounded-[10px] bg-[#fdecec] px-3 py-2 text-xs font-semibold text-[#c23a3e]">
          Pediu para não receber essas mensagens.
        </p>
      )}

      {f.resposta && (
        <div>
          <p className={rotulo}>Resposta do cliente</p>
          <p className="mt-1 whitespace-pre-wrap break-words rounded-[14px] rounded-bl-[3px] border border-line px-3 py-2">{f.resposta}</p>
        </div>
      )}
      {f.conversaId && (
        <Link href={`/painel/conversas?c=${f.conversaId}`} className={`${botao} justify-center`}>
          Abrir conversa
        </Link>
      )}

      <Recado texto={acao.recado} />
      {e && f.sequencia && !f.naoChamar ? (
        <Mensagem
          // passo, agendamento ou texto salvo novos recomeçam o que está em edição
          key={`${e.passo}:${e.programado ? e.quando : ""}:${e.editada ? `${e.mimo}:${e.modelo}` : ""}`}
          acao={acao}
          envio={e}
          sequenciaId={f.sequencia.id}
          total={f.sequencia.total}
          comMimo={tipo !== "lembrete"}
          manual={modo === "manual"}
          ligada={ligada}
          agora={agora}
          sugestao={sugestao}
          demo={demo}
        />
      ) : (
        !f.naoChamar && <p className="text-suave">Nenhuma mensagem pendente para este cliente.</p>
      )}
    </aside>
  );
}

function Mensagem({
  acao,
  envio,
  sequenciaId,
  total,
  comMimo,
  manual,
  ligada,
  agora,
  sugestao,
  demo,
}: {
  acao: ReturnType<typeof useEnvio>;
  envio: NonNullable<Ficha["envio"]>;
  sequenciaId: string;
  total: number;
  comMimo: boolean;
  manual: boolean;
  ligada: boolean;
  agora: string;
  sugestao: string;
  demo: boolean;
}) {
  // o que veio do servidor quando a ficha abriu: uma releitura não pode parecer edição
  const [inicial] = useState(envio);
  const [texto, setTexto] = useState(inicial.texto);
  const [mimo, setMimo] = useState(inicial.mimo);
  const [aberto, setAberto] = useState<"agendar" | "pular" | null>(null);
  const [dia, setDia] = useState(sugestao);
  const sujo = texto !== inicial.texto || mimo !== inicial.mimo;
  const hoje = agora.slice(0, 10);

  const { passo, horarios } = inicial;
  const salvar = () => editarRascunho(sequenciaId, { passo, texto, mimo, horarios });
  /** O que está na tela é o que sai: salva antes, se mudou. */
  const salvandoAntes = (fazer: () => Promise<{ ok: boolean; mensagem?: string; link?: string }>) => async () => {
    const r = sujo ? await salvar() : { ok: true };
    return r.ok ? fazer() : r;
  };
  const enviarMensagem = salvandoAntes(() => enviarAgora(sequenciaId, passo));

  const titulo = (
    <p className={rotulo}>
      Mensagem para este cliente · {envio.passo} de {total} ({envio.nomePasso})
    </p>
  );
  if (manual)
    return (
      <div>
        {titulo}
        <p className="mt-1 whitespace-pre-wrap break-words rounded-[10px] bg-bg px-3 py-2">{envio.texto}</p>
        <p className="mt-1.5 text-[11.5px] text-suave">No modo manual, o sistema não envia: fale com o cliente por fora.</p>
      </div>
    );

  return (
    <div className="grid gap-3">
      <div>
        {titulo}
        <p className="mt-0.5 text-[11.5px] text-suave">
          {envio.programado ? "Agendada para " : "Próximo envio: "}
          {quando(envio.quando.slice(0, 10), envio.quando.slice(11), hoje)}
        </p>
        <textarea
          aria-label="Mensagem para este cliente"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          rows={6}
          maxLength={1000}
          className={`${campo} resize-y`}
        />
        {/[{}]/.test(texto) && (
          <p className="mt-1 text-[11.5px] font-semibold text-red">
            Há campo entre chaves sem preencher: a mensagem não sai até ser corrigida.
          </p>
        )}
      </div>

      {comMimo && (
        <div>
          <Mimo legenda="Mimo só para ele (opcional)" valor={mimo} aoMudar={setMimo} />
          {mimo && !texto.includes(mimo) && !(inicial.mimo && texto.includes(inicial.mimo)) && (
            <p className="mt-1 text-[11.5px] text-suave">A mensagem não cita o mimo: escreva no texto.</p>
          )}
        </div>
      )}

      <p className="text-[11.5px] text-suave">
        A mensagem padrão continua igual para os outros.{" "}
        {inicial.editada && (
          <button
            type="button"
            disabled={acao.enviando}
            className="cursor-pointer font-semibold underline"
            onClick={() => acao.enviar(() => voltarAoPadrao(sequenciaId, passo))}
          >
            Voltar ao padrão
          </button>
        )}
      </p>

      {!ligada && <p className="text-[11.5px] text-suave">Ligue a automação para enviar{demo && " ou agendar"}.</p>}
      {!demo && <p className="text-[11.5px] text-suave">Ao abrir o WhatsApp, a mensagem conta como enviada.</p>}
      <div className="flex flex-wrap justify-end gap-2">
        {sujo && (
          <button type="button" disabled={acao.enviando} className={`${botao} mr-auto`} onClick={() => acao.enviar(salvar)}>
            Salvar
          </button>
        )}
        <button type="button" disabled={acao.enviando} aria-expanded={aberto === "pular"} className={botao} onClick={() => setAberto("pular")}>
          Pular
        </button>
        {demo && (
          <button
            type="button"
            disabled={acao.enviando || !ligada}
            aria-expanded={aberto === "agendar"}
            className={botao}
            onClick={() => setAberto("agendar")}
          >
            Agendar envio
          </button>
        )}
        <button
          type="button"
          disabled={acao.enviando || !ligada}
          className={botaoEscuro}
          // em barbearia real, "enviar" é abrir o WhatsApp do dono
          onClick={() => (demo ? acao.enviar(enviarMensagem) : peloWhatsapp(acao.enviar, enviarMensagem))}
        >
          {acao.enviando ? "Aguarde…" : "Enviar agora"}
        </button>
      </div>

      {aberto === "agendar" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            acao.enviar(salvandoAntes(() => agendarEnvio(sequenciaId, dia, passo)));
          }}
          className="flex items-end gap-2"
        >
          <label className={`${rotulo} flex-1`}>
            Enviar em
            <input
              type="datetime-local"
              required
              autoFocus
              value={dia}
              min={agora}
              max={`${addDias(hoje, 60)}T23:59`}
              onChange={(e) => setDia(e.target.value)}
              className={campo}
            />
          </label>
          <button type="submit" disabled={acao.enviando} className={botaoEscuro}>
            Agendar
          </button>
        </form>
      )}
      {aberto === "pular" && (
        <Confirmacao
          pergunta="Pular esta mensagem?"
          sim="Sim, pular"
          enviando={acao.enviando}
          aoVoltar={() => setAberto(null)}
          aoConfirmar={() => acao.enviar(() => pular(sequenciaId, passo))}
        />
      )}
    </div>
  );
}
