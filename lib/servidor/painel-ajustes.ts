// Ajustes do painel: dados da barbearia, senha, serviços e combos, barbeiros e expediente. Como em painel-agenda.ts: o cliente tem a
// sessão do dono (vale a RLS), a barbearia vem da sessão e o resto chega do navegador, conferido aqui.
import type { SupabaseClient } from "@supabase/supabase-js";
import { logoDe } from "../nova-barbearia.ts";
import { agoraDemo, paraBanco } from "../relogio.ts";
import type { Barbeiro, Expediente, Servico } from "../tipos.ts";
import { achado, dados } from "./carregar.ts";
import { objeto, recusa, type Resposta } from "./painel-agenda.ts";

export type PedidoServico = Omit<Servico, "id"> & { id?: string };
export type PedidoBarbeiro = { id?: string; nome: string; cor: string; ativo: boolean };
export type BarbeiroAjuste = Barbeiro & { ativo: boolean };

const SERVICO_SUMIU = "Serviço não encontrado.";
const BARBEIRO_SUMIU = "Barbeiro não encontrado.";

const texto = (v: unknown, max: number) => (typeof v === "string" && v.trim() && v.trim().length <= max ? v.trim() : null);

/** Lugar do item novo: o fim da lista. */
async function proximaOrdem(db: SupabaseClient, tabela: "servicos" | "barbeiros", barbeariaId: string): Promise<number> {
  const ultimo = dados(
    await db.from(tabela).select("ordem").eq("barbearia_id", barbeariaId).order("ordem", { ascending: false }).limit(1),
  );
  return (ultimo?.[0]?.ordem ?? -1) + 1;
}

export async function gravarServico(db: SupabaseClient, barbeariaId: string, pedido: unknown): Promise<Resposta> {
  const { id, nome, tipo, preco, min, itens } = objeto(pedido);
  const nomeLimpo = texto(nome, 60);
  const grupo = texto(tipo, 40);
  if (!nomeLimpo) return recusa("O nome vai de 1 a 60 caracteres.");
  if (!grupo) return recusa("O grupo vai de 1 a 40 caracteres.");
  if (typeof preco !== "number" || !(preco >= 0.01 && preco <= 99999)) return recusa("Preço inválido.");
  if (typeof min !== "number" || !(min > 0 && min <= 480 && min % 15 === 0))
    return recusa("A duração vai de 15 em 15 minutos, até 8 horas.");
  if (itens !== null) {
    const doisOuMais =
      Array.isArray(itens) && itens.length >= 2 && itens.every((i) => typeof i === "string") && new Set(itens).size === itens.length;
    // `itens` não tem chave estrangeira: avulso, ativo e desta barbearia é conferido aqui
    const meus =
      doisOuMais &&
      achado(await db.from("servicos").select("id").eq("barbearia_id", barbeariaId).eq("ativo", true).is("itens", null).in("id", itens));
    if (!meus || meus.length !== (itens as string[]).length) return recusa("O combo junta 2 ou mais serviços avulsos.");
  }

  const linha = { nome: nomeLimpo, tipo: grupo, preco, min, itens };
  if (id === undefined) {
    const ordem = await proximaOrdem(db, "servicos", barbeariaId);
    dados(await db.from("servicos").insert({ barbearia_id: barbeariaId, ordem, ...linha }));
    return { ok: true };
  }
  if (typeof id !== "string") return recusa(SERVICO_SUMIU);
  const atual = achado(
    await db.from("servicos").select("itens").eq("barbearia_id", barbeariaId).eq("id", id).eq("ativo", true).maybeSingle(),
  );
  if (!atual) return recusa(SERVICO_SUMIU);
  // um combo dentro de outro, ou um plano que cobre um combo, quebraria as regras de preço
  if ((atual.itens === null) !== (itens === null)) return recusa("Um serviço não vira combo, nem o contrário. Crie outro.");
  dados(await db.from("servicos").update(linha).eq("barbearia_id", barbeariaId).eq("id", id));
  return { ok: true };
}

