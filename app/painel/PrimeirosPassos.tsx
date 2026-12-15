import { Check } from "lucide-react";
import Link from "next/link";
import { linkDaBarbearia } from "@/lib/servidor/carregar";
import { CopiarLink } from "./ajustes/CopiarLink";

const passo = "flex items-start gap-3 rounded-[14px] border border-line bg-card p-3.5";
const numero = "grid size-6 shrink-0 place-items-center rounded-full bg-bg text-[11.5px] font-bold";

/** Toma o lugar da agenda enquanto a barbearia real não tem barbeiro e serviço ativos. */
export async function PrimeirosPassos({ slug, temBarbeiro, temServico }: { slug: string; temBarbeiro: boolean; temServico: boolean }) {
  const link = await linkDaBarbearia(slug);
  const passos = [
    { ancora: "dados", titulo: "Dados da barbearia", texto: "Nome, endereço, cor e links da sua página." },
    { ancora: "barbeiros", titulo: "Barbeiros", texto: "Quem atende. Cada um tem a própria coluna na agenda.", feito: temBarbeiro },
    { ancora: "servicos", titulo: "Serviços", texto: "O que você faz, quanto custa e quanto tempo leva.", feito: temServico },
    { ancora: "expediente", titulo: "Expediente", texto: "Os dias e horários em que a barbearia abre." },
  ];
  return (
    <div className="max-w-[640px] px-5 py-[18px]">
      <h1 className="font-display text-lg font-extrabold">Primeiros passos</h1>
      <p className="mt-1 mb-3.5 text-suave">A agenda aparece aqui quando houver pelo menos um barbeiro e um serviço ativos.</p>
      <ol className="grid gap-2.5">
        {passos.map((p, i) => (
          <li key={p.ancora} className={passo}>
            <span aria-hidden className={numero}>
              {p.feito ? <Check className="size-3.5" /> : i + 1}
            </span>
            <div>
              <Link href={`/painel/ajustes#${p.ancora}`} className="font-bold underline underline-offset-4">
                {p.titulo}
              </Link>
              {p.feito && <span className="ml-2 text-[11.5px] font-semibold text-[#1b7a52]">Feito</span>}
              <p className="text-suave">{p.texto}</p>
            </div>
          </li>
        ))}
        <li className={passo}>
          <span aria-hidden className={numero}>
            {passos.length + 1}
          </span>
          <div className="min-w-0 flex-1">
            <p className="mb-1.5 font-bold">Copie o link e mande para os clientes</p>
            <CopiarLink link={link} />
          </div>
        </li>
      </ol>
    </div>
  );
}
