import Link from "next/link";
import { mascaraWhatsapp } from "@/lib/rotulos";
import { barbeariaDoDono } from "@/lib/servidor/painel";
import { listarClientes } from "@/lib/servidor/painel-cadastro";
import { POR_PAGINA } from "@/lib/servidor/painel-clientes";
import { NovoCliente } from "./ClienteForm";
import { Importar } from "./Importar";

const th = "border-b border-line bg-[#fafbfc] px-3 py-2 text-left text-[11px] font-semibold text-suave";
const td = "border-b border-line px-3 py-2.5 text-[12.5px]";

export default async function Cadastro({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { db, barbearia, agora } = await barbeariaDoDono();
  const q = await searchParams;
  const busca = typeof q.q === "string" ? q.q : "";
  const { clientes, total, pagina } = await listarClientes(db, barbearia.id, { busca, pagina: q.p });
  const url = (p: number) => `/painel/cadastro?${new URLSearchParams({ ...(busca && { q: busca }), p: String(p) })}`;

  return (
    <div className="px-5 py-[18px]">
      <div className="mb-3.5 flex items-center justify-between gap-2">
        <h1 className="font-display text-lg font-extrabold">Clientes</h1>
        <div className="flex gap-2">
          <Importar />
          <NovoCliente hoje={agora.slice(0, 10)} />
        </div>
      </div>

      <div className="mb-3 flex items-center justify-between gap-3">
        {/* GET comum: a busca fica no endereço e volta para a página 1 */}
        <form action="/painel/cadastro" role="search" className="flex gap-2">
          <input
            key={busca}
            type="search"
            name="q"
            maxLength={60}
            defaultValue={busca}
            aria-label="Buscar por nome ou número"
            placeholder="Buscar por nome ou número"
            className="w-[280px] rounded-[10px] border border-line bg-card px-2.5 py-1.5 font-medium"
          />
          <button type="submit" className="cursor-pointer rounded-[10px] border border-line bg-card px-3 py-1.5 text-xs font-semibold">
            Buscar
          </button>
        </form>
        <p className="text-suave">
          {total} {total === 1 ? "cliente" : "clientes"}
        </p>
      </div>

      <table className="w-full border-separate border-spacing-0 overflow-hidden rounded-[14px] border border-line bg-card">
        <thead>
          <tr>
            {["Nome", "WhatsApp", "Nascimento"].map((c) => (
              <th key={c} scope="col" className={th}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {clientes.map((c) => (
            <tr key={c.id}>
              <td className={td}>
                <Link href={`/painel/cadastro/${c.id}`} className="font-bold underline underline-offset-4">
                  {c.nome}
                </Link>
              </td>
              <td className={td}>{mascaraWhatsapp(c.whatsapp)}</td>
              <td className={td}>{c.nascimento?.split("-").reverse().join("/") ?? "—"}</td>
            </tr>
          ))}
          {clientes.length === 0 && (
            <tr>
              <td colSpan={3} className={`${td} text-center text-suave`}>
                {total === 0 && !busca ? "Nenhum cliente ainda. Importe a sua lista ou cadastre o primeiro." : "Ninguém encontrado."}
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {total > POR_PAGINA && (
        <nav aria-label="Páginas" className="mt-2 flex items-center justify-between text-xs font-semibold">
          {pagina > 1 ? <Link href={url(pagina - 1)}>Anteriores</Link> : <span />}
          <span className="text-suave">
            Página {pagina} de {Math.ceil(total / POR_PAGINA)}
          </span>
          {pagina * POR_PAGINA < total ? <Link href={url(pagina + 1)}>Próximas</Link> : <span />}
        </nav>
      )}
    </div>
  );
}
