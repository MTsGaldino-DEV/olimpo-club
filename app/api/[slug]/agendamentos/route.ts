// Rota pública de agendamento. A origem é sempre "cliente"; o encaixe fora da grade é só do painel.
import { cadastro, cookieDoAparelho, idsDoAparelho } from "@/lib/aparelho";
import { limparWhatsapp } from "@/lib/horarios";
import { lerPedido } from "@/lib/pedido";
import { agendar, semPlano } from "@/lib/servidor/agendar";
import { cadastroDoAparelho, carregarBarbearia, carregarProximos, precoDeTabela } from "@/lib/servidor/carregar";
import { criarAdmin } from "@/lib/supabase/admin";

const erro = (mensagem: string, status = 400) => Response.json({ erro: "invalido", mensagem }, { status });

/**
 * Próximos horários do número. Número desconhecido responde igual a um sem horário: lista vazia.
 * Barbearia real: só os marcados neste aparelho, e com preço de tabela se o cadastro não é dele.
 */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const numero = limparWhatsapp(new URL(request.url).searchParams.get("w") ?? "");
  if (!numero) return Response.json({ mensagem: "WhatsApp inválido" }, { status: 400 });

  const db = criarAdmin();
  const barbearia = await carregarBarbearia(db, { slug: (await params).slug });
  if (!barbearia?.ativa) return erro("Barbearia não encontrada.", 404);

  let proximos = await carregarProximos(db, barbearia, numero);
  let conferir: true | undefined; // o preço com plano é só do aparelho do cadastro
  if (!barbearia.demo) {
    const daqui = idsDoAparelho(request, barbearia);
    proximos = proximos.filter((h) => daqui.includes(h.id));
    if (!(await cadastroDoAparelho(db, barbearia.id, numero, daqui))) conferir = true;
  }
  return Response.json(
    proximos.map(({ id, inicio, barbeiro, servicos, total, tabela }) =>
      ({ id, inicio, barbeiro, servicos, total: conferir ? tabela : total, conferir })),
  );
}

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const pedido = lerPedido(await request.json().catch(() => null));
  if (!pedido) return erro("Pedido inválido.");

  const db = criarAdmin();
  const barbearia = await carregarBarbearia(db, { slug: (await params).slug });
  if (!barbearia?.ativa) return erro("Barbearia não encontrada.", 404);

  const { whatsapp, nome } = pedido.cliente as { whatsapp: string; nome?: string }; // `lerPedido` nunca traz id
  const daqui = barbearia.demo ? [] : idsDoAparelho(request, barbearia);
  const doCadastro = barbearia.demo || (await cadastroDoAparelho(db, barbearia.id, whatsapp, daqui));
  // sem nome, só o aparelho do cadastro: para os outros a resposta não muda se o número já é cliente
  if (!doCadastro && !nome?.trim()) return erro("Informe o nome, com 2 a 60 caracteres.");

  let criado = "";
  const r = await agendar(db, { ...pedido, barbeariaId: barbearia.id, origem: "cliente" }, (id) => (criado = id));
  // o cadastro criado vai para o cookie mesmo sem horário (409): a próxima tentativa já é deste aparelho
  const novos = [...(criado ? [cadastro(criado)] : []), ...(r.ok ? [r.agendamento.id] : [])];
  const headers =
    barbearia.demo || !novos.length ? undefined : { "set-cookie": cookieDoAparelho(request, barbearia, novos) };
  if (!r.ok)
    return Response.json({ erro: r.erro, mensagem: r.mensagem }, { status: r.erro === "ocupado" ? 409 : 400, headers });

  const agendamento =
    doCadastro || criado
      ? r.agendamento
      : semPlano(r.agendamento, await precoDeTabela(db, barbearia.id, r.agendamento.id));
  return Response.json({ agendamento }, { status: 201, headers });
}
