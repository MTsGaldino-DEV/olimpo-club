import Form from "next/form";
import Link from "next/link";
import { AoVivo } from "@/components/AoVivo";
import { mascaraWhatsapp, whatsappCompleto } from "@/lib/rotulos";
import { carregarChat, carregarContatos } from "@/lib/servidor/conversas";
import { barbeariaDoDono } from "@/lib/servidor/painel";
import { botaoEscuro, campo, rotulo } from "../agenda/Dialogo";
import { Simulador } from "./Simulador";

const texto = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

export default async function PaginaSimulador({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { db, barbearia, agora } = await barbeariaDoDono();
  const q = await searchParams;
  const busca = texto(q.q).slice(0, 60);
  const numero = whatsappCompleto(texto(q.n));
  const [contatos, chat] = await Promise.all([
    carregarContatos(db, barbearia.id, busca),
    numero ? carregarChat(db, barbearia.id, numero) : null,
  ]);
  const url = (n: string) => `/painel/simulador?n=${n}${busca ? `&q=${encodeURIComponent(busca)}` : ""}`;

  return (
    <div className="flex h-[calc(100dvh-1.5rem-61px)] min-h-[480px]">
      <AoVivo barbeariaId={barbearia.id} tabelas={["mensagens"]} />
      <section aria-label="Quem é o cliente" className="flex w-[320px] shrink-0 flex-col border-r border-line bg-card">
        <div className="grid gap-2.5 border-b border-line px-4 py-3.5">
          <h1 className="font-display text-lg font-extrabold">Simulador</h1>
          <p className="text-xs text-suave">Escolha um número e escreva como se fosse o cliente.</p>
          <Form action="/painel/simulador" key={`busca-${busca}`}>
            {numero && <input type="hidden" name="n" value={numero} />}
            <label className={rotulo}>
              Buscar cliente
              <input type="search" name="q" defaultValue={busca} placeholder="Nome ou WhatsApp" autoComplete="off" className={campo} />
            </label>
          </Form>
          <Form action="/painel/simulador" key={`novo-${numero}`}>
            <label className={rotulo}>
              Número novo
              <span className="flex items-end gap-2">
                <input type="tel" name="n" required placeholder="(33) 9 9999-9999" autoComplete="off" className={campo} />
                <button type="submit" className={botaoEscuro}>
                  Abrir
                </button>
              </span>
            </label>
          </Form>
          {texto(q.n) && !numero && (
            <p role="alert" className="text-xs font-semibold text-red">
              Número incompleto. Digite o DDD e o número.
            </p>
          )}
        </div>
        <ul aria-label="Clientes" className="min-h-0 flex-1 overflow-y-auto">
          {contatos.map((c) => (
            <li key={c.whatsapp} className="border-b border-line">
              <Link
                href={url(c.whatsapp)}
                aria-current={c.whatsapp === numero ? "true" : undefined}
                className={`block px-4 py-2 ${c.whatsapp === numero ? "bg-[#eef2ff]" : "hover:bg-bg"}`}
              >
                <b className="block truncate">{c.nome ?? "Número sem cadastro"}</b>
                <span className="text-xs text-suave">{mascaraWhatsapp(c.whatsapp)}</span>
              </Link>
            </li>
          ))}
          {contatos.length === 0 && <li className="px-4 py-6 text-center text-suave">Nenhum cliente encontrado.</li>}
        </ul>
      </section>

      <div className="flex min-w-0 flex-1 items-center justify-center p-5">
        {numero && chat ? (
          <Simulador key={numero} barbearia={barbearia.nome} whatsapp={numero} {...chat} hoje={agora.slice(0, 10)} />
        ) : (
          <p className="text-suave">Escolha um cliente ou digite um número novo.</p>
        )}
      </div>
    </div>
  );
}