/** Arquivar não apaga: horários antigos continuam com o nome. Recusa item de combo ou de plano e o último avulso. */
export async function arquivarDoCatalogo(db: SupabaseClient, barbeariaId: string, id: unknown): Promise<Resposta> {
  const meu =
    typeof id === "string" &&
    achado(await db.from("servicos").select("id").eq("barbearia_id", barbeariaId).eq("id", id).eq("ativo", true).maybeSingle());
  if (!meu) return recusa(SERVICO_SUMIU);
  // a página pública ficaria sem nada para escolher, e não há como desarquivar; combo só existe sobre avulsos
  const outros = dados(
    await db.from("servicos").select("id").eq("barbearia_id", barbeariaId).eq("ativo", true).is("itens", null).neq("id", meu.id).limit(1),
  );
  if (!outros?.length) return recusa("A barbearia precisa de pelo menos um serviço avulso. Crie outro antes de arquivar este.");
  const quemUsa = async (tabela: "servicos" | "planos", coluna: "itens" | "servico_ids") =>
    dados(
      await db.from(tabela).select("nome").eq("barbearia_id", barbeariaId).eq("ativo", true).contains(coluna, [meu.id]).limit(1),
    )?.[0]?.nome as string | undefined;
  const combo = await quemUsa("servicos", "itens");
  if (combo) return recusa(`Esse serviço faz parte do combo “${combo}”. Arquive o combo antes.`);
  const plano = await quemUsa("planos", "servico_ids");
  if (plano) return recusa(`Esse serviço está no plano “${plano}”. Tire o serviço do plano antes.`);
  dados(await db.from("servicos").update({ ativo: false }).eq("barbearia_id", barbeariaId).eq("id", meu.id));
  return { ok: true };
}

/** Todos, também os desativados: é aqui que voltam. */
export async function carregarBarbeiros(db: SupabaseClient, barbeariaId: string): Promise<BarbeiroAjuste[]> {
  return dados(await db.from("barbeiros").select("id, nome, cor, ativo").eq("barbearia_id", barbeariaId).order("ordem")) ?? [];
}

