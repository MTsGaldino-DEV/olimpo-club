"use client";

import {
  CalendarDays,
  ChartColumn,
  Crown,
  LogOut,
  MessageCircle,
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
  ["/painel/clientes", "Clientes", Users],
  ["/painel/conversas", "Conversas", MessageCircle],
  ["/painel/simulador", "Simulador", Smartphone],
  ["/painel/assinantes", "Assinantes", Crown],
  ["/painel/numeros", "Números", ChartColumn],
  ["/painel/ajustes", "Ajustes", Settings],
];

const item = "flex w-16 flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-semibold";
const apagado = "text-[#5b6272] hover:bg-bg";

export function Menu({ temPlano }: { temPlano: boolean }) {
  const caminho = usePathname();
  return (
    <nav aria-label="Menu do painel" className="flex w-[72px] shrink-0 flex-col items-center gap-1.5 border-r border-line bg-card py-3.5">
      {ITENS.filter(([href]) => temPlano || href !== "/painel/assinantes").map(([href, rotulo, Icone]) => {
        const atual = href === "/painel" ? caminho === href : caminho.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            title={rotulo}
            aria-label={rotulo}
            aria-current={atual ? "page" : undefined}
            className={`${item} ${atual ? "bg-[#eef2ff] text-[#3c5fd6]" : apagado}`}
          >
            <Icone aria-hidden className="size-[18px]" />
            {rotulo}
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
