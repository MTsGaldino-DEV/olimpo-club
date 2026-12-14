import { redirect } from "next/navigation";
import { brl } from "@/lib/horarios";
import { carregarCatalogo } from "@/lib/servidor/carregar";
import { barbeariaDoDono } from "@/lib/servidor/painel";
import { carregarAssinantes, type Assinante } from "@/lib/servidor/painel-assinantes";
import { AcoesAssinante } from "./AcoesAssinante";
import { NovaAssinatura } from "./NovaAssinatura";
import { PlanoBotao } from "./PlanoBotao";

const SITUACAO = {
  em_dia: ["Em dia", "bg-[#e9f8f1] text-[#1b7a52]"],
  vencido: ["Vencido", "bg-[#fdecec] text-[#c23a3e]"],
  cancelado: ["Cancelado", "bg-[#f0f1f4] text-suave"],
};

const ddmm = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
const th = "border-b border-line bg-[#fafbfc] px-3 py-2 text-left text-[11px] font-semibold text-suave";
const td = "border-b border-line px-3 py-2.5 text-[12.5px]";

export default async function Assinantes() {
  const { db, barbearia, agora, temPlano } = await barbeariaDoDono();
  if (!temPlano) redirect("/painel");
  const hoje = agora.slice(0, 10);
  const [{ planos, servicos }, assinantes] = await Promise.all([
    carregarCatalogo(db, barbearia.id),
    carregarAssinantes(db, barbearia.id, hoje),
  ]);
  const simples = servicos.filter((s) => !s.itens);
  const ativos = (planoId: string) => assinantes.filter((a) => a.planoId === planoId && a.situacao !== "cancelado").length;

  return (
    <div className="px-5 py-[18px]">
      <div className="mb-3.5 flex items-center justify-between">
        <h1 className="font-display text-lg font-extrabold">Assinantes</h1>
        <NovaAssinatura planos={planos} hoje={hoje} />
      </div>

      <ul aria-label="Planos" className="mb-3.5 grid grid-cols-3 gap-2.5">
        {planos.map((p) => {
          const quantos = ativos(p.id);
          return (
            <li key={p.id} className="rounded-[14px] border border-line bg-card p-3.5">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="truncate font-bold">{p.nome}</h2>
                <span className="shrink-0 text-xs text-suave">{brl(p.preco)}/mês</span>
              </div>
              <p className="mt-1 text-[11.5px] text-suave">
                {p.tipo === "livre" ? "À vontade" : `${p.cortesMes} ${p.cortesMes === 1 ? "corte" : "cortes"} no mês`} · {quantos}{" "}
                {quantos === 1 ? "assinante" : "assinantes"}
              </p>
              <div className="mt-1 flex items-end justify-between gap-2">
                <p className="text-[11.5px] text-suave">Inclui {simples.filter((s) => p.servicoIds.includes(s.id)).map((s) => s.nome).join(", ")}</p>
                <PlanoBotao plano={p} servicos={simples} />
              </div>
            </li>
          );
        })}
        <li className="grid">
          <PlanoBotao servicos={simples} />
        </li>
      </ul>

      <table className="w-full border-separate border-spacing-0 overflow-hidden rounded-[14px] border border-line bg-card">
        <thead>
          <tr>
            {["Assinante", "Plano", "Uso no mês", "Pagamento", "Situação"].map((c) => (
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
          {assinantes.map((a) => {
            const [situacao, cor] = SITUACAO[a.situacao];
            return (
              <tr key={a.id}>
                <td className={`${td} font-bold`}>{a.cliente}</td>
                <td className={td}>{a.plano}</td>
                <td className={td}>
                  <Uso assinante={a} />
                </td>
                <td className={td}>
                  {a.situacao === "cancelado" ? "—" : `${a.situacao === "vencido" ? "venceu" : "vence"} ${ddmm(a.venceEm)}`}
                </td>
                <td className={td}>
                  <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${cor}`}>{situacao}</span>
                </td>
                <td className={td}>{a.situacao !== "cancelado" && <AcoesAssinante assinante={a} />}</td>
              </tr>
            );
          })}
          {assinantes.length === 0 && (
            <tr>
              <td colSpan={6} className={`${td} text-center text-suave`}>
                Nenhum assinante ainda.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function Uso({ assinante: a }: { assinante: Assinante }) {
  if (a.situacao === "cancelado") return "—";
  if (a.cortesMes === null) return "à vontade";
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden className="flex gap-[3px]">
        {Array.from({ length: a.cortesMes }, (_, i) => (
          <i key={i} className={`size-[11px] rounded-[3px] ${i < a.usados ? "bg-[#2fb57d]" : "bg-[#e3e6ec]"}`} />
        ))}
      </span>
      {a.usados} de {a.cortesMes}
    </span>
  );
}
