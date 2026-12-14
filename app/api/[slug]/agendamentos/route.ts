// Rota pública de agendamento. A origem é sempre "cliente"; o encaixe fora da grade é só do painel.
import { limparWhatsapp } from "@/lib/horarios";
import { lerPedido } from "@/lib/pedido";
import { agendar } from "@/lib/servidor/agendar";
import { carregarBarbearia, carregarProximos } from "@/lib/servidor/carregar";
import { criarAdmin } from "@/lib/supabase/admin";

const erro = (mensagem: string, status = 400) => Response.json({ erro: "invalido", mensagem }, { status });

/** Próximos horários do número. Número desconhecido responde igual a um sem horário: lista vazia. */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const numero = limparWhatsapp(new URL(request.url).searchParams.get("w") ?? "");
  if (!numero) return Response.json({ mensagem: "WhatsApp inválido" }, { status: 400 });

  const db = criarAdmin();
  const barbearia = await carregarBarbearia(db, { slug: (await params).slug });
  if (!barbearia?.ativa) return erro("Barbearia não encontrada.", 404);

  const proximos = await carregarProximos(db, barbearia, numero);
  return Response.json(
    proximos.map(({ id, inicio, barbeiro, servicos, total }) => ({ id, inicio, barbeiro, servicos, total })),
  );
}

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const pedido = lerPedido(await request.json().catch(() => null));
  if (!pedido) return erro("Pedido inválido.");

  const db = criarAdmin();
  const barbearia = await carregarBarbearia(db, { slug: (await params).slug });
  if (!barbearia?.ativa) return erro("Barbearia não encontrada.", 404);

  const r = await agendar(db, { ...pedido, barbeariaId: barbearia.id, origem: "cliente" });
  if (r.ok) return Response.json({ agendamento: r.agendamento }, { status: 201 });
  return Response.json({ erro: r.erro, mensagem: r.mensagem }, { status: r.erro === "ocupado" ? 409 : 400 });
}
