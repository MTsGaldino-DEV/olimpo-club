import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { situacaoDoDia } from "@/lib/horarios";
import { hojeDemo } from "@/lib/relogio";
import { carregarCatalogo } from "@/lib/servidor/carregar";
import { criarAdmin } from "@/lib/supabase/admin";
import { barbeariaDoSlug } from "./barbearia";
import { Indisponivel } from "./Indisponivel";
import { Topo } from "./Topo";

const botao = "flex h-[52px] items-center justify-center gap-2 rounded-2xl text-[15px]";
const FUNDO =
  "linear-gradient(180deg, rgb(13 13 15 / .2), #0d0d0f 62%), radial-gradient(120% 70% at 70% 10%, color-mix(in srgb, var(--accent) 22%, #0d0d0f), #0d0d0f 70%)";

export default async function Biolink({ params }: { params: Promise<{ slug: string }> }) {
  const b = await barbeariaDoSlug((await params).slug);
  if (!b.ativa) return <Indisponivel />;
  const { barbeiros, servicos } = await carregarCatalogo(criarAdmin(), b.id);
  const agendaPronta = barbeiros.length > 0 && servicos.length > 0;
  // o dono edita os links: só entra endereço http(s), nunca `javascript:` e afins
  const links = b.links.filter((l) => /^https?:\/\//i.test(l.url));
  return (
    <main className="flex flex-1 flex-col px-[18px] pt-[18px] pb-7" style={{ backgroundImage: FUNDO }}>
      <Topo nome={b.nome} logoSvg={b.logoSvg} cidade={b.cidade} />

      <h1 className="mt-auto pt-10 font-display text-[38px] leading-[1.05] font-extrabold">
        Garanta sua <em className="text-accent not-italic">cadeira</em>
      </h1>
      <p className="mt-1.5 text-[12.5px] leading-[1.45] text-mute">
        {agendaPronta
          ? "Escolha o barbeiro, o dia e o horário. Leva menos de um minuto."
          : "A agenda online ainda está sendo preparada."}
      </p>
      <p className="mt-3.5 flex flex-wrap gap-x-2 text-xs text-mute">
        {b.avaliacoes > 0 && <b className="text-accent">★ {b.nota.toFixed(1).replace(".", ",")}</b>}
        <span>
          {b.avaliacoes > 0 && `${b.avaliacoes} avaliações · `}
          {situacaoDoDia(b.expediente, hojeDemo(b.deslocamentoDias))}
        </span>
      </p>

      {agendaPronta && (
        <Link href={`/${b.slug}/agendar`} className={`${botao} mt-5 bg-accent font-bold text-ink`}>
          Agendar horário
          <ArrowRight aria-hidden className="size-4" />
        </Link>
      )}
      <Link href={`/${b.slug}/meus-horarios`} className={`${botao} ${agendaPronta ? "mt-2.5" : "mt-5"} border border-white/10 font-semibold`}>
        Meus horários
      </Link>

      {links.length > 0 && (
        <ul className="mt-5 flex flex-wrap justify-center gap-x-5 gap-y-2 text-[13px] text-mute">
          {links.map((l) => (
            <li key={l.rotulo + l.url}>
              <a href={l.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                {l.rotulo}
              </a>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
