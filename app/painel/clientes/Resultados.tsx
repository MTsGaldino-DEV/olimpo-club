// Resultado das automações: a visão geral e a subaba "Resultados" de cada uma.
import Link from "next/link";
import { brl } from "@/lib/horarios";
import { comparar, funil, numerosDoMes, porMes, porPasso, resumo, type Retorno, type Taxa } from "@/lib/resultados";
import { AUTOMACOES_NOMES } from "@/lib/rotulos";
import type { Automacao } from "@/lib/servidor/automacoes";
import {
  comparecimento,
  MAX_VOLTARAM,
  PERIODOS,
  recorte,
  type Periodo,
  type Resultados,
  type Voltou,
} from "@/lib/servidor/resultados";
import type { Modo } from "@/lib/tipos";
import { Barras, Cartao, Colunas, Quadro } from "./Grafico";

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MODOS: Record<Modo, string> = { automatico: "Automático", semi: "Semiautomático", manual: "Manual" };
const th = "border-b border-line bg-[#fafbfc] px-3 py-2 text-left text-[11px] font-semibold text-suave";
const td = "border-b border-line px-3 py-2.5 text-[12.5px]";
const tabela = "w-full border-separate border-spacing-0 overflow-hidden rounded-[14px] border border-line bg-card";

const pct = (n: number, de: number) => (de ? `${Math.round((100 * n) / de)}%` : "—");
const soma = (rets: Retorno[]) => rets.reduce((total, r) => total + r.valor, 0);
const clientesEm = (envios: { clienteId: string }[]) => new Set(envios.map((e) => e.clienteId)).size;
const contar = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const paraQuantos = (envios: { clienteId: string }[]) => `para ${contar(clientesEm(envios), "cliente", "clientes")}`;

/** "no mesmo dia", "1 dia", "2,4 dias" */
function dias(n: number | null): string {
  if (n === null) return "—";
  if (n === 0) return "no mesmo dia";
  return `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} ${n < 2 ? "dia" : "dias"}`;
}

/** O caminho em barras, com a porcentagem sobre as enviadas. */
function Caminho({ passos }: { passos: [nome: string, valor: number][] }) {
  const total = passos[0][1];
  return (
    <Barras maximo={total} itens={passos.map(([nome, valor], i) => ({ nome, valor, nota: i ? pct(valor, total) : undefined }))} />
  );
}

