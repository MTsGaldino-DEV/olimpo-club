// Rota pública para o cliente remarcar ou cancelar. O número vai sempre para a regra: sem ele, ela agiria como o dono.
import { idsDoAparelho } from "@/lib/aparelho";
import { lerMudanca } from "@/lib/pedido";
import { cancelar, remarcar, semPlano } from "@/lib/servidor/agendar";
import { cadastroDoAparelho, carregarBarbearia, precoDeTabela } from "@/lib/servidor/carregar";
import { criarAdmin } from "@/lib/supabase/admin";

const erro = (mensagem: string, status = 400) => Response.json({ erro: "invalido", mensagem }, { status });

export async function PATCH(request: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const mudanca = lerMudanca(await request.json().catch(() => null));
  if (!mudanca) return erro("Pedido inválido.");

  const { slug, id } = await params;
  const db = criarAdmin();
  const barbearia = await carregarBarbearia(db, { slug });
  if (!barbearia?.ativa) return erro("Barbearia não encontrada.", 404);
  const daqui = barbearia.demo ? [] : idsDoAparelho(request, barbearia);
  if (!barbearia.demo && !daqui.includes(id))
    return erro("Este horário foi marcado em outro aparelho. Fale com a barbearia.", 403);
  const alvo = { barbeariaId: barbearia.id, agendamentoId: id, whatsapp: mudanca.whatsapp };

  if (mudanca.acao === "cancelar") {
    const r = await cancelar(db, alvo);
    return r.ok ? Response.json({ ok: true }) : erro(r.mensagem!);
  }
  const r = await remarcar(db, { ...alvo, inicio: mudanca.inicio, barbeiroId: mudanca.barbeiroId });
  if (r.ok) {
    const doCadastro = barbearia.demo || (await cadastroDoAparelho(db, barbearia.id, mudanca.whatsapp, daqui));
    const agendamento = doCadastro ? r.agendamento : semPlano(r.agendamento, await precoDeTabela(db, barbearia.id, id));
    return Response.json({ agendamento });
  }
  return Response.json({ erro: r.erro, mensagem: r.mensagem }, { status: r.erro === "ocupado" ? 409 : 400 });
}
