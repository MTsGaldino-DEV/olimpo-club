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

async function consultar(slug: string, busca: string) {
  const r = await GET(new Request(`http://teste/api/${slug}/cliente?${busca}`), { params: Promise.resolve({ slug }) });
  return { status: r.status, corpo: await r.json() };
}

async function enviar(slug: string, corpo: unknown) {
  const pedido = new Request(`http://teste/api/${slug}/agendamentos`, {
    method: "POST",
    body: typeof corpo === "string" ? corpo : JSON.stringify(corpo),
  });
  const r = await POST(pedido, { params: Promise.resolve({ slug }) });
  return { status: r.status, corpo: await r.json() };
}

async function listar(slug: string, busca: string) {
  const r = await LISTAR(new Request(`http://teste/api/${slug}/agendamentos?${busca}`), { params: Promise.resolve({ slug }) });
  return { status: r.status, corpo: await r.json() };
}

async function mudar(slug: string, id: string, corpo: unknown) {
  const pedido = new Request(`http://teste/api/${slug}/agendamentos/${id}`, {
    method: "PATCH",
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
