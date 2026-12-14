import { AoVivo } from "@/components/AoVivo";
import { carregarCaixa, carregarConversa, contarPrecisaVoce, type Aba } from "@/lib/servidor/conversas";
import { barbeariaDoDono } from "@/lib/servidor/painel";
import { Caixa } from "./Caixa";
import { Conversa } from "./Conversa";

const ABAS: Aba[] = ["conversando", "precisa", "fechadas"];

export default async function Conversas({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { db, barbearia, agora } = await barbeariaDoDono();
  const q = await searchParams;
  const aba = ABAS.find((a) => a === q.aba) ?? "conversando";
  const pagina = Math.max(1, Math.trunc(Number(q.p)) || 1);
  const [caixa, precisa, aberta] = await Promise.all([
    carregarCaixa(db, barbearia.id, aba, pagina),
    contarPrecisaVoce(db, barbearia.id),
    carregarConversa(db, barbearia.id, q.c),
  ]);
  const hoje = agora.slice(0, 10);

  return (
    // 1.5rem do aviso de demonstração e 61px do cabeçalho: só as listas rolam
    <div className="flex h-[calc(100dvh-1.5rem-61px)] min-h-[420px]">
      {/* `conversas` já é assinada pelo layout */}
      <AoVivo barbeariaId={barbearia.id} tabelas={["mensagens"]} />
      <Caixa aba={aba} pagina={pagina} {...caixa} precisa={precisa} atual={aberta?.id} hoje={hoje} />
      {aberta ? (
        // a chave descarta o rascunho e o recado ao trocar de conversa
        <Conversa key={aberta.id} conversa={aberta} hoje={hoje} />
      ) : (
        <p className="m-auto text-suave">Escolha uma conversa.</p>
      )}
    </div>
  );
}