export function SeletorPeriodo({ atual, url }: { atual: Periodo; url: (p: Periodo) => string }) {
  return (
    <nav aria-label="Período" className="mb-3 flex justify-end">
      <ul className="flex gap-1 rounded-[10px] bg-[#eceef2] p-[3px]">
        {(Object.keys(PERIODOS) as Periodo[]).map((p) => (
          <li key={p}>
            <Link
              href={url(p)}
              aria-current={p === atual ? "page" : undefined}
              className={`block rounded-lg px-3 py-1 text-[11.5px] font-semibold ${p === atual ? "bg-card text-text shadow-sm" : "text-suave"}`}
            >
              {PERIODOS[p]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

const notaRetorno = (retornoDias: number) =>
  `"Agendou" = marcou horário até ${contar(retornoDias, "dia", "dias")} depois da mensagem.`;

const Nota = ({ children }: { children: React.ReactNode }) => <p className="mt-2 text-[11px] text-suave">{children}</p>;

export function VisaoGeral({
  automacoes,
  d,
  seisMeses,
  meses,
  agora,
  periodo,
  retornoDias,
}: {
  automacoes: Automacao[];
  d: Resultados;
  seisMeses: Resultados;
  /** "YYYY-MM", do mais antigo ao atual. */
  meses: string[];
  agora: string;
  periodo: Periodo;
  retornoDias: number;
}) {
  // os totais somam só as automações da tabela (sem plano, a de plano vencido não aparece nem conta)
  const tipos = automacoes.map((a) => a.tipo);
  const visivel = recorte(d, ...tipos);
  const noGrafico = recorte(seisMeses, ...tipos);
  const agendados = resumo(visivel.envios, visivel.agendou);
  const recuperado = soma(visivel.pagos);
  const porMesValores = porMes([...noGrafico.agendou, ...noGrafico.pagos], meses);
  const voltaveis = recorte(d, "sumido", "aniversario");
  const caminho = funil(voltaveis.envios, voltaveis.respondidas, voltaveis.agendou, d.ags, agora);

  return (
    <>
      <ul className="mb-3.5 grid grid-cols-4 gap-3">
        <Cartao titulo="Mensagens enviadas" valor={visivel.envios.length} nota={paraQuantos(visivel.envios)} />
        <Cartao
          titulo="Clientes que agendaram depois"
          valor={agendados.clientesAgendaram}
          nota={agendados.tempoMedioDias === null ? undefined : `tempo até agendar: ${dias(agendados.tempoMedioDias)}`}
        />
        <Cartao
          titulo="Faturamento que voltou"
          valor={brl(agendados.faturamento + recuperado)}
          nota={recuperado ? `${brl(recuperado)} são de planos recuperados` : undefined}
        />
        <Cartao titulo="Faltas no mês" valor={numerosDoMes(d.ags, agora.slice(0, 7), agora).faltas} />
      </ul>

      <div className="mb-3.5 grid grid-cols-[1.45fr_1fr] gap-3">
        <Quadro titulo="Faturamento que voltou, por mês">
          <Colunas
            itens={meses.map((m, i) => ({
              nome: MESES[Number(m.slice(5)) - 1],
              valor: porMesValores[i],
              texto: brl(porMesValores[i]),
            }))}
          />
        </Quadro>
        <Quadro titulo="Do envio ao corte · sumido e aniversário">
          <Caminho
            passos={[
              ["Enviadas", caminho.enviadas],
              ["Responderam", caminho.responderam],
              ["Agendaram", caminho.agendaram],
              ["Compareceram", caminho.compareceram],
            ]}
          />
          <Nota>{notaRetorno(retornoDias)} No caminho, cada sequência conta uma vez.</Nota>
        </Quadro>
      </div>

      <table className={tabela}>
        <thead>
          <tr>
            {["Automação", "Modo", "Enviadas", "Responderam", "Agendaram", "Resultado", "Faturamento"].map((c) => (
              <th key={c} scope="col" className={th}>
                {c}
              </th>
            ))}
            <th scope="col" className={th}>
              <span className="sr-only">Ações</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {automacoes.map((a) => (
            <LinhaAutomacao key={a.tipo} automacao={a} d={recorte(d, a.tipo)} agora={agora} periodo={periodo} />
          ))}
        </tbody>
      </table>
    </>
  );
}

function LinhaAutomacao({ automacao: a, d, agora, periodo }: { automacao: Automacao; d: Resultados; agora: string; periodo: Periodo }) {
  const busca = a.tipo === "sumido" || a.tipo === "aniversario";
  const f = funil(d.envios, d.respondidas, a.tipo === "plano_vencido" ? d.pagos : d.agendou, d.ags, agora);
  const presenca = a.tipo === "lembrete" ? comparecimento(d.envios, d.ags, agora) : null;
  // contado por sequência, como no caminho da aba: "% voltaram" é sobre este número
  const resultado = presenca
    ? `${pct(presenca.vieram, presenca.vieram + presenca.faltaram)} vieram`
    : busca
      ? `${pct(f.agendaram, f.enviadas)} voltaram`
      : contar(d.pagos.length, "plano recuperado", "planos recuperados");

  return (
    <tr>
      <th scope="row" className={`${td} text-left`}>
        {AUTOMACOES_NOMES[a.tipo]}
        {!a.ligada && <span className="block text-[11px] font-normal text-suave">desligada</span>}
      </th>
      <td className={td}>{MODOS[a.modo]}</td>
      <td className={td}>{f.enviadas}</td>
      <td className={td}>{f.responderam}</td>
      <td className={td}>{busca ? f.agendaram : "—"}</td>
      <td className={td}>{d.envios.length ? resultado : "—"}</td>
      <td className={td}>
        {presenca ? <span className="text-suave">protege a agenda</span> : <b>{brl(soma([...d.agendou, ...d.pagos]))}</b>}
      </td>
      <td className={`${td} text-right`}>
        <Link
          href={`/painel/clientes/${a.tipo}?aba=resultados&periodo=${periodo}`}
          aria-label={`Ver resultados de ${AUTOMACOES_NOMES[a.tipo]}`}
          className="inline-block rounded-[10px] border border-line bg-card px-3 py-1.5 text-xs font-semibold"
        >
          Ver
        </Link>
      </td>
    </tr>
  );
}

export function ResultadosAutomacao(p: {
  automacao: Automacao;
  d: Resultados;
  voltaram: Voltou[];
  agora: string;
  retornoDias: number;
}) {
  return p.automacao.tipo === "lembrete" ? <DoLembrete {...p} /> : <DeQuemVoltou {...p} />;
}

/** Lembrete não busca retorno: o que importa é faltar menos. */
function DoLembrete({ d, agora }: { d: Resultados; agora: string }) {
  const respondidas = funil(d.envios, d.respondidas, [], d.ags, agora).responderam;
  const c = comparecimento(d.envios, d.ags, agora);
  const passaram = c.vieram + c.faltaram;
  return (
    <>
      <ul className="mb-3.5 grid grid-cols-4 gap-3">
        <Cartao titulo="Mensagens enviadas" valor={d.envios.length} nota={paraQuantos(d.envios)} />
        <Cartao titulo="Responderam" valor={respondidas} nota={contar(c.lembrados, "horário lembrado", "horários lembrados")} />
        <Cartao titulo="Faltas no mês" valor={numerosDoMes(d.ags, agora.slice(0, 7), agora).faltas} nota="na barbearia toda" />
        <Cartao titulo="Comparecimento" valor={pct(c.vieram, passaram)} nota={`${c.vieram} de ${passaram} lembrados que já passaram`} />
      </ul>
      <Quadro titulo="Dos horários lembrados">
        <Barras
          maximo={c.lembrados}
          itens={[
            { nome: "Vieram", valor: c.vieram },
            { nome: "Faltaram", valor: c.faltaram },
            { nome: "Cancelaram", valor: c.cancelaram },
            { nome: "Ainda vão acontecer", valor: c.aVir },
          ]}
        />
      </Quadro>
    </>
  );
}

/** Sumido, aniversário e plano vencido. No plano, "voltar" é pagar. */
function DeQuemVoltou({
  automacao: a,
  d,
  voltaram,
  agora,
  retornoDias,
}: {
  automacao: Automacao;
  d: Resultados;
  voltaram: Voltou[];
  agora: string;
  retornoDias: number;
}) {
  const plano = a.tipo === "plano_vencido";
  const sumido = a.tipo === "sumido";
  const verbo = plano ? "pagaram" : "voltaram";
  const rets = plano ? d.pagos : d.agendou;
  const res = resumo(d.envios, rets);
  const chamados = clientesEm(d.envios);
  const caminho = funil(d.envios, d.respondidas, rets, d.ags, agora);
  const passos = porPasso(d.envios, rets);
  const c = comparar(d.envios, rets);
  const colunas = ["Cliente", ...(sumido ? ["Sumido há"] : []), "Mensagem", plano ? "Plano" : "Voltou com", "Valor"];

  return (
    <>
      <ul className="mb-3.5 grid grid-cols-4 gap-3">
        <Cartao titulo={plano ? "Clientes cobrados" : "Clientes chamados"} valor={chamados} nota={contar(d.envios.length, "mensagem", "mensagens")} />
        <Cartao
          titulo={plano ? "Planos recuperados" : "Voltaram"}
          valor={plano ? rets.length : res.clientesAgendaram}
          nota={chamados ? `${pct(caminho.agendaram, caminho.enviadas)} dos ${plano ? "cobrados" : "chamados"}` : undefined}
        />
        <Cartao
          titulo={plano ? "Valor recuperado" : "Faturamento que voltou"}
          valor={brl(res.faturamento)}
          nota={res.clientesAgendaram ? `${brl(res.faturamento / res.clientesAgendaram)} por cliente` : undefined}
        />
        <Cartao titulo={plano ? "Tempo até pagar" : "Tempo até agendar"} valor={dias(res.tempoMedioDias)} nota="depois da mensagem" />
      </ul>

      <div className="mb-3.5 grid grid-cols-2 gap-3">
        <Quadro titulo={plano ? "Da cobrança ao pagamento" : "Do envio ao corte"}>
          <Caminho
            passos={[
              ["Enviadas", caminho.enviadas],
              ["Responderam", caminho.responderam],
              ...(plano
                ? [["Pagaram", caminho.agendaram] as [string, number]]
                : ([
                    ["Agendaram", caminho.agendaram],
                    ["Compareceram", caminho.compareceram],
                  ] as [string, number][])),
            ]}
          />
          <Nota>
            {plano ? '"Pagaram" = a barbearia marcou como pago depois das mensagens.' : notaRetorno(retornoDias)} No caminho, cada
            sequência conta uma vez.
          </Nota>
        </Quadro>
        <Quadro titulo={`${plano ? "Pagaram" : "Voltaram"} depois de qual mensagem`}>
          <Barras
            maximo={passos.length ? Math.max(1, ...passos.map((p) => p.voltaram)) : 0}
            itens={passos.map((p) => ({
              nome: `${p.passo} · ${a.passos[p.passo - 1]?.nome ?? "Passo removido"}`,
              valor: p.voltaram,
              nota: `de ${p.de}`,
            }))}
          />
          <Nota>Barras na mesma escala.</Nota>
        </Quadro>
        <Comparacao titulo="Mensagem editada por você × padrão" verbo={verbo} lados={[["Editadas", c.editadas], ["Padrão", c.padrao]]} />
        <Comparacao titulo="Com mimo × sem mimo" verbo={verbo} lados={[["Com mimo", c.comMimo], ["Sem mimo", c.semMimo]]} />
      </div>

      <table className={tabela}>
        <caption className="mb-2 text-left text-[12.5px] font-bold">
          {plano ? "Quem pagou" : "Quem voltou"}
          {rets.length > MAX_VOLTARAM && <span className="font-normal text-suave"> · os {MAX_VOLTARAM} mais recentes</span>}
        </caption>
        <thead>
          <tr>
            {colunas.map((x) => (
              <th key={x} scope="col" className={th}>
                {x}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {voltaram.map((v) => (
            <tr key={v.sequenciaId}>
              <td className={td}>
                <b>{v.nome}</b>
              </td>
              {sumido && <td className={td}>{v.diasSumido === null ? "—" : dias(v.diasSumido)}</td>}
              <td className={td}>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${v.editada ? "bg-[#fff6e5] text-[#8a5a00]" : "bg-[#f0f1f4] text-suave"}`}
                >
                  {v.editada ? "editada" : "padrão"}
                  {v.mimo ? ` · ${v.mimo}` : ""}
                  {v.passo > 1 ? ` · ${v.passo}ª mensagem` : ""}
                </span>
              </td>
              <td className={td}>{v.com}</td>
              <td className={td}>{brl(v.valor)}</td>
            </tr>
          ))}
          {voltaram.length === 0 && (
            <tr>
              <td colSpan={colunas.length} className={`${td} text-center text-suave`}>
                Ninguém neste período.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}

function Comparacao({ titulo, verbo, lados }: { titulo: string; verbo: string; lados: [nome: string, taxa: Taxa][] }) {
  const taxas = lados.map(([, t]) => (t.de ? t.voltaram / t.de : -1));
  return (
    <Quadro titulo={titulo}>
      <ul className="grid grid-cols-2 gap-2.5">
        {lados.map(([nome, t], i) => (
          <li key={nome} className={`rounded-xl p-3 ${taxas[i] > taxas[1 - i] && taxas[1 - i] >= 0 ? "bg-[#eef2ff]" : "bg-[#f7f8fa]"}`}>
            <p className="text-[11px] text-suave">
              {nome} ({t.de})
            </p>
            <p className="text-2xl font-extrabold">{pct(t.voltaram, t.de)}</p>
            <p className="text-[11px] text-suave">{verbo}</p>
          </li>
        ))}
      </ul>
    </Quadro>
  );
}
