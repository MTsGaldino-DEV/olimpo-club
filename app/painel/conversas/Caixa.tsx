import Link from "next/link";
import { mascaraWhatsapp, quando } from "@/lib/rotulos";
import { POR_PAGINA, type Aba, type ItemCaixa } from "@/lib/servidor/conversas";

const ABAS: [Aba, string][] = [
  ["conversando", "Conversando"],
  ["precisa", "Precisa de você"],
  ["fechadas", "Fechadas"],
];

const VAZIA: Record<Aba, string> = {
  conversando: "Nenhuma conversa em andamento.",
  precisa: "Ninguém esperando por você.",
  fechadas: "Nenhuma conversa fechada.",
};

const url = (aba: Aba, pagina: number, id?: string) =>
  `/painel/conversas?aba=${aba}${pagina > 1 ? `&p=${pagina}` : ""}${id ? `&c=${id}` : ""}`;

export function Caixa({
  aba,
  pagina,
  itens,
  total,
  precisa,
  atual,
  hoje,
}: {
  aba: Aba;
  pagina: number;
  itens: ItemCaixa[];
  total: number;
  precisa: number;
  atual?: string;
  hoje: string;
}) {
  return (
    <section aria-label="Caixa de entrada" className="flex w-[360px] shrink-0 flex-col border-r border-line bg-card">
      <div className="flex items-center justify-between gap-2 px-4 pt-3.5">
        <h1 className="font-display text-lg font-extrabold">Conversas</h1>
        <Link href="/painel/agente" className="text-xs font-semibold text-[#3c5fd6]">
          Configurar agente
        </Link>
      </div>
      <nav aria-label="Situação das conversas" className="flex gap-1.5 border-b border-line px-4 py-2.5">
        {ABAS.map(([valor, rotulo]) => (
          <Link
            key={valor}
            href={url(valor, 1, atual)}
            aria-current={aba === valor ? "page" : undefined}
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${aba === valor ? "border-text bg-text text-white" : "border-line text-suave"}`}
          >
            {rotulo}
            {valor === "precisa" && precisa > 0 && (
              <span className="rounded-full bg-red px-1.5 text-[10px] font-bold text-white">{precisa}</span>
            )}
          </Link>
        ))}
      </nav>

      <ul className="min-h-0 flex-1 overflow-y-auto">
        {itens.map((c) => (
          <li key={c.id} className="border-b border-line">
            <Link
              href={url(aba, pagina, c.id)}
              aria-current={c.id === atual ? "true" : undefined}
              className={`block px-4 py-2.5 ${c.id === atual ? "bg-[#eef2ff]" : "hover:bg-bg"}`}
            >
              <span className="flex items-baseline justify-between gap-2">
                <b className="truncate">{c.nome ?? mascaraWhatsapp(c.whatsapp)}</b>
                {c.ultima && (
                  <span className="shrink-0 text-[11px] text-suave">
                    {quando(c.ultima.em.slice(0, 10), c.ultima.em.slice(11), hoje)}
                  </span>
                )}
              </span>
              <span className="block truncate text-xs text-suave">
                {c.ultima ? `${c.ultima.autor === "cliente" ? "" : "Você: "}${c.ultima.texto}` : "Sem mensagens"}
              </span>
              {c.motivo && c.estado === "precisa_voce" && (
                <span className="mt-1 inline-block rounded-full bg-[#fdecec] px-2 py-0.5 text-[10.5px] font-bold text-[#c23a3e]">
                  {c.motivo}
                </span>
              )}
            </Link>
          </li>
        ))}
        {itens.length === 0 && <li className="px-4 py-6 text-center text-suave">{VAZIA[aba]}</li>}
      </ul>

      {total > POR_PAGINA && (
        <nav aria-label="Páginas" className="flex items-center justify-between border-t border-line px-4 py-2 text-xs font-semibold">
          {pagina > 1 ? <Link href={url(aba, pagina - 1, atual)}>Anteriores</Link> : <span />}
          <span className="text-suave">
            Página {pagina} de {Math.ceil(total / POR_PAGINA)}
          </span>
          {pagina * POR_PAGINA < total ? <Link href={url(aba, pagina + 1, atual)}>Próximas</Link> : <span />}
        </nav>
      )}
    </section>
  );
}
