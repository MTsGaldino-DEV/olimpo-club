// Rota pública de agendamento. A origem é sempre "cliente"; o encaixe fora da grade é só do painel.
import { cookieDoAparelho, idsDoAparelho } from "@/lib/aparelho";
import { limparWhatsapp } from "@/lib/horarios";
import { lerPedido } from "@/lib/pedido";
import { agendar } from "@/lib/servidor/agendar";
import { cadastroDoAparelho, carregarBarbearia, carregarProximos } from "@/lib/servidor/carregar";
import { criarAdmin } from "@/lib/supabase/admin";

const erro = (mensagem: string, status = 400) => Response.json({ erro: "invalido", mensagem }, { status });

/**
 * Próximos horários do número. Número desconhecido responde igual a um sem horário: lista vazia.
 * Barbearia real: só os marcados neste aparelho.
 */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const numero = limparWhatsapp(new URL(request.url).searchParams.get("w") ?? "");
  if (!numero) return Response.json({ mensagem: "WhatsApp inválido" }, { status: 400 });

  const db = criarAdmin();
  const barbearia = await carregarBarbearia(db, { slug: (await params).slug });
  if (!barbearia?.ativa) return erro("Barbearia não encontrada.", 404);

  let proximos = await carregarProximos(db, barbearia, numero);
  if (!barbearia.demo) {
    const daqui = idsDoAparelho(request, barbearia);
    proximos = proximos.filter((h) => daqui.includes(h.id));
  }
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

  // sem nome, só o aparelho do cadastro: para os outros a resposta não muda se o número já é cliente
  const { cliente } = pedido;
  if (
    !barbearia.demo &&
    "whatsapp" in cliente &&
    !cliente.nome?.trim() &&
    !(await cadastroDoAparelho(db, barbearia.id, cliente.whatsapp, idsDoAparelho(request, barbearia)))
  )
    return erro("Informe o nome, com 2 a 60 caracteres.");

  const r = await agendar(db, { ...pedido, barbeariaId: barbearia.id, origem: "cliente" });
  if (r.ok)
    return Response.json(
      { agendamento: r.agendamento },
      {
        status: 201,
        headers: barbearia.demo ? undefined : { "set-cookie": cookieDoAparelho(request, barbearia, r.agendamento.id) },
      },
    );
  return Response.json({ erro: r.erro, mensagem: r.mensagem }, { status: r.erro === "ocupado" ? 409 : 400 });
}
