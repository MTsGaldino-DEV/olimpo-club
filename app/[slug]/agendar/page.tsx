import Link from "next/link";
import { redirect } from "next/navigation";
import { addDias, limparWhatsapp } from "@/lib/horarios";
import { agoraDemo } from "@/lib/relogio";
import { carregarCatalogo, carregarOcupacao, carregarProximos } from "@/lib/servidor/carregar";
import { criarAdmin } from "@/lib/supabase/admin";
import { barbeariaDoSlug } from "../barbearia";
import { Indisponivel } from "../Indisponivel";
import { Fluxo } from "./Fluxo";

export default async function Agendar({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ remarcar?: string | string[]; w?: string | string[] }>;
}) {
  const b = await barbeariaDoSlug((await params).slug); // já espera o pedido: o "agora" é por acesso
  if (!b.ativa) return <Indisponivel />;
  const db = criarAdmin();
  const { barbeiros, servicos } = await carregarCatalogo(db, b.id);
  if (!barbeiros.length || !servicos.length) redirect(`/${b.slug}`);
  const agora = agoraDemo(b.deslocamentoDias);
  const hoje = agora.slice(0, 10);

  // `?remarcar=` só vale para um horário marcado, futuro e do próprio número
  const { remarcar, w } = await searchParams;
  const numero = typeof w === "string" ? limparWhatsapp(w) : null;
  const alvo =
    remarcar !== undefined && numero ? (await carregarProximos(db, b, numero)).find((a) => a.id === remarcar) : undefined;
  if (remarcar !== undefined && !alvo)
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-4 px-4 text-center">
        <p role="alert">Agendamento não encontrado.</p>
        <Link
          href={`/${b.slug}/meus-horarios${numero ? `?w=${numero}` : ""}`}
          className="grid h-[52px] w-full place-items-center rounded-2xl border border-white/10 text-[15px] font-semibold"
        >
          Meus horários
        </Link>
      </main>
    );

  // o horário que está sendo movido não ocupa a agenda dele mesmo
  const ocupacao = await carregarOcupacao(db, b.id, hoje, addDias(hoje, 60), alvo?.id);
  // página pública: vai para o navegador só o que as telas desenham (ocupação sem cliente)
  return (
    <Fluxo
      barbearia={{
        slug: b.slug,
        nome: b.nome,
        logoSvg: b.logoSvg,
        expediente: b.expediente,
        local: [b.endereco, b.cidade].filter(Boolean).join(", "),
      }}
      barbeiros={barbeiros}
      servicos={servicos}
      ocupacao={ocupacao}
      agora={agora}
      remarcar={
        alvo && {
          agendamentoId: alvo.id,
          whatsapp: numero!,
          barbeiroId: alvo.barbeiroId,
          servicos: alvo.servicos.join(" + "),
          min: alvo.min,
          // a página não recebe o cookie: em barbearia real começa na tabela e a tela confere o preço do aparelho
          total: b.demo ? alvo.total : alvo.tabela,
          conferir: !b.demo,
        }
      }
    />
  );
}
