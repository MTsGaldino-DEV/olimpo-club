// O agente de IA sobre um `Modelo` qualquer: monta o que ele precisa saber, roda o ciclo e entrega a resposta.
// A conversa só é mexida enquanto está com o agente: se o dono assumir no meio, nada é enviado.
import type { SupabaseClient } from "@supabase/supabase-js";
import { doBanco, paraBanco } from "../relogio.ts";
import { ritmo } from "../ritmo.ts";
import { barbeiroDeCostume } from "../servidor/automacoes.ts";
import {
  acharCliente,
  carregarBarbearia,
  carregarCatalogo,
  carregarProximos,
  dados,
  planoDoCliente,
  type BarbeariaDados,
} from "../servidor/carregar.ts";
import { enviarDaBarbearia, mudarEstado } from "../servidor/conversas.ts";
import type { Barbeiro } from "../tipos.ts";
import { carregarConfig, ferramentas } from "./ferramentas.ts";
import { instrucoes, type ContextoCliente } from "./instrucoes.ts";
import type { Modelo, MsgModelo } from "./modelo.ts";
import { rodarAgente } from "./rodar.ts";
import type { Agente } from "./tipos.ts";

const NO_HISTORICO = 30;
const AVISO = "Vou chamar alguém da barbearia para te responder, só um instante.";

async function contextoDoCliente(
  db: SupabaseClient,
  barbearia: BarbeariaDados,
  whatsapp: string,
  barbeiros: Barbeiro[],
  agora: string,
): Promise<{ id: string; contexto: ContextoCliente } | null> {
  const cliente = await acharCliente(db, barbearia.id, whatsapp);
  if (!cliente) return null;
  const hoje = agora.slice(0, 10);
  const [passados, servicos, sumido, assinante, proximos] = await Promise.all([
    db
      .from("agendamentos")
      .select("barbeiro_id, inicio, servico_ids")
      .eq("barbearia_id", barbearia.id)
      .eq("cliente_id", cliente.id)
      .eq("status", "marcado")
      .lt("inicio", paraBanco(agora))
      .order("inicio"),
    db.from("servicos").select("id, nome").eq("barbearia_id", barbearia.id), // com os desativados
    db.from("automacoes").select("config").eq("barbearia_id", barbearia.id).eq("tipo", "sumido").maybeSingle(),
    planoDoCliente(db, barbearia.id, cliente.id, hoje),
    carregarProximos(db, barbearia, whatsapp),
  ]);
  const visitas = dados(passados) ?? [];
  const nomes = new Map((dados(servicos) ?? []).map((s) => [s.id as string, s.nome as string]));
  const cfg = dados(sumido)?.config as { padraoDias?: number; usarRitmo?: boolean } | undefined;
  const costume = barbeiroDeCostume(visitas, barbeiros);
  const { plano, assinatura, usadosNoCiclo } = assinante;
  const uso = () => {
    if (assinatura!.venceEm < hoje) return "vencido";
    return plano!.tipo === "livre" ? "à vontade" : `${usadosNoCiclo} de ${plano!.cortesMes}`;
  };
  return {
    id: cliente.id,
    contexto: {
      nome: cliente.nome,
      barbeiroDeCostume: barbeiros.find((b) => b.id === costume)?.nome ?? null,
      ultimoServico: visitas.at(-1)?.servico_ids.map((id: string) => nomes.get(id)).join(" + ") ?? null,
      ritmo: ritmo(
        visitas.map((v) => doBanco(v.inicio).slice(0, 10)),
        { padraoDias: cfg?.padraoDias ?? 30, usarRitmo: cfg?.usarRitmo ?? true },
        hoje,
      ),
      plano: plano && assinatura ? { nome: plano.nome, uso: uso() } : null,
      proximos,
    },
  };
}

async function historico(db: SupabaseClient, barbeariaId: string, conversaId: string): Promise<MsgModelo[]> {
  const linhas = dados(
    await db
      .from("mensagens")
      .select("autor, texto")
      .eq("barbearia_id", barbeariaId)
      .eq("conversa_id", conversaId)
      .order("em", { ascending: false })
      .order("passo", { ascending: false })
      .order("id")
      .limit(NO_HISTORICO),
  ) as { autor: string; texto: string }[];
  return linhas
    .reverse()
    .map(({ autor, texto }) =>
      autor === "cliente" ? { papel: "cliente", texto } : { papel: "agente", texto, chamadas: [] },
    );
}

// ponytail: duas mensagens seguidas do cliente rodam dois ciclos ao mesmo tempo; enfileirar por conversa
// quando as mensagens vierem de um webhook de verdade.
export function criarAgente(modelo: Modelo): Agente {
  return {
    async responder({ db, barbeariaId, conversaId, agora }) {
      const lerConversa = async () =>
        dados(
          await db.from("conversas").select("whatsapp, estado").eq("barbearia_id", barbeariaId).eq("id", conversaId).single(),
        ) as { whatsapp: string; estado: string };
      const passar = (motivo: string) => mudarEstado(db, conversaId, "precisa_voce", motivo, "agente");
      const enviar = (texto: string) => enviarDaBarbearia(db, { conversaId, texto, autor: "agente" });

      const { whatsapp } = await lerConversa();
      const cfg = await carregarConfig(db, barbeariaId);
      const hora = agora.slice(11);
      if (hora < cfg.horario.de || hora >= cfg.horario.ate) {
        await passar("Fora do horário do agente");
        return;
      }

      const [barbearia, catalogo] = await Promise.all([
        carregarBarbearia(db, { id: barbeariaId }),
        carregarCatalogo(db, barbeariaId),
      ]);
      const cliente = await contextoDoCliente(db, barbearia!, whatsapp, catalogo.barbeiros, agora);
      const { fixo, variavel } = instrucoes(barbearia!, cfg, cliente?.contexto ?? null, catalogo, agora);
      const feitas: string[] = [];
      const r = await rodarAgente(
        modelo,
        `${fixo}\n\n${variavel}`,
        await historico(db, barbeariaId, conversaId),
        ferramentas({ db, barbeariaId, conversaId, clienteId: cliente?.id ?? null, whatsapp, agora, feitas }),
      );

      if ((await lerConversa()).estado !== "agente") return;
      const texto = r.texto.trim();
      let motivo = r.passou ? (r.motivo ?? "O agente pediu ajuda") : texto ? undefined : "O agente não respondeu";
      let entregue = false;
      if (texto) {
        const enviado = await enviar(texto);
        entregue = enviado.ok;
        if (!enviado.ok) motivo ??= `A resposta do agente não foi enviada: ${enviado.mensagem}`;
      }
      if (!motivo) return;
      // sem resposta entregue, o que já foi gravado vai nas linhas das ferramentas, para o cliente e para o dono
      const semSaber = entregue ? [] : feitas;
      if (!(await passar([motivo, semSaber.join(" ")].filter(Boolean).join(" · ")))) return;
      for (const linha of semSaber) await enviar(linha);
      await enviar(AVISO);
    },
  };
}
