import Link from "next/link";
import { notFound } from "next/navigation";
import { addDias } from "@/lib/horarios";
import { barbeariaDoDono } from "@/lib/servidor/painel";
import {
  carregarAutomacoes,
  carregarExemplo,
  carregarLateral,
  carregarLista,
  LISTAS,
} from "@/lib/servidor/painel-clientes";
import { dadosResultados, lerPeriodo, quemVoltou } from "@/lib/servidor/resultados";
import { Abas } from "../Abas";
import { Configuracoes } from "../Configuracoes";
import { Lateral } from "../Lateral";
import { ListaClientes } from "../ListaClientes";
import { ResultadosAutomacao, SeletorPeriodo } from "../Resultados";

const SUBABAS = { clientes: "Clientes", resultados: "Resultados", configuracoes: "Configurações" };
type Subaba = keyof typeof SUBABAS;

export default async function Automacao({
  params,
  searchParams,
}: {
  params: Promise<{ tipo: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { db, barbearia, agora, temPlano } = await barbeariaDoDono();
  const [{ tipo }, q] = await Promise.all([params, searchParams]);
  const automacoes = (await carregarAutomacoes(db, barbearia.id)).filter((a) => temPlano || a.tipo !== "plano_vencido");
  const a = automacoes.find((x) => x.tipo === tipo);
  if (!a) notFound();

  const aba = (Object.keys(SUBABAS) as Subaba[]).find((s) => s === q.aba) ?? "clientes";
  const lista = LISTAS.find((l) => l === q.lista) ?? "revisar";
  const pagina = Math.max(1, Math.trunc(Number(q.p)) || 1);
  const hoje = agora.slice(0, 10);
  const periodo = lerPeriodo(q.periodo);

  const [clientes, ficha, exemplo, resultados] = await Promise.all([
    aba === "clientes" ? carregarLista(db, barbearia, a, lista, pagina) : null,
    aba === "clientes" ? carregarLateral(db, barbearia, a, q.c, lista) : null,
    aba === "configuracoes" ? carregarExemplo(db, barbearia, a.tipo, agora) : null,
    aba === "resultados" ? dadosResultados(db, barbearia, a.tipo, periodo, agora) : null,
  ]);
  const voltaram = resultados ? await quemVoltou(db, barbearia.id, resultados) : [];

  return (
    // 1.5rem do aviso de demonstração e 61px do cabeçalho: a lista e a ficha rolam separadas
    <div className={`flex min-h-[420px] ${barbearia.demo ? "h-[calc(100dvh-1.5rem-61px)]" : "h-[calc(100dvh-61px)]"}`}>
      <div className="min-w-0 flex-1 overflow-y-auto px-5 py-[18px]">
        <Abas automacoes={automacoes} atual={a.tipo} />
        <nav aria-label="Seções da automação" className="mt-3 mb-3.5 flex gap-4 border-b border-line">
          {(Object.keys(SUBABAS) as Subaba[]).map((s) => (
            <Link
              key={s}
              href={`/painel/clientes/${a.tipo}?aba=${s}`}
              aria-current={s === aba ? "page" : undefined}
              className={`-mb-px border-b-2 pb-2 font-semibold ${s === aba ? "border-text" : "border-transparent text-suave"}`}
            >
              {SUBABAS[s]}
            </Link>
          ))}
        </nav>
        {!a.ligada && (
          <p className="mb-3 rounded-[10px] bg-[#fff6e5] px-3 py-2 text-xs font-semibold text-[#8a5a00]">
            Automação desligada: ninguém novo entra e nada é enviado.
          </p>
        )}

        {clientes && (
          <ListaClientes automacao={a} lista={lista} pagina={pagina} atual={ficha?.clienteId} hoje={hoje} demo={barbearia.demo} {...clientes} />
        )}
        {resultados && (
          <>
            <SeletorPeriodo atual={periodo} url={(p) => `/painel/clientes/${a.tipo}?aba=resultados&periodo=${p}`} />
            <ResultadosAutomacao
              automacao={a}
              d={resultados}
              voltaram={voltaram}
              agora={agora}
              retornoDias={barbearia.retornoDias}
            />
          </>
        )}
        {aba === "configuracoes" && (
          // a chave descarta o que não foi salvo ao trocar de automação
          <Configuracoes
            key={a.tipo}
            automacao={a}
            exemplo={exemplo}
            retornoDias={barbearia.retornoDias}
            hoje={hoje}
            demo={barbearia.demo}
          />
        )}
      </div>

      {ficha && (
        <Lateral
          key={ficha.clienteId}
          ficha={ficha}
          tipo={a.tipo}
          modo={a.modo}
          ligada={a.ligada}
          agora={agora}
          demo={barbearia.demo}
          sugestao={`${addDias(hoje, 1)}T${a.config.horarioEnvio ?? "10:00"}`}
          fechar={`/painel/clientes/${a.tipo}?lista=${lista}${pagina > 1 ? `&p=${pagina}` : ""}`}
        />
      )}
    </div>
  );
}
