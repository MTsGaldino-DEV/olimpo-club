import type { Metadata } from "next";
import { AoVivo } from "@/components/AoVivo";
import { AvisoDemo } from "@/components/AvisoDemo";
import { diaCurto } from "@/lib/rotulos";
import { contarPrecisaVoce } from "@/lib/servidor/conversas";
import { barbeariaDoDono } from "@/lib/servidor/painel";
import { contarFila } from "@/lib/servidor/painel-clientes";
import { BarraDemo } from "./BarraDemo";
import { Menu } from "./Menu";

export const metadata: Metadata = { title: "Painel · Olimpo Club" };

// O layout não protege as páginas: cada uma chama `barbeariaDoDono` também.
export default async function LayoutPainel({ children }: { children: React.ReactNode }) {
  const { db, barbearia, agora, temPlano } = await barbeariaDoDono();
  const { demo } = barbearia;
  const precisa = demo ? await contarPrecisaVoce(db, barbearia.id) : 0;
  const aEnviar = demo ? 0 : await contarFila(db, barbearia);
  return (
    <div className="bg-bg text-[13px] text-text [--foco:#4f7cf3]">
      {demo && <AvisoDemo />}
      <p className="mx-auto max-w-sm px-6 py-24 text-center text-base min-[1280px]:hidden">
        Abra o painel no computador. Ele foi feito para telas a partir de 1280 px.
      </p>
      {/* 1.5rem: altura do aviso de demonstração */}
      <div className={`hidden min-[1280px]:flex ${demo ? "min-h-[calc(100dvh-1.5rem)]" : "min-h-dvh"}`}>
        {/* o contador do menu vale em qualquer tela do painel */}
        {demo && <AoVivo barbeariaId={barbearia.id} tabelas={["conversas"]} />}
        <Menu demo={demo} temPlano={temPlano} precisa={precisa} aEnviar={aEnviar} />
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex items-center gap-2.5 border-b border-line bg-card px-[18px] py-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`data:image/svg+xml,${encodeURIComponent(barbearia.logoSvg)}`} alt="" className="size-9 rounded-full" />
            <p className="font-display text-base font-extrabold">{barbearia.nome}</p>
            {demo && <BarraDemo hoje={diaCurto(agora.slice(0, 10))} deslocamento={barbearia.deslocamentoDias} />}
          </header>
          <main className="min-w-0 flex-1">{children}</main>
        </div>
      </div>
    </div>
  );
}
