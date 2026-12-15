// Importa os handlers de verdade, sem servidor: só os apelidos do Next precisam ser resolvidos.
import assert from "node:assert/strict";
import * as modulo from "node:module";
import { test } from "node:test";
import { addDias } from "../../lib/horarios.ts";
import { hojeDemo, paraBanco } from "../../lib/relogio.ts";
import { admin, criarBarbeariaTeste, criarClientes, diaTeste, local } from "./ajuda.ts";

type Resolver = (nome: string, contexto: unknown, proximo: (nome: string, contexto: unknown) => unknown) => unknown;
// os tipos do Node instalados (v20) ainda não conhecem registerHooks
(modulo as unknown as { registerHooks: (g: { resolve: Resolver }) => void }).registerHooks({
  resolve(nome, contexto, proximo) {
    if (nome === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
    if (nome.startsWith("@/")) return proximo(new URL(`../../${nome.slice(2)}.ts`, import.meta.url).href, contexto);
    return proximo(nome, contexto);
  },
});

// sempre o Supabase local, nunca o .env
const chaves = local();
process.env.NEXT_PUBLIC_SUPABASE_URL = chaves.url;
process.env.SUPABASE_SECRET_KEY = chaves.secret;

const { GET } = await import("../../app/api/[slug]/cliente/route.ts");
const { GET: LISTAR, POST } = await import("../../app/api/[slug]/agendamentos/route.ts");
const { PATCH } = await import("../../app/api/[slug]/agendamentos/[id]/route.ts");

const { agendar } = await import("../../lib/servidor/agendar.ts");

const db = admin();
const dia = diaTeste();
type T = Awaited<ReturnType<typeof criarBarbeariaTeste>>;

async function comLoja(fn: (t: T) => Promise<void>) {
  const t = await criarBarbeariaTeste(db);
  try {
    await fn(t);
  } finally {
    await t.limpar();
  }
}

const comCookie = (cookie?: string): Record<string, string> => (cookie ? { cookie } : {});

async function consultar(slug: string, busca: string, cookie?: string) {
  const pedido = new Request(`http://teste/api/${slug}/cliente?${busca}`, { headers: comCookie(cookie) });
  const r = await GET(pedido, { params: Promise.resolve({ slug }) });
  return { status: r.status, corpo: await r.json() };
}

/** `gravado`: o Set-Cookie inteiro, só quando a rota manda um. */
async function enviar(slug: string, corpo: unknown, cookie?: string) {
  const pedido = new Request(`http://teste/api/${slug}/agendamentos`, {
    method: "POST",
    headers: comCookie(cookie),
    body: typeof corpo === "string" ? corpo : JSON.stringify(corpo),
  });
  const r = await POST(pedido, { params: Promise.resolve({ slug }) });
  const gravado = r.headers.get("set-cookie");
  return { status: r.status, corpo: await r.json(), ...(gravado && { gravado }) };
}

async function listar(slug: string, busca: string, cookie?: string) {
  const pedido = new Request(`http://teste/api/${slug}/agendamentos?${busca}`, { headers: comCookie(cookie) });
  const r = await LISTAR(pedido, { params: Promise.resolve({ slug }) });
  return { status: r.status, corpo: await r.json() };
}

async function mudar(slug: string, id: string, corpo: unknown, cookie?: string) {
  const pedido = new Request(`http://teste/api/${slug}/agendamentos/${id}`, {
    method: "PATCH",
    headers: comCookie(cookie),
    body: typeof corpo === "string" ? corpo : JSON.stringify(corpo),
  });
  const r = await PATCH(pedido, { params: Promise.resolve({ slug, id }) });
  return { status: r.status, corpo: await r.json() };
}

/** Linha direta no banco, para estados que a rota pública não cria (passado, cancelado). */
async function inserir(t: T, clienteId: string, inicio: string, o: Record<string, unknown> = {}) {
  const r = await db
    .from("agendamentos")
    .insert({
      barbearia_id: t.barbeariaId, barbeiro_id: t.barbeiroIds[0], cliente_id: clienteId,
      inicio: paraBanco(inicio), fim: paraBanco(`${inicio.slice(0, 14)}30`),
      servico_ids: [t.servicoIds.corte], total: 50, origem: "cliente", criado_em: paraBanco(`${hojeDemo(0)}T00:00`),
      ...o,
    })
    .select("id")
    .single();
  assert.equal(r.error, null);
  return r.data!.id as string;
}

const ler = async (id: string) =>
  (await db.from("agendamentos").select("status, inicio, barbeiro_id, servico_ids, total, cliente_id").eq("id", id).single()).data!;

const NAO_ENCONTRADO = { status: 400, corpo: { erro: "invalido", mensagem: "Agendamento não encontrado." } };

const pedido = (t: T, o: Record<string, unknown> = {}) => ({
  barbeiroId: t.barbeiroIds[0],
  inicio: `${dia}T10:00`,
  servicoIds: [t.servicoIds.corte],
  whatsapp: "33998124471",
  nome: "Lucas Prates",
  lembretes: true,
  ...o,
});

test("cliente: número desconhecido, inválido, dia inválido e barbearia inexistente", () =>
  comLoja(async (t) => {
    assert.deepEqual(await consultar(t.slug, `w=33998124471&dia=${dia}`), { status: 200, corpo: { conhecido: false } });
    for (const w of ["w=123&", ""])
      assert.deepEqual(await consultar(t.slug, `${w}dia=${dia}`), { status: 400, corpo: { mensagem: "WhatsApp inválido" } });
    for (const d of ["", "&dia=2026-02-31", "&dia=amanhã"])
      assert.equal((await consultar(t.slug, `w=33998124471${d}`)).status, 400, d);
    assert.equal((await consultar("nao-existe", `w=33998124471&dia=${dia}`)).status, 404);
  }));

test("cliente conhecido: só o primeiro nome, o plano e o uso no ciclo do dia pedido", () =>
  comLoja(async (t) => {
    const barbeariaId = t.barbeariaId;
    const [clienteId] = await criarClientes(db, barbeariaId, ["33998124471"]);
    await db.from("clientes").update({ nome: "Lucas Prates", nascimento: "1996-03-12" }).eq("id", clienteId);
    const plano = await db
      .from("planos")
      .insert({ barbearia_id: barbeariaId, nome: "Mensal", preco: 90, tipo: "cortes", cortes_mes: 4, servico_ids: [t.servicoIds.corte] })
      .select("id")
      .single();
    const hoje = hojeDemo(0);
    const assinatura = await db.from("assinaturas").insert({
      barbearia_id: barbeariaId, cliente_id: clienteId, plano_id: plano.data!.id,
      inicio: hoje, vence_em: addDias(hoje, 30),
    });
    assert.equal(assinatura.error, null);
    const uso = await db.from("agendamentos").insert({
      barbearia_id: barbeariaId, barbeiro_id: t.barbeiroIds[0], cliente_id: clienteId,
      inicio: paraBanco(`${dia}T09:00`), fim: paraBanco(`${dia}T09:30`),
      servico_ids: [t.servicoIds.corte], total: 0, usou_plano: true, origem: "cliente", criado_em: paraBanco(`${hoje}T00:00`),
    });
    assert.equal(uso.error, null);

    const { status, corpo } = await consultar(t.slug, `w=33998124471&dia=${dia}`);
    assert.equal(status, 200);
    assert.deepEqual(Object.keys(corpo), ["conhecido", "nome", "temNascimento", "plano", "assinatura", "usadosNoCiclo"]);
    assert.deepEqual([corpo.nome, corpo.temNascimento, corpo.plano.nome, corpo.usadosNoCiclo], ["Lucas", true, "Mensal", 1]);
    assert.ok(!JSON.stringify(corpo).includes(clienteId), "não devolve o id do cliente");
    assert.equal((await consultar(t.slug, `w=33998124471&dia=${addDias(dia, 40)}`)).corpo.usadosNoCiclo, 0);
  }));

test("agendamentos: 201, 409 e 400", () =>
  comLoja(async (t) => {
    const criado = await enviar(t.slug, pedido(t));
    assert.equal(criado.status, 201);
    assert.equal(criado.corpo.agendamento.total, 50);
    const tomado = await enviar(t.slug, pedido(t, { whatsapp: "33911110002" }));
    assert.deepEqual(tomado, { status: 409, corpo: { erro: "ocupado", mensagem: "Esse horário acabou de ser ocupado. Escolha outro." } });
    for (const ruim of ["{não é json", "null", pedido(t, { lembretes: "sim" }), pedido(t, { servicoIds: "x" })]) {
      const r = await enviar(t.slug, ruim);
      assert.deepEqual([r.status, r.corpo.erro], [400, "invalido"]);
    }
    const passado = await enviar(t.slug, pedido(t, { inicio: "2020-01-01T10:00" }));
    assert.deepEqual([passado.status, passado.corpo.erro], [400, "invalido"]);
    assert.equal((await enviar("nao-existe", pedido(t))).status, 404);
  }));

test("agendamentos: cliente, origem e fora da grade vindos do corpo não valem", () =>
  comLoja(async (t) => {
    const [alvo] = await criarClientes(db, t.barbeariaId, ["33911110002"]);
    const hostil = { cliente: { id: alvo }, origem: "encaixe", foraDaGrade: true };
    assert.equal((await enviar(t.slug, pedido(t, { ...hostil, inicio: `${dia}T08:15` }))).status, 400);
    const r = await enviar(t.slug, pedido(t, hostil));
    assert.equal(r.status, 201);
    const g = await db.from("agendamentos").select("origem, cliente_id").eq("id", r.corpo.agendamento.id).single();
    assert.equal(g.data!.origem, "cliente");
    assert.notEqual(g.data!.cliente_id, alvo);
  }));

test("meus horários: só os marcados e futuros do próprio cliente, só os campos da tela", () =>
  comLoja(async (t) => {
    const w = "33998124471";
    const [eu, outro] = await criarClientes(db, t.barbeariaId, [w, "33911110002"]);
    const depois = await inserir(t, eu, `${addDias(dia, 1)}T09:00`, {
      barbeiro_id: t.barbeiroIds[1], servico_ids: [t.servicoIds.corte, t.servicoIds.barba], total: 85,
    });
    const antes = await inserir(t, eu, `${dia}T09:00`);
    await inserir(t, eu, `${dia}T10:00`, { status: "cancelado" });
    await inserir(t, eu, "2020-01-02T10:00");
    await inserir(t, outro, `${dia}T11:00`);
    // serviço e barbeiro desativados depois da marcação continuam com nome
    await db.from("servicos").update({ ativo: false }).eq("id", t.servicoIds.barba);
    await db.from("barbeiros").update({ ativo: false }).eq("id", t.barbeiroIds[1]);

    assert.deepEqual(await listar(t.slug, `w=${w}`), {
      status: 200,
      corpo: [
        { id: antes, inicio: `${dia}T09:00`, barbeiro: "Barbeiro A", servicos: ["Corte"], total: 50 },
        { id: depois, inicio: `${addDias(dia, 1)}T09:00`, barbeiro: "Barbeiro B", servicos: ["Corte", "Barba"], total: 85 },
      ],
    });
    assert.deepEqual(await listar(t.slug, "w=33900000000"), { status: 200, corpo: [] });
    for (const busca of ["", "w=123"])
      assert.deepEqual(await listar(t.slug, busca), { status: 400, corpo: { mensagem: "WhatsApp inválido" } });
    assert.equal((await listar("nao-existe", `w=${w}`)).status, 404);
  }));

test("mudança: sem número válido é 400 e nada muda", () =>
  comLoja(async (t) => {
    const [eu] = await criarClientes(db, t.barbeariaId, ["33998124471"]);
    const id = await inserir(t, eu, `${dia}T09:00`);
    for (const corpo of ["{não é json", "null", { acao: "cancelar" }, { acao: "cancelar", w: "" }, { acao: "cancelar", w: 33998124471 },
      { acao: "remarcar", inicio: `${dia}T10:00` }]) {
      const r = await mudar(t.slug, id, corpo);
      assert.deepEqual([r.status, r.corpo.erro], [400, "invalido"], JSON.stringify(corpo));
    }
    const g = await ler(id);
    assert.equal(g.status, "marcado");
    assert.equal(Date.parse(g.inicio), Date.parse(paraBanco(`${dia}T09:00`)));
  }));

test("mudança: agendamento de outro cliente ou outra barbearia responde como inexistente", () =>
  comLoja((t) =>
    comLoja(async (vizinha) => {
      const w = "33998124471";
      const [eu, outro] = await criarClientes(db, t.barbeariaId, [w, "33911110002"]);
      const [euLa] = await criarClientes(db, vizinha.barbeariaId, [w]);
      const alheios = [
        await inserir(t, outro, `${dia}T09:00`),
        await inserir(vizinha, euLa, `${dia}T09:00`),
        await inserir(t, eu, "2020-01-02T10:00"),
        "00000000-0000-0000-0000-000000000000",
        "nao-e-uuid",
      ];
      for (const id of alheios) {
        assert.deepEqual(await mudar(t.slug, id, { w, acao: "cancelar" }), NAO_ENCONTRADO, id);
        assert.deepEqual(await mudar(t.slug, id, { w, acao: "remarcar", inicio: `${dia}T15:00` }), NAO_ENCONTRADO, id);
      }
      assert.equal((await ler(alheios[0])).status, "marcado");
      assert.equal((await ler(alheios[1])).status, "marcado");
      assert.equal((await mudar("nao-existe", alheios[0], { w, acao: "cancelar" })).status, 404);
    }),
  ));

test("mudança: remarcar move o mesmo agendamento e cancelar tira da lista", () =>
  comLoja(async (t) => {
    const w = "33998124471";
    const [eu] = await criarClientes(db, t.barbeariaId, [w, "33911110002"]);
    const id = await inserir(t, eu, `${dia}T09:00`);
    await enviar(t.slug, pedido(t, { whatsapp: "33911110002", inicio: `${dia}T14:00` }));

    const tomado = await mudar(t.slug, id, { w, acao: "remarcar", inicio: `${dia}T14:00` });
    assert.deepEqual([tomado.status, tomado.corpo.erro], [409, "ocupado"]);
    // o que vier a mais no corpo não vale
    const r = await mudar(t.slug, id, {
      w, acao: "remarcar", inicio: `${dia}T15:00`, barbeiroId: t.barbeiroIds[1],
      servicoIds: [t.servicoIds.combo], total: 0, status: "concluido",
    });
    assert.equal(r.status, 200);
    assert.deepEqual(
      [r.corpo.agendamento.id, r.corpo.agendamento.inicio, r.corpo.agendamento.barbeiroId, r.corpo.agendamento.total],
      [id, `${dia}T15:00`, t.barbeiroIds[1], 50],
    );
    const g = await ler(id);
    assert.deepEqual([g.status, g.servico_ids, Number(g.total), g.cliente_id], ["marcado", [t.servicoIds.corte], 50, eu]);
    assert.equal((await listar(t.slug, `w=${w}`)).corpo.length, 1, "não cria um segundo");

    assert.deepEqual(await mudar(t.slug, id, { w, acao: "cancelar" }), { status: 200, corpo: { ok: true } });
    assert.equal((await ler(id)).status, "cancelado");
    assert.deepEqual((await listar(t.slug, `w=${w}`)).corpo, []);
    assert.deepEqual(await mudar(t.slug, id, { w, acao: "cancelar" }), NAO_ENCONTRADO);
  }));

async function comLojaReal(fn: (t: T) => Promise<void>) {
  const t = await criarBarbeariaTeste(db, { demo: false });
  try {
    await fn(t);
  } finally {
    await t.limpar();
  }
}

/** Marca pela rota e devolve o id e o "nome=valor" que o navegador passaria a mandar. */
async function marcar(t: T, o: Record<string, unknown> = {}, cookie?: string) {
  const r = await enviar(t.slug, pedido(t, o), cookie);
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  return { id: r.corpo.agendamento.id as string, cookie: r.gravado?.split(";")[0] ?? "" };
}

const OUTRO_APARELHO = {
  status: 403,
  corpo: { erro: "invalido", mensagem: "Este horário foi marcado em outro aparelho. Fale com a barbearia." },
};
const LIMITE = {
  status: 400,
  corpo: { erro: "invalido", mensagem: "Você já tem 3 horários marcados. Cancele um ou fale com a barbearia." },
};
const W = "33998124471";
const DESCONHECIDO = { status: 200, corpo: { conhecido: false, conferir: true } };
const marcados = async (t: T) =>
  (await db.from("agendamentos").select("id").eq("barbearia_id", t.barbeariaId).eq("status", "marcado")).data!.length;

test("barbearia real: o cookie de quem marcou é httpOnly, do endereço da barbearia e dura um ano", () =>
  comLojaReal(async (t) => {
    const r = await enviar(t.slug, pedido(t));
    assert.equal(r.status, 201);
    const [valor, ...atributos] = r.gravado!.split("; ");
    // o cadastro criado agora vem marcado com "c_", antes do horário
    assert.match(valor, new RegExp(`^oc_${t.slug}=c_[0-9a-f-]{36}\\.${r.corpo.agendamento.id}\\.[\\w-]{43}$`));
    assert.deepEqual(atributos, [`Path=/api/${t.slug}`, "Max-Age=31536000", "HttpOnly", "SameSite=Lax"]);
  }));

test("barbearia real: sem o cookie não lista, não cancela e não remarca", () =>
  comLojaReal(async (t) => {
    const { id, cookie } = await marcar(t);
    const adulterado = cookie.slice(0, -1) + (cookie.endsWith("A") ? "B" : "A");
    for (const c of [undefined, adulterado, `oc_${t.slug}=${id}`]) {
      assert.deepEqual(await listar(t.slug, `w=${W}`, c), { status: 200, corpo: [] }, c);
      assert.deepEqual(await mudar(t.slug, id, { w: W, acao: "cancelar" }, c), OUTRO_APARELHO, c);
      assert.deepEqual(await mudar(t.slug, id, { w: W, acao: "remarcar", inicio: `${dia}T15:00` }, c), OUTRO_APARELHO, c);
    }
    const g = await ler(id);
    assert.equal(g.status, "marcado");
    assert.equal(Date.parse(g.inicio), Date.parse(paraBanco(`${dia}T10:00`)));
  }));

test("barbearia real: com o cookie lista só os deste aparelho, remarca e cancela", () =>
  comLojaReal(async (t) => {
    const meu = await marcar(t);
    const [eu] = (await db.from("clientes").select("id").eq("barbearia_id", t.barbeariaId)).data!;
    const deOutroAparelho = await inserir(t, eu.id, `${dia}T11:00`);
    const lista = await listar(t.slug, `w=${W}`, `tema=escuro; ${meu.cookie}`);
    assert.deepEqual(lista.corpo.map((h: { id: string }) => h.id), [meu.id]);
    assert.deepEqual(await mudar(t.slug, deOutroAparelho, { w: W, acao: "cancelar" }, meu.cookie), OUTRO_APARELHO);
    // o número do pedido tem de ser o dono do horário
    assert.deepEqual(await mudar(t.slug, meu.id, { w: "33911110002", acao: "cancelar" }, meu.cookie), NAO_ENCONTRADO);
    assert.deepEqual((await listar(t.slug, "w=33911110002", meu.cookie)).corpo, []);

    const r = await mudar(t.slug, meu.id, { w: W, acao: "remarcar", inicio: `${dia}T15:00` }, meu.cookie);
    assert.equal(r.status, 200);
    assert.equal((await listar(t.slug, `w=${W}`, meu.cookie)).corpo[0].inicio, `${dia}T15:00`);
    assert.deepEqual(await mudar(t.slug, meu.id, { w: W, acao: "cancelar" }, meu.cookie), { status: 200, corpo: { ok: true } });
    assert.deepEqual((await listar(t.slug, `w=${W}`, meu.cookie)).corpo, []);
  }));

test("barbearia real: marcar de novo acumula os ids, e o cookie de uma barbearia não vale em outra", () =>
  comLojaReal((t) =>
    comLojaReal(async (vizinha) => {
      const um = await marcar(t);
      const dois = await marcar(t, { inicio: `${dia}T11:00` }, um.cookie);
      assert.deepEqual((await listar(t.slug, `w=${W}`, dois.cookie)).corpo.map((h: { id: string }) => h.id), [um.id, dois.id]);
      const la = await marcar(vizinha);
      // mesmo trocando o nome do cookie para o da vizinha, a assinatura é de uma barbearia só
      const [euLa] = (await db.from("clientes").select("id").eq("barbearia_id", vizinha.barbeariaId)).data!;
      const alvo = await inserir(vizinha, euLa.id, `${dia}T16:00`);
      const trocado = dois.cookie.replace(`oc_${t.slug}=`, `oc_${vizinha.slug}=`);
      assert.deepEqual(await listar(vizinha.slug, `w=${W}`, trocado), { status: 200, corpo: [] });
      assert.deepEqual(await mudar(vizinha.slug, alvo, { w: W, acao: "cancelar" }, trocado), OUTRO_APARELHO);
      assert.equal((await listar(vizinha.slug, `w=${W}`, la.cookie)).corpo.length, 1);
    }),
  ));

test("barbearia real: nome e plano só para o aparelho que criou o cadastro", () =>
  comLojaReal(async (t) => {
    const busca = `w=${W}&dia=${dia}`;
    const dono = await marcar(t);
    assert.deepEqual(await consultar(t.slug, busca), DESCONHECIDO);
    assert.equal((await consultar(t.slug, busca, dono.cookie)).corpo.nome, "Lucas");
    // número sem cadastro responde igual
    assert.deepEqual(await consultar(t.slug, `w=33911110002&dia=${dia}`), DESCONHECIDO);
    // marcar com o número dos outros não dá o cadastro deles
    const curioso = await marcar(t, { inicio: `${dia}T11:00`, nome: "Curioso" });
    assert.deepEqual(await consultar(t.slug, busca, curioso.cookie), DESCONHECIDO);
  }));

test("barbearia real: marcar sem nome não revela se o número é cliente", () =>
  comLojaReal(async (t) => {
    const semNome = { nome: undefined, inicio: `${dia}T11:00` };
    const pedeNome = { status: 400, corpo: { erro: "invalido", mensagem: "Informe o nome, com 2 a 60 caracteres." } };
    const dono = await marcar(t);
    assert.deepEqual(await enviar(t.slug, pedido(t, semNome)), pedeNome);
    assert.deepEqual(await enviar(t.slug, pedido(t, { ...semNome, whatsapp: "33911110002" })), pedeNome);
    // o aparelho do cadastro já é conhecido e a tela não manda o nome
    await marcar(t, semNome, dono.cookie);
  }));

test("barbearia real: o quarto horário futuro do número é recusado; remarcar e outra origem passam", () =>
  comLojaReal(async (t) => {
    let cookie = "";
    const ids: string[] = [];
    for (const hora of ["09:00", "10:00", "11:00"]) {
      const m = await marcar(t, { inicio: `${dia}T${hora}` }, cookie);
      cookie = m.cookie;
      ids.push(m.id);
    }
    assert.deepEqual(await enviar(t.slug, pedido(t, { inicio: `${dia}T14:00`, nome: "Lucas" }), cookie), LIMITE);
    assert.equal(await marcados(t), 3);
    // outro número não é afetado
    await marcar(t, { inicio: `${dia}T14:00`, whatsapp: "33911110002" });
    const r = await mudar(t.slug, ids[0], { w: W, acao: "remarcar", inicio: `${dia}T15:00` }, cookie);
    assert.equal(r.status, 200);

    const [eu] = (await db.from("clientes").select("id").eq("barbearia_id", t.barbeariaId).eq("whatsapp", W)).data!;
    const painel = await agendar(db, {
      barbeariaId: t.barbeariaId, barbeiroId: t.barbeiroIds[0], inicio: `${dia}T16:00`,
      servicoIds: [t.servicoIds.corte], cliente: { id: eu.id }, origem: "painel",
    });
    assert.ok(painel.ok);

    // cancelado e passado não contam
    for (const id of ids.slice(0, 2)) await mudar(t.slug, id, { w: W, acao: "cancelar" }, cookie);
    await inserir(t, eu.id, "2020-01-02T10:00");
    await marcar(t, { inicio: `${dia}T17:00` }, cookie);
  }));

test("barbearia real: pedidos simultâneos não passam do limite", () =>
  comLojaReal(async (t) => {
    const primeiro = await marcar(t, { inicio: `${dia}T09:00` });
    const respostas = await Promise.all(
      ["10:00", "11:00", "14:00", "15:00", "16:00"].map((h) =>
        enviar(t.slug, pedido(t, { inicio: `${dia}T${h}` }), primeiro.cookie)),
    );
    for (const r of respostas) if (r.status !== 201) assert.deepEqual(r, LIMITE);
    // entram exatamente as duas vagas que sobravam: nem a mais, nem todos recusados
    assert.equal(respostas.filter((r) => r.status === 201).length, 2);
    assert.equal(await marcados(t), 3);
  }));

test("demonstração: sem cookie, lista, cancela, mostra o nome e passa de 3 horários", () =>
  comLoja(async (t) => {
    const ids: string[] = [];
    for (const hora of ["09:00", "10:00", "11:00", "14:00"]) {
      const r = await enviar(t.slug, pedido(t, { inicio: `${dia}T${hora}` }));
      assert.equal(r.status, 201);
      assert.equal(r.gravado, undefined);
      ids.push(r.corpo.agendamento.id);
    }
    assert.equal((await listar(t.slug, `w=${W}`)).corpo.length, 4);
    assert.equal((await consultar(t.slug, `w=${W}&dia=${dia}`)).corpo.nome, "Lucas");
    assert.equal((await mudar(t.slug, ids[0], { w: W, acao: "cancelar" })).status, 200);
  }));

/** Toma o horário entre a leitura da agenda e o insert da rota: o 409 que chega com o cadastro já criado. */
async function comHorarioTomadoNaGravacao<R>(t: T, inicio: string, fn: () => Promise<R>): Promise<R> {
  const [outro] = await criarClientes(db, t.barbeariaId, ["33911110009"]);
  const original = globalThis.fetch;
  let tomado = false;
  globalThis.fetch = async (url, init) => {
    if (!tomado && init?.method === "POST" && String(url).includes("/rest/v1/agendamentos")) {
      tomado = true;
      await inserir(t, outro, inicio);
    }
    return original(url, init);
  };
  try {
    return await fn();
  } finally {
    globalThis.fetch = original;
  }
}

test("barbearia real: quem criou o cadastro num 409 continua reconhecido na segunda tentativa", () =>
  comLojaReal(async (t) => {
    const tomado = await comHorarioTomadoNaGravacao(t, `${dia}T10:00`, () => enviar(t.slug, pedido(t)));
    assert.equal(tomado.status, 409);
    const cookie = tomado.gravado?.split(";")[0];
    assert.equal((await consultar(t.slug, `w=${W}&dia=${dia}`, cookie)).corpo.nome, "Lucas");
    // a tela não manda o nome de quem já é conhecido
    const de_novo = await marcar(t, { inicio: `${dia}T11:00`, nome: undefined }, cookie);
    assert.equal((await consultar(t.slug, `w=${W}&dia=${dia}`, de_novo.cookie)).corpo.nome, "Lucas");
  }));

test("barbearia real: cadastro do painel no mesmo minuto da marcação não é reconhecido", () =>
  comLojaReal(async (t) => {
    const [eu] = await criarClientes(db, t.barbeariaId, [W]);
    const m = await marcar(t);
    const g = await db.from("agendamentos").select("criado_em").eq("id", m.id).single();
    await db.from("clientes").update({ criado_em: g.data!.criado_em }).eq("id", eu);
    assert.deepEqual(await consultar(t.slug, `w=${W}&dia=${dia}`, m.cookie), DESCONHECIDO);
  }));

test("barbearia real: depois de 21 marcações o aparelho ainda é o do cadastro", () =>
  comLojaReal(async (t) => {
    let cookie = "";
    const ids: string[] = [];
    for (let i = 0; i < 21; i++) {
      const m = await marcar(t, {}, cookie);
      cookie = m.cookie;
      ids.push(m.id);
      assert.equal((await mudar(t.slug, m.id, { w: W, acao: "cancelar" }, cookie)).status, 200);
      // o cadastro e o primeiro horário ficam num minuto que os outros 20 não repetem
      if (i === 0) {
        const antigo = { criado_em: "2030-01-01T10:00:00-03:00" };
        await db.from("clientes").update(antigo).eq("barbearia_id", t.barbeariaId);
        await db.from("agendamentos").update(antigo).eq("id", m.id);
      }
    }
    assert.equal((await consultar(t.slug, `w=${W}&dia=${dia}`, cookie)).corpo.nome, "Lucas");
    // o primeiro horário saiu dos 20 guardados
    assert.deepEqual(await mudar(t.slug, ids[0], { w: W, acao: "cancelar" }, cookie), OUTRO_APARELHO);
  }));

async function assinar(t: T, clienteId: string) {
  const plano = await db
    .from("planos")
    .insert({ barbearia_id: t.barbeariaId, nome: "Mensal", preco: 90, tipo: "cortes", cortes_mes: 4, servico_ids: [t.servicoIds.corte] })
    .select("id")
    .single();
  const hoje = hojeDemo(0);
  const r = await db.from("assinaturas").insert({
    barbearia_id: t.barbeariaId, cliente_id: clienteId, plano_id: plano.data!.id, inicio: hoje, vence_em: addDias(hoje, 30),
  });
  assert.equal(r.error, null);
}

const precoNaTela = (a: { total: number; aviso?: unknown; uso?: unknown; conferir?: boolean }) => [a.total, a.aviso, a.uso, a.conferir];

test("barbearia real: quem marca com o número de um assinante vê o preço de tabela e nada do plano", () =>
  comLojaReal(async (t) => {
    const [eu] = await criarClientes(db, t.barbeariaId, [W]);
    await assinar(t, eu);
    const criado = await enviar(t.slug, pedido(t));
    assert.equal(criado.status, 201);
    assert.deepEqual(precoNaTela(criado.corpo.agendamento), [50, null, null, true]);
    const { id } = criado.corpo.agendamento;
    const cookie = criado.gravado!.split(";")[0];
    // no banco fica o preço de verdade
    assert.equal(Number((await ler(id)).total), 0);

    const [naLista] = (await listar(t.slug, `w=${W}`, cookie)).corpo;
    assert.deepEqual([naLista.total, naLista.conferir], [50, true]);
    const r = await mudar(t.slug, id, { w: W, acao: "remarcar", inicio: `${dia}T15:00` }, cookie);
    assert.deepEqual(precoNaTela(r.corpo.agendamento), [50, null, null, true]);
    // em outro ciclo o plano é recalculado, e continua escondido
    const adiante = await mudar(t.slug, id, { w: W, acao: "remarcar", inicio: `${addDias(dia, 40)}T15:00` }, cookie);
    assert.deepEqual(precoNaTela(adiante.corpo.agendamento), [50, null, null, true]);
    assert.equal(Number((await ler(id)).total), 0);
  }));

test("barbearia real: o aparelho do cadastro vê o preço com o plano", () =>
  comLojaReal(async (t) => {
    const primeiro = await marcar(t);
    const [eu] = (await db.from("clientes").select("id").eq("barbearia_id", t.barbeariaId)).data!;
    await assinar(t, eu.id);
    const criado = await enviar(t.slug, pedido(t, { inicio: `${dia}T11:00`, nome: undefined }), primeiro.cookie);
    assert.equal(criado.status, 201);
    assert.deepEqual(precoNaTela(criado.corpo.agendamento), [0, null, "1 de 4", undefined]);
    const { id } = criado.corpo.agendamento;
    const cookie = criado.gravado!.split(";")[0];
    const naLista = (await listar(t.slug, `w=${W}`, cookie)).corpo.find((h: { id: string }) => h.id === id);
    assert.deepEqual([naLista.total, naLista.conferir], [0, undefined]);
    const r = await mudar(t.slug, id, { w: W, acao: "remarcar", inicio: `${dia}T15:00` }, cookie);
    assert.deepEqual([r.corpo.agendamento.total, r.corpo.agendamento.conferir], [0, undefined]);
  }));

test("demonstração: assinante continua vendo o plano, sem cookie", () =>
  comLoja(async (t) => {
    const [eu] = await criarClientes(db, t.barbeariaId, [W]);
    await assinar(t, eu);
    const criado = await enviar(t.slug, pedido(t));
    assert.deepEqual(precoNaTela(criado.corpo.agendamento), [0, null, "1 de 4", undefined]);
    const [naLista] = (await listar(t.slug, `w=${W}`)).corpo;
    assert.deepEqual([naLista.total, naLista.conferir], [0, undefined]);
  }));
