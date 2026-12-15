// Rota pública: responde a quem digitar um número. Só o primeiro nome e o que a tela precisa para o preço.
// Barbearia real: só ao aparelho que criou o cadastro; aos outros, como número desconhecido, com `conferir`.
import { idsDoAparelho } from "@/lib/aparelho";
import { diaValido, limparWhatsapp } from "@/lib/horarios";
import { acharCliente, cadastroDoAparelho, carregarBarbearia, planoDoCliente } from "@/lib/servidor/carregar";
import { criarAdmin } from "@/lib/supabase/admin";

const erro = (mensagem: string, status = 400) => Response.json({ mensagem }, { status });

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const busca = new URL(request.url).searchParams;
  const numero = limparWhatsapp(busca.get("w") ?? "");
  if (!numero) return erro("WhatsApp inválido");
  const dia = busca.get("dia") ?? ""; // dia do atendimento: a cota do plano é a do ciclo dele
  if (!diaValido(dia)) return erro("Dia inválido");

  const db = criarAdmin();
  const barbearia = await carregarBarbearia(db, { slug: (await params).slug });
  if (!barbearia?.ativa) return erro("Barbearia não encontrada", 404);
  const liberado =
    barbearia.demo || (await cadastroDoAparelho(db, barbearia.id, numero, idsDoAparelho(request, barbearia)));
  const cliente = liberado ? await acharCliente(db, barbearia.id, numero) : null;
  if (!cliente) return Response.json({ conhecido: false, ...(!barbearia.demo && { conferir: true }) });

  const { plano, assinatura, usadosNoCiclo } = await planoDoCliente(db, barbearia.id, cliente.id, dia);
  return Response.json({
    conhecido: true,
    nome: cliente.nome.trim().split(/\s+/)[0],
    temNascimento: cliente.nascimento !== null,
    plano,
    // os ids de dentro da assinatura não servem à tela
    assinatura: assinatura && { ...assinatura, id: "", clienteId: "" },
    usadosNoCiclo,
  });
}
