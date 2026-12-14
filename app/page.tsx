import { CalendarCheck, CalendarDays, ChartColumn, Crown, MessageCircle, Send, type LucideIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { linkVendas } from "@/lib/vendas";
import { ExemploAgenda } from "./ExemploAgenda";
import { Marca } from "./Marca";

export const metadata: Metadata = {
  title: "Olimpo Club · agenda para barbearias",
  description: "Agenda online para o cliente e controle de retorno para a sua barbearia.",
};

const botao = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-6 py-3 font-semibold";
const cheio = `${botao} bg-brand`;
const vazado = `${botao} border-2 border-text`;
const titulo = "font-display text-3xl font-extrabold tracking-tight text-balance sm:text-4xl";
const faixa = "mx-auto w-full max-w-6xl px-5";

const FUNCOES: [Icone: LucideIcon, nome: string, texto: string][] = [
  [CalendarCheck, "Agenda online para o cliente", "Ele abre o seu link no celular e escolhe serviço, barbeiro e horário. Não precisa baixar aplicativo."],
  [CalendarDays, "Painel da agenda", "No computador, o dia de cada barbeiro numa tela só. Encaixe quem chegou sem marcar e bloqueie o almoço."],
  [Crown, "Assinantes", "Para quem vende plano mensal: quem assina, quanto já usou e quando vence."],
  [ChartColumn, "Números do mês", "Atendimentos, faturamento e ticket médio, no total e por barbeiro."],
];

const PASSOS: [nome: string, texto: string][] = [
  ["Fale com a gente", "Conte o nome e a cidade da sua barbearia."],
  ["Criamos sua conta", "Você recebe o acesso e ajusta serviços, barbeiros e horários."],
  ["Divulgue o link", "Coloque na bio do Instagram e no status do WhatsApp para os clientes marcarem."],
];

export default async function Inicio() {
  await connection(); // o número de vendas é lido a cada visita, não fica preso ao build
  const contato = linkVendas(process.env.WHATSAPP_VENDAS, "Oi! Quero o Olimpo Club na minha barbearia.");

  return (
    <div className="bg-bg text-text [--foco:#4f7cf3]">
      <header className={`${faixa} flex items-center justify-between py-4`}>
        <Marca />
        <Link href="/login" className="rounded-xl border border-line bg-card px-5 py-2.5 text-sm font-semibold">
          Entrar
        </Link>
      </header>

      <main>
        <section className={`${faixa} grid items-center gap-10 pt-8 pb-16 lg:grid-cols-[1.2fr_1fr] lg:gap-16 lg:pt-14 lg:pb-24`}>
          <div>
            <h1 className="font-display text-[2.75rem] leading-[1.02] font-extrabold tracking-tight text-balance sm:text-6xl lg:text-7xl">
              <span className="block">O cliente marca sozinho.</span> <span className="block">Você só corta.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg text-suave">
              Agenda online e controle de clientes para barbearia. Você divulga um link e cada horário marcado aparece no seu
              painel.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              {contato && (
                <a href={contato} className={cheio}>
                  <MessageCircle aria-hidden className="size-5" />
                  Falar com a gente
                </a>
              )}
              <Link href="/navalha" className={contato ? vazado : cheio}>
                Ver um exemplo
              </Link>
            </div>
          </div>
          <ExemploAgenda />
        </section>

        <section className="border-y border-line bg-card py-16 lg:py-24">
          <div className={faixa}>
            <h2 className={titulo}>O que o sistema faz</h2>
            <div className="mt-10 grid gap-10 lg:grid-cols-2 lg:gap-16">
              <div className="flex flex-col rounded-3xl bg-text p-6 text-white sm:p-8">
                <h3 className="font-display text-2xl font-extrabold text-balance">Chame de volta o cliente que sumiu</h3>
                <p className="mt-3 text-white/80">
                  O sistema percebe quem passou do tempo de voltar e deixa a mensagem pronta. Você confere e envia pelo seu
                  próprio WhatsApp.
                </p>
                <figure className="mt-auto pt-6">
                  <blockquote className="ml-auto max-w-[19rem] rounded-2xl rounded-br-sm bg-[#d9f7d0] px-4 py-3 text-text">
                    E aí, Carlos! Já passou da hora daquele corte. Tenho sex 15:00 ou sáb 10:00. Qual fica melhor?
                  </blockquote>
                  <figcaption className="mt-2 flex items-center justify-end gap-1.5 text-xs text-white/70">
                    <Send aria-hidden className="size-3.5" />
                    Exemplo de mensagem
                  </figcaption>
                </figure>
              </div>
              <ul className="divide-y divide-line">
                {FUNCOES.map(([Icone, nome, texto]) => (
                  <li key={nome} className="flex gap-4 py-5 first:pt-0 last:pb-0">
                    <Icone aria-hidden className="mt-0.5 size-6 shrink-0" />
                    <div>
                      <h3 className="font-display text-lg font-extrabold">{nome}</h3>
                      <p className="mt-1 text-suave">{texto}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className={`${faixa} py-16 lg:py-24`}>
          <h2 className={titulo}>Como começar</h2>
          <ol className="mt-10 grid gap-8 md:grid-cols-3">
            {PASSOS.map(([nome, texto], i) => (
              <li key={nome} className="border-t-4 border-brand pt-4">
                <span aria-hidden className="font-display text-4xl font-extrabold tabular-nums">
                  {i + 1}
                </span>
                <h3 className="mt-2 font-display text-lg font-extrabold">{nome}</h3>
                <p className="mt-1 text-suave">{texto}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="bg-brand py-16 [--foco:var(--color-text)]">
          <div className={`${faixa} flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between`}>
            <div>
              <h2 className={titulo}>Veja como o seu cliente vai marcar</h2>
              <p className="mt-3 max-w-md">Abra a barbearia de exemplo e marque um horário. São poucos toques.</p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              {contato && (
                <a href={contato} className={`${botao} bg-text text-white`}>
                  <MessageCircle aria-hidden className="size-5" />
                  Falar com a gente
                </a>
              )}
              <Link href="/navalha" className={vazado}>
                Ver um exemplo
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className={`${faixa} flex items-center justify-between py-8 text-sm`}>
        <Marca />
        <Link href="/login" className="font-semibold underline underline-offset-4">
          Entrar
        </Link>
      </footer>
    </div>
  );
}