export async function gravarBarbeiro(
  db: SupabaseClient,
  barbearia: { id: string; deslocamentoDias: number },
  pedido: unknown,
): Promise<Resposta> {
  const { id, nome, cor, ativo } = objeto(pedido);
  const nomeLimpo = texto(nome, 40);
  if (!nomeLimpo) return recusa("O nome vai de 1 a 40 caracteres.");
  // a cor entra em `style` na agenda e na página pública: só #rrggbb
  if (typeof cor !== "string" || !/^#[0-9a-f]{6}$/i.test(cor)) return recusa("Cor inválida.");
  if (typeof ativo !== "boolean") return recusa("Situação inválida.");

  const linha = { nome: nomeLimpo, cor: cor.toLowerCase(), ativo };
  if (id === undefined) {
    const ordem = await proximaOrdem(db, "barbeiros", barbearia.id);
    dados(await db.from("barbeiros").insert({ barbearia_id: barbearia.id, ordem, ...linha }));
    return { ok: true };
  }
  if (typeof id !== "string") return recusa(BARBEIRO_SUMIU);
  const atual = achado(
    await db.from("barbeiros").select("nome, ativo").eq("barbearia_id", barbearia.id).eq("id", id).maybeSingle(),
  );
  if (!atual) return recusa(BARBEIRO_SUMIU);

  if (atual.ativo && !ativo) {
    // desativado some da agenda: os horários dele ficariam escondidos
    // ponytail: um agendamento feito entre a contagem e a gravação escapa; travar no banco se importar.
    const futuros = await db
      .from("agendamentos")
      .select("id", { count: "exact", head: true })
      .eq("barbearia_id", barbearia.id)
      .eq("barbeiro_id", id)
      .eq("status", "marcado")
      .gt("fim", paraBanco(agoraDemo(barbearia.deslocamentoDias)));
    dados(futuros);
    const n = futuros.count!;
    if (n > 0) {
      const horarios = n === 1 ? "1 horário marcado" : `${n} horários marcados`;
      return recusa(`${atual.nome} tem ${horarios} pela frente. Cancele os horários (ou peça ao cliente para remarcar) antes de desativar.`);
    }
    const outros = dados(
      await db.from("barbeiros").select("id").eq("barbearia_id", barbearia.id).eq("ativo", true).neq("id", id).limit(1),
    );
    if (!outros?.length) return recusa("A barbearia precisa de pelo menos um barbeiro ativo.");
  }
  dados(await db.from("barbeiros").update(linha).eq("barbearia_id", barbearia.id).eq("id", id));
  return { ok: true };
}

/** Os 7 dias, em minutos desde 0h: fechado (null) ou [abre, fecha]. */
export async function gravarExpediente(db: SupabaseClient, barbeariaId: string, pedido: unknown): Promise<Resposta> {
  const semana = objeto(pedido);
  const dias = [0, 1, 2, 3, 4, 5, 6].map((d) => semana[d]);
  const hora = (v: unknown) => typeof v === "number" && v >= 0 && v <= 1440 && v % 30 === 0;
  const valido = (v: unknown) => v === null || (Array.isArray(v) && v.length === 2 && v.every(hora) && v[0] < v[1]);
  if (Object.keys(semana).length !== 7 || !dias.every(valido))
    return recusa("Em cada dia aberto, abrir vem antes de fechar, de 30 em 30 minutos.");
  if (dias.every((v) => v === null)) return recusa("Deixe pelo menos um dia aberto.");
  const expediente = Object.fromEntries(dias.map((v, d) => [d, v])) as Expediente;
  const mudadas = achado(await db.from("barbearias").update({ expediente }).eq("id", barbeariaId).select("id"));
  return mudadas?.length ? { ok: true } : recusa("Barbearia não encontrada.");
}

/** Os links viram os da página pública; o logo é refeito e o `slug` não muda. */
export async function gravarDados(db: SupabaseClient, barbeariaId: string, pedido: unknown): Promise<Resposta> {
  const p = objeto(pedido);
  const nome = texto(p.nome, 60);
  if (!nome) return recusa("O nome vai de 1 a 60 caracteres.");
  const opcional = (v: unknown, max: number) => (typeof v === "string" && v.trim().length <= max ? v.trim() : null);
  const [cidade, endereco] = [opcional(p.cidade, 60), opcional(p.endereco, 120)];
  if (cidade === null) return recusa("A cidade vai até 60 caracteres.");
  if (endereco === null) return recusa("O endereço vai até 120 caracteres.");
  // a cor entra em `style` e no SVG do logo: só #rrggbb
  const cor = typeof p.cor === "string" && /^#[0-9a-f]{6}$/i.test(p.cor) ? p.cor.toLowerCase() : null;
  if (!cor) return recusa("Cor inválida.");
  const links: { rotulo: string; url: string }[] = [];
  for (const [rotulo, valor] of [["Instagram", p.instagram], ["Como chegar", p.mapa]] as const) {
    const url = opcional(valor, 300);
    // viram `href` na página pública: nada de `javascript:` e afins
    if (url === null || (url && !(url.startsWith("https://") && URL.canParse(url))))
      return recusa(`O link de “${rotulo}” fica em branco ou começa com https://.`);
    if (url) links.push({ rotulo, url });
  }
  const linha = { nome, cidade, endereco, cor, logo_svg: logoDe(nome, cor), links };
  const mudadas = achado(await db.from("barbearias").update(linha).eq("id", barbeariaId).select("id"));
  return mudadas?.length ? { ok: true } : recusa("Barbearia não encontrada.");
}

export type PedidoDados = { nome: string; cidade: string; endereco: string; cor: string; instagram: string; mapa: string };
export type PedidoSenha = { atual: string; nova: string; confirma: string };

/** `db` é o cliente com a sessão do dono: a conta é a da sessão, nunca uma vinda do navegador. */
export async function trocarSenha(db: SupabaseClient, barbearia: { demo: boolean }, pedido: unknown): Promise<Resposta> {
  // o login da demonstração é recriado pelo script de seed: não muda pela tela
  if (barbearia.demo) return recusa("A senha da demonstração não pode ser trocada.");
  const { atual, nova, confirma } = objeto(pedido);
  if (typeof atual !== "string" || !atual) return recusa("Digite a senha atual.");
  // 72 é o limite do Supabase
  if (typeof nova !== "string" || nova.length < 8 || nova.length > 72) return recusa("A senha nova vai de 8 a 72 caracteres.");
  if (nova !== confirma) return recusa("A confirmação não é igual à senha nova.");
  const email = (await db.auth.getClaims()).data?.claims.email;
  if (!email) return recusa("Entre de novo para trocar a senha.");

  // entrar de novo é o que confere a senha atual
  const entrada = await db.auth.signInWithPassword({ email, password: atual });
  if (entrada.error?.code === "invalid_credentials") return recusa("A senha atual não confere.");
  if (entrada.error) throw new Error(`signInWithPassword: ${entrada.error.message}`);
  const r = await db.auth.updateUser({ password: nova, current_password: atual });
  if (r.error?.code === "same_password") return recusa("A senha nova é igual à atual.");
  if (r.error?.code === "weak_password") return recusa("Senha fraca demais. Escolha outra.");
  if (r.error) throw new Error(`updateUser: ${r.error.message}`);
  return { ok: true };
}
