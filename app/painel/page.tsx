import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { AoVivo } from "@/components/AoVivo";
import { lerFiltro, semanaDe, tituloDia, tituloSemana, urlAgenda, VISOES, type Filtro } from "@/lib/agenda";
import { addDias } from "@/lib/horarios";
import { carregarAgenda } from "@/lib/servidor/agenda";
import { carregarCatalogo } from "@/lib/servidor/carregar";
import { barbeariaDoDono } from "@/lib/servidor/painel";
import { Bloquear } from "./agenda/Bloquear";
import { Dia } from "./agenda/Dia";
import { Encaixar } from "./agenda/Encaixar";
import { Lateral } from "./agenda/Lateral";
import { Lista } from "./agenda/Lista";
import { Semana } from "./agenda/Semana";
import { PrimeirosPassos } from "./PrimeirosPassos";

const botao = "rounded-[10px] border border-line bg-card px-3 py-1.5 text-xs font-semibold";
const seta = "rounded-md p-1 text-suave hover:bg-bg";

export default async function Agenda({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { db, barbearia, agora } = await barbeariaDoDono();
  const hoje = agora.slice(0, 10);
  const { barbeiros, servicos } = await carregarCatalogo(db, barbearia.id);
  // barbearia real recém-criada: sem barbeiro ou serviço não há o que agendar
  if (!barbearia.demo && (!barbeiros.length || !servicos.length))
    return <PrimeirosPassos slug={barbearia.slug} temBarbeiro={barbeiros.length > 0} temServico={servicos.length > 0} />;
  const ids = barbeiros.map((b) => b.id);
  const filtro = lerFiltro(await searchParams, hoje, ids);
  const semana = semanaDe(filtro.dia);
  // as três visões e o resumo da lateral saem da mesma semana
  const { agendamentos, bloqueios } = await carregarAgenda(db, barbearia.id, semana[0], semana[6]);

  const href = (mudanca: Partial<Filtro>) => urlAgenda({ ...filtro, ...mudanca }, hoje, ids);
  const porDia = filtro.visao === "dia";
  const [titulo, ano] = porDia ? tituloDia(filtro.dia) : tituloSemana(semana[0], semana[6]);
  const contagem = Object.fromEntries(
    ids.map((id) => [id, agendamentos.filter((a) => a.barbeiroId === id && a.status !== "cancelado").length]),
  );
  // os diálogos abrem no dia que está na tela; dia passado vira hoje
  const diaNovo = filtro.dia < hoje ? hoje : filtro.dia;
  const visiveis = barbeiros.filter((b) => filtro.barbeiros.includes(b.id));
  const dados = { barbeiros: visiveis, agendamentos, bloqueios, expediente: barbearia.expediente, agora };

  return (
    <div className="flex min-h-full items-stretch">
      <AoVivo barbeariaId={barbearia.id} tabelas={["agendamentos", "bloqueios"]} />
      <Lateral filtro={filtro} hoje={hoje} barbeiros={barbeiros} contagem={contagem} />

      <section className="min-w-0 flex-1">
        <div className="flex items-center gap-2.5 border-b border-line bg-card px-[18px] py-3">
          <Link href={href({ dia: hoje })} className={botao}>
            Hoje
          </Link>
          <div className="flex">
            <Link
              href={href({ dia: addDias(filtro.dia, porDia ? -1 : -7) })}
              aria-label={porDia ? "Dia anterior" : "Semana anterior"}
              className={seta}
            >
              <ChevronLeft aria-hidden className="size-4" />
            </Link>
            <Link
              href={href({ dia: addDias(filtro.dia, porDia ? 1 : 7) })}
              aria-label={porDia ? "Próximo dia" : "Próxima semana"}
              className={seta}
            >
              <ChevronRight aria-hidden className="size-4" />
            </Link>
          </div>
          <h1 className="font-display text-base font-extrabold leading-tight">
            {titulo}
            <span className="block font-sans text-[11.5px] font-medium text-suave">{ano}</span>
          </h1>
          <nav aria-label="Visão da agenda" className="ml-auto flex rounded-[10px] bg-bg p-[3px]">
            {Object.entries(VISOES).map(([visao, rotulo]) => (
              <Link
                key={visao}
                href={href({ visao: visao as Filtro["visao"] })}
                aria-current={filtro.visao === visao ? "page" : undefined}
                className={`rounded-lg px-3 py-1 text-[11.5px] font-semibold ${filtro.visao === visao ? "bg-text text-white" : "text-suave"}`}
              >
                {rotulo}
              </Link>
            ))}
          </nav>
          <Bloquear barbeiros={barbeiros} dia={diaNovo} hoje={hoje} />
          <Encaixar barbeiros={barbeiros} servicos={servicos} dia={diaNovo} hoje={hoje} />
        </div>

        {filtro.visao === "lista" ? (
          <Lista agendamentos={agendamentos} barbeiros={visiveis} filtro={filtro} hoje={hoje} ids={ids} />
        ) : porDia ? (
          <Dia dia={filtro.dia} {...dados} />
        ) : (
          <Semana dias={semana} {...dados} />
        )}
      </section>
    </div>
  );
}
