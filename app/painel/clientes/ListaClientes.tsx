import Link from "next/link";
import { quando } from "@/lib/rotulos";
import type { Automacao } from "@/lib/servidor/automacoes";
import { LISTAS, POR_PAGINA, type LinhaCliente, type Lista } from "@/lib/servidor/painel-clientes";
import { RodarAgora } from "./Abas";

const NOMES: Record<Lista, string> = {
  revisar: "Para revisar",
  sequencia: "Na sequência",
  responderam: "Responderam",
  voltaram: "Voltaram",
  sem_resposta: "Sem resposta",
  pararam: "Pediram para parar",
};

const th = "border-b border-line bg-[#fafbfc] px-2.5 py-2 text-left text-[11px] font-semibold text-suave";
const td = "border-b border-line px-2.5 py-2.5 text-[12.5px]";
const chip = "rounded-full px-2 py-0.5 text-[10.5px] font-bold";

export function ListaClientes({
  automacao: a,
  lista,
  pagina,
  atual,
  hoje,
  linhas,
  contagens,
  demo,
}: {
  automacao: Automacao;
  lista: Lista;
  pagina: number;
  atual?: string;
  hoje: string;
  linhas: LinhaCliente[];
  contagens: Record<Lista, number>;
  demo: boolean;
}) {
  const url = (l: Lista, p: number, c?: string) =>
    `/painel/clientes/${a.tipo}?lista=${l}${p > 1 ? `&p=${p}` : ""}${c ? `&c=${c}` : ""}`;
  const nome = (l: Lista) => (l === "revisar" && a.modo === "manual" ? "Devidos hoje" : NOMES[l]);
  const aberta = lista === "revisar" || lista === "sequencia";
  const comRitmo = a.tipo === "sumido";
  const colunas = ["Cliente", "Último corte", ...(comRitmo ? ["Ritmo"] : []), "Passo", "Próximo envio", "Mensagem"];

  return (
    <>
      <div className="mb-3 flex items-start justify-between gap-3">
        <nav aria-label="Listas de clientes" className="flex flex-wrap gap-1.5">
          {/* barbearia real não tem caixa de entrada: a resposta chega no WhatsApp do dono */}
          {LISTAS.filter((l) => demo || l !== "responderam").map((l) => (
            <Link
              key={l}
              href={url(l, 1)}
              aria-current={l === lista ? "page" : undefined}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${l === lista ? "border-text bg-text text-white" : "border-line bg-card text-suave"}`}
            >
              {nome(l)}
              <span className={`rounded-full px-1.5 text-[10px] font-bold ${l === lista ? "bg-white/20" : "bg-bg"}`}>{contagens[l]}</span>
            </Link>
          ))}
        </nav>
        <RodarAgora demo={demo} />
      </div>

      <table className="w-full border-separate border-spacing-0 overflow-hidden rounded-[14px] border border-line bg-card">
        <thead>
          <tr>
            {colunas.map((c) => (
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
          {linhas.map((l) => (
            <tr key={l.id} className={l.clienteId === atual ? "bg-[#eef2ff]" : undefined}>
              <td className={td}>
                <b className="block">{l.nome}</b>
                <span className="text-[11px] text-suave">
                  {l.barbeiro ? `${l.barbeiro} · ` : ""}
                  {l.visitas} {l.visitas === 1 ? "visita" : "visitas"}
                </span>
              </td>
              <td className={td}>
                {l.diasSemCorte === null ? "—" : l.diasSemCorte === 0 ? "hoje" : `há ${l.diasSemCorte} ${l.diasSemCorte === 1 ? "dia" : "dias"}`}
              </td>
              {comRitmo && <td className={td}>{l.ritmo}</td>}
              <td className={`${td} whitespace-nowrap`}>
                <span aria-hidden className="mr-1.5 inline-flex gap-[3px]">
                  {Array.from({ length: l.total }, (_, i) => (
                    <i key={i} className={`h-1.5 w-2.5 rounded-full ${i < l.passo ? "bg-[#4f7cf3]" : "bg-[#e3e6ec]"}`} />
                  ))}
                </span>
                {l.passo} de {l.total}
              </td>
              <td className={td}>
                {lista === "responderam" ? "pausado" : l.proximo ? quando(l.proximo.slice(0, 10), l.proximo.slice(11), hoje) : "—"}
              </td>
              <td className={td}>
                <Mensagem linha={l} semEnvio={!aberta || a.modo === "manual"} />
              </td>
              <td className={`${td} whitespace-nowrap text-right`}>
                <Link
                  href={url(lista, pagina, l.clienteId)}
                  aria-label={`Abrir ${l.nome}`}
                  className="inline-block rounded-[10px] border border-line bg-card px-3 py-1.5 text-xs font-semibold"
                >
                  Abrir
                </Link>
              </td>
            </tr>
          ))}
          {linhas.length === 0 && (
            <tr>
              <td colSpan={colunas.length + 1} className={`${td} text-center text-suave`}>
                Ninguém nesta lista.
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {contagens[lista] > POR_PAGINA && (
        <nav aria-label="Páginas" className="mt-2 flex items-center justify-between text-xs font-semibold">
          {pagina > 1 ? <Link href={url(lista, pagina - 1)}>Anteriores</Link> : <span />}
          <span className="text-suave">
            Página {pagina} de {Math.ceil(contagens[lista] / POR_PAGINA)}
          </span>
          {pagina * POR_PAGINA < contagens[lista] ? <Link href={url(lista, pagina + 1)}>Próximas</Link> : <span />}
        </nav>
      )}
    </>
  );
}

function Mensagem({ linha: l, semEnvio }: { linha: LinhaCliente; semEnvio: boolean }) {
  if (l.resposta) return <span className="line-clamp-2 max-w-[220px] text-[11.5px] text-suave">“{l.resposta.texto}”</span>;
  if (semEnvio || !l.mensagem) return "—";
  if (l.mensagem.falta) return <span className={`${chip} bg-[#fdecec] text-[#c23a3e]`}>falta preencher {l.mensagem.falta}</span>;
  if (l.mensagem.editada) return <span className={`${chip} bg-[#fff6e5] text-[#8a5a00]`}>editada por você</span>;
  return <span className={`${chip} bg-[#f0f1f4] text-suave`}>padrão</span>;
}
