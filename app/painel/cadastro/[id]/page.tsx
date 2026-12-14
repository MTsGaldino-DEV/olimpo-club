import Link from "next/link";
import { notFound } from "next/navigation";
import { SITUACOES } from "@/lib/agenda";
import { brl } from "@/lib/horarios";
import { mascaraWhatsapp, quando } from "@/lib/rotulos";
import { barbeariaDoDono } from "@/lib/servidor/painel";
import { fichaCliente } from "@/lib/servidor/painel-cadastro";
import { Dados } from "../../agenda/Dialogo";
import { ClienteForm } from "../ClienteForm";
import { ExcluirCliente } from "../Excluir";

const cartao = "rounded-[14px] border border-line bg-card p-4";
const titulo = "mb-3 font-bold";
const th = "border-b border-line px-2 py-1.5 text-left text-[11px] font-semibold text-suave";
const td = "border-b border-line px-2 py-2 text-[12.5px]";

const data = (dia: string) => dia.slice(0, 10).split("-").reverse().join("/");

export default async function Ficha({ params }: { params: Promise<{ id: string }> }) {
  const { db, barbearia, agora } = await barbeariaDoDono();
  const f = await fichaCliente(db, barbearia, (await params).id);
  if (!f) notFound();
  const hoje = agora.slice(0, 10);
  const { proximo, plano } = f;

  return (
    <div className="px-5 py-[18px]">
      <Link href="/painel/cadastro" className="text-xs font-semibold text-suave underline">
        Voltar aos clientes
      </Link>
      <div className="mt-2 mb-3.5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate font-display text-lg font-extrabold">{f.nome}</h1>
          <p className="text-suave">{mascaraWhatsapp(f.whatsapp)}</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <a
            href={`https://wa.me/55${f.whatsapp}`}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-[10px] border border-text bg-text px-3 py-1.5 text-xs font-semibold text-white"
          >
            Abrir no WhatsApp
          </a>
          <ExcluirCliente id={f.id} nome={f.nome} />
        </div>
      </div>

      <div className="grid grid-cols-[360px_1fr] items-start gap-3.5">
        <section aria-label="Dados do cliente" className={cartao}>
          <h2 className={titulo}>Dados</h2>
          <ClienteForm cliente={f} hoje={hoje} />
        </section>

        <div className="grid min-w-0 gap-3.5">
          <section aria-label="Resumo" className={cartao}>
            <h2 className={titulo}>Resumo</h2>
            <Dados
              linhas={[
                [
                  "Próximo horário",
                  proximo
                    ? `${quando(proximo.inicio.slice(0, 10), proximo.inicio.slice(11), hoje)} · ${proximo.servicos} · ${proximo.barbeiro}`
                    : "—",
                ],
                ["Última visita", f.ultimaVisita ? data(f.ultimaVisita) : "—"],
                ["Total gasto", brl(f.gasto)],
                [
                  "Plano",
                  plano
                    ? [
                        plano.nome,
                        `${plano.vencido ? "venceu" : "vence"} ${data(plano.venceEm)}`,
                        plano.cortesMes === null ? "à vontade" : `${plano.usados} de ${plano.cortesMes} no mês`,
                      ].join(" · ")
                    : "—",
                ],
              ]}
            />
            <p className="mt-2 text-[11.5px] text-suave">{f.ritmo}</p>
          </section>

          <section aria-label="Histórico" className={cartao}>
            <h2 className={titulo}>Histórico</h2>
            {f.historico.length === 0 ? (
              <p className="text-suave">Nenhum horário ainda.</p>
            ) : (
              <table className="w-full border-separate border-spacing-0">
                <thead>
                  <tr>
                    {["Quando", "Serviços", "Barbeiro", "Total", "Situação"].map((c) => (
                      <th key={c} scope="col" className={th}>
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {f.historico.map((h) => (
                    <tr key={h.id}>
                      <td className={`${td} whitespace-nowrap`}>
                        {data(h.inicio)} {h.inicio.slice(11)}
                      </td>
                      <td className={td}>{h.servicos}</td>
                      <td className={td}>{h.barbeiro}</td>
                      <td className={`${td} whitespace-nowrap`}>
                        {brl(h.total)}
                        {h.usouPlano ? " (plano)" : ""}
                      </td>
                      <td className={td}>{SITUACOES[h.status]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
