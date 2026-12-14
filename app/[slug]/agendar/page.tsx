import { addDias } from "@/lib/horarios";
import { agoraDemo } from "@/lib/relogio";
import { carregarCatalogo, carregarOcupacao } from "@/lib/servidor/carregar";
import { criarAdmin } from "@/lib/supabase/admin";
import { barbeariaDoSlug } from "../barbearia";
import { Fluxo } from "./Fluxo";

export default async function Agendar({ params }: { params: Promise<{ slug: string }> }) {
  const b = await barbeariaDoSlug((await params).slug); // já espera o pedido: o "agora" é por acesso
  const db = criarAdmin();
  const agora = agoraDemo(b.deslocamentoDias);
  const hoje = agora.slice(0, 10);
  const [{ barbeiros, servicos }, ocupacao] = await Promise.all([
    carregarCatalogo(db, b.id),
    carregarOcupacao(db, b.id, hoje, addDias(hoje, 60)),
  ]);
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
    />
  );
}
