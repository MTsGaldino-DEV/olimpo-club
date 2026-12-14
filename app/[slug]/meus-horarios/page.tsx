import { barbeariaDoSlug } from "../barbearia";
import { MeusHorarios } from "./MeusHorarios";

export default async function Pagina({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ w?: string | string[] }>;
}) {
  const b = await barbeariaDoSlug((await params).slug);
  const { w } = await searchParams;
  return <MeusHorarios slug={b.slug} nome={b.nome} logoSvg={b.logoSvg} whatsappInicial={typeof w === "string" ? w : ""} />;
}
