"use client";

import {
  CalendarDays,
  ChartColumn,
  Crown,
  LogOut,
  MessageCircle,
  Repeat,
  Send,
  Settings,
  Smartphone,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { sair } from "@/app/login/acoes";

const ITENS: [href: string, rotulo: string, Icone: LucideIcon][] = [
  ["/painel", "Agenda", CalendarDays],
  ["/painel/enviar", "Enviar hoje", Send],
  ["/painel/cadastro", "Clientes", Users],
  ["/painel/clientes", "Retorno", Repeat],
  ["/painel/conversas", "Conversas", MessageCircle],
  ["/painel/simulador", "Simulador", Smartphone],
  ["/painel/assinantes", "Assinantes", Crown],
  ["/painel/numeros", "Números", ChartColumn],
  ["/painel/ajustes", "Ajustes", Settings],
];

const SO_DEMO = ["/painel/conversas", "/painel/simulador"];
const SO_REAL = "/painel/enviar";

const item = "relative flex w-16 flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-semibold";
const apagado = "text-suave hover:bg-bg";

export function Menu({ demo, temPlano, precisa, aEnviar }: { demo: boolean; temPlano: boolean; precisa: number; aEnviar: number }) {
  const caminho = usePathname();
  return (
    <nav aria-label="Menu do painel" className="flex w-[72px] shrink-0 flex-col items-center gap-1.5 border-r border-line bg-card py-3.5">
      {ITENS.filter(
        ([href]) =>
          (temPlano || href !== "/painel/assinantes") && (demo ? href !== SO_REAL : !SO_DEMO.includes(href)),
      ).map(([href, rotulo, Icone]) => {
        // Configurar agente fica dentro de Conversas
        const onde = caminho === "/painel/agente" ? "/painel/conversas" : caminho;
        const atual = href === "/painel" ? onde === href : onde.startsWith(href);
        const esperando = href === "/painel/conversas" ? precisa : href === SO_REAL ? aEnviar : 0;
        const detalhe =
          href === SO_REAL
            ? `${esperando} ${esperando === 1 ? "mensagem" : "mensagens"}`
            : `${esperando} ${esperando === 1 ? "precisa" : "precisam"} de você`;
        const nome = esperando ? `${rotulo}: ${detalhe}` : rotulo;
        return (
          <Link
            key={href}
            href={href}
            title={nome}
            aria-label={nome}
            aria-current={atual ? "page" : undefined}
            className={`${item} ${atual ? "bg-[#eef2ff] text-[#3c5fd6]" : apagado}`}
          >
            <Icone aria-hidden className="size-[18px]" />
            {rotulo}
            {esperando > 0 && (
              <span aria-hidden className="absolute right-2 top-0.5 grid h-[15px] min-w-[15px] place-items-center rounded-full bg-red px-1 text-[9px] font-bold text-white">
                {esperando > 99 ? "99+" : esperando}
              </span>
            )}
          </Link>
        );
      })}
      <form action={sair} className="mt-auto">
        <button type="submit" title="Sair" aria-label="Sair" className={`${item} ${apagado} cursor-pointer`}>
          <LogOut aria-hidden className="size-[18px]" />
          Sair
        </button>
      </form>
    </nav>
  );
}
