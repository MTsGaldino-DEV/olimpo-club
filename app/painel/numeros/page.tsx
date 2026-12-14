import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { MESES } from "@/lib/agenda";
import { brl } from "@/lib/horarios";
import { addMeses } from "@/lib/relogio";
import { barbeariaDoDono } from "@/lib/servidor/painel";
import { carregarNumeros } from "@/lib/servidor/painel-numeros";

const th = "border-b border-line bg-[#fafbfc] px-3 py-2 text-left text-[11px] font-semibold text-suave";
const td = "border-b border-line px-3 py-2.5 text-[12.5px]";
const seta = "rounded-md p-1.5 text-suave";

export default async function Numeros({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { db, barbearia, agora } = await barbeariaDoDono();
  const atual = agora.slice(0, 7);
  const pedido = (await searchParams).mes;
  // mês à frente não tem atendimento feito
  const mes = typeof pedido === "string" && /^20\d\d-(0[1-9]|1[0-2])$/.test(pedido) && pedido < atual ? pedido : atual;
  const { total, barbeiros } = await carregarNumeros(db, barbearia.id, mes, agora);
  const vizinho = (n: number) => `/painel/numeros?mes=${addMeses(`${mes}-01`, n).slice(0, 7)}`;
  const nome = `${MESES[Number(mes.slice(5)) - 1]} de ${mes.slice(0, 4)}`;
  const cartoes = [
    ["Faturamento", brl(total.faturamento)],
    ["Atendimentos", String(total.atendimentos)],
    ["Ticket médio", brl(total.ticketMedio)],
  ];

  return (
    <div className="max-w-[900px] px-5 py-[18px]">
      <div className="mb-3.5 flex items-center justify-between">
        <h1 className="font-display text-lg font-extrabold">Números do mês</h1>
        <div className="flex items-center gap-1">
          <Link href={vizinho(-1)} aria-label="Mês anterior" className={`${seta} hover:bg-card`}>
            <ChevronLeft aria-hidden className="size-4" />
          </Link>
          <p className="w-36 text-center font-semibold first-letter:uppercase">{nome}</p>
          {mes < atual ? (
            <Link href={vizinho(1)} aria-label="Próximo mês" className={`${seta} hover:bg-card`}>
              <ChevronRight aria-hidden className="size-4" />
            </Link>
          ) : (
            <ChevronRight aria-hidden className={`${seta} size-7 opacity-30`} />
          )}
        </div>
      </div>

      <dl className="grid grid-cols-3 gap-2.5">
        {cartoes.map(([rotulo, valor]) => (
          <div key={rotulo} className="rounded-[14px] border border-line bg-card p-3.5">
            <dt className="text-[11.5px] font-semibold text-suave">{rotulo}</dt>
            <dd className="mt-1 font-display text-2xl font-extrabold">{valor}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 mb-3.5 text-[11.5px] text-suave">
        Conta o que já foi atendido{mes === atual ? " até agora" : ""}. Faltas e cancelamentos ficam de fora.
      </p>

      <table className="w-full border-separate border-spacing-0 overflow-hidden rounded-[14px] border border-line bg-card">
        <caption className="sr-only">Números por barbeiro em {nome}</caption>
        <thead>
          <tr>
            {["Barbeiro", "Atendimentos", "Faturamento", "Ticket médio"].map((c) => (
              <th key={c} scope="col" className={th}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {barbeiros.map((b) => (
            <tr key={b.id}>
              <th scope="row" className={`${td} text-left font-bold`}>
                <span aria-hidden className="mr-2 inline-block size-2.5 rounded-full" style={{ background: b.cor }} />
                {b.nome}
                {!b.ativo && <span className="ml-1.5 text-[11px] font-medium text-suave">(desativado)</span>}
              </th>
              <td className={td}>{b.atendimentos}</td>
              <td className={td}>{brl(b.faturamento)}</td>
              <td className={td}>{brl(b.ticketMedio)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
