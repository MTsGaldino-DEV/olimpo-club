// Cadastro de clientes com a sessão do dono (vale a RLS). O cliente admin prova que o filtro por barbearia
// vale sozinho. Os argumentos podem ser qualquer coisa.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { decodificar } from "../../lib/importar.ts";
import { addDias } from "../../lib/horarios.ts";
import { hojeDemo, paraBanco } from "../../lib/relogio.ts";
import { todas } from "../../lib/servidor/carregar.ts";
import {
  excluirCliente,
  fichaCliente,
  gravarCliente,
  importarClientes,
  listarClientes,
} from "../../lib/servidor/painel-cadastro.ts";
import { admin, criarBarbeariaTeste, criarClientes, publico } from "./ajuda.ts";

type Loja = Awaited<ReturnType<typeof criarBarbeariaTeste>>;
const db = admin();
const usuarios: string[] = [];
let loja: Loja;
let outra: Loja;
let barbearia: { id: string; deslocamentoDias: number };
let dono: SupabaseClient;
const hoje = hojeDemo(0);

before(async () => {
  const email = `cadastro-${randomUUID().slice(0, 8)}@teste.local`;
  const senha = "senha-de-teste-123";
  const r = await db.auth.admin.createUser({ email, password: senha, email_confirm: true });
  assert.equal(r.error, null);
  usuarios.push(r.data.user!.id);
  loja = await criarBarbeariaTeste(db, { donoId: r.data.user!.id });
  outra = await criarBarbeariaTeste(db);
  barbearia = { id: loja.barbeariaId, deslocamentoDias: 0 };
  dono = publico();
  assert.equal((await dono.auth.signInWithPassword({ email, password: senha })).error, null);
});

after(async () => {
  await loja?.limpar();
  await outra?.limpar();
  for (const u of usuarios) await db.auth.admin.deleteUser(u);
});

const clientesDe = (barbeariaId: string) =>
  todas<{ id: string; nome: string; whatsapp: string; nascimento: string | null }>(() =>
    db.from("clientes").select("id, nome, whatsapp, nascimento").eq("barbearia_id", barbeariaId).order("whatsapp"),
  );
const zerar = async (barbeariaId: string) =>
  assert.equal((await db.from("clientes").delete().eq("barbearia_id", barbeariaId)).error, null);
const ansi = (texto: string) => Uint8Array.from(texto, (c) => c.charCodeAt(0));

test("importar: arquivo windows-1252, inválida com a linha, duplicado uma vez e repetir não sobrescreve", async () => {
  await zerar(loja.barbeariaId);
  // o mesmo número em outra barbearia não conta como "já existia"
  await criarClientes(db, outra.barbeariaId, ["33999990000"]);
  const texto = decodificar(
    ansi(
      "nome;whatsapp;nascimento\r\nJoão;(33) 99999-0000;05/03/1990\r\nZé;+55 33 98888-0000;\r\nSem número;;\r\nJoão 2;33999990000;\r\n",
    ),
  );
  const primeira = await importarClientes(dono, loja.barbeariaId, texto);
  assert.equal(primeira.erro, undefined);
  assert.equal(primeira.novos, 2);
  assert.equal(primeira.jaExistiam, 0);
  assert.deepEqual(
    primeira.invalidos.map((i) => i.linha),
    [4],
  );
  const gravados = await clientesDe(loja.barbeariaId);
  assert.deepEqual(
    gravados.map((c) => [c.nome, c.whatsapp, c.nascimento]),
    [
      ["Zé", "33988880000", null],
      ["João", "33999990000", "1990-03-05"],
    ],
  );

  const de_novo = await importarClientes(dono, loja.barbeariaId, "Outro nome;33999990000;01/01/2000\nNova;33977770000");
  assert.equal(de_novo.novos, 1);
  assert.equal(de_novo.jaExistiam, 1);
  const joao = (await clientesDe(loja.barbeariaId)).find((c) => c.whatsapp === "33999990000")!;
  assert.equal(joao.nome, "João");
  assert.equal(joao.nascimento, "1990-03-05");
});

test("importar: 5000 linhas sobre um cadastro com mais de 1000 clientes conta certo", async () => {
  await zerar(loja.barbeariaId);
  const numero = (i: number) => `339${String(10_000_000 + i)}`;
  const linhas = (n: number, nome: string) => Array.from({ length: n }, (_, i) => `${nome} ${i};${numero(i)}`).join("\n");
  const antes = await importarClientes(dono, loja.barbeariaId, linhas(1200, "Antigo"));
  assert.deepEqual([antes.novos, antes.jaExistiam], [1200, 0]);
  const depois = await importarClientes(dono, loja.barbeariaId, `nome;whatsapp\n${linhas(5000, "Novo")}`);
  assert.equal(depois.erro, undefined);
  assert.deepEqual([depois.novos, depois.jaExistiam], [3800, 1200]);
  const todos = await clientesDe(loja.barbeariaId);
  assert.equal(todos.length, 5000);
  assert.equal(todos.filter((c) => c.nome.startsWith("Antigo")).length, 1200);
});

test("importar: passar de 5000 linhas, de 1 MB ou não ser texto recusa o arquivo inteiro", async () => {
  await zerar(loja.barbeariaId);
  const muitas = Array.from({ length: 5001 }, (_, i) => `Cliente;339${String(20_000_000 + i)}`).join("\n");
  for (const texto of [muitas, `Ana;33999990000\n${" ".repeat(1024 * 1024)}`, "PK\u0003\u0004\0\0planilha"]) {
    const r = await importarClientes(dono, loja.barbeariaId, texto);
    assert.ok(r.erro, "deveria recusar");
    assert.equal(r.novos, 0);
  }
  assert.equal((await clientesDe(loja.barbeariaId)).length, 0);
  // a sessão do dono não grava na barbearia dos outros
  await assert.rejects(importarClientes(dono, outra.barbeariaId, "Ana;33999990001"));
});

test("listar: 50 por página, busca por nome ou número sem deixar o texto mexer no filtro", async () => {
  await zerar(loja.barbeariaId);
  const nomes = [...Array.from({ length: 57 }, (_, i) => `Cliente ${String(i).padStart(2, "0")}`)];
  nomes.push("Ana (filha), 100%", "Zeca_1", "Zeca 1");
  const csv = nomes.map((n, i) => `"${n}";339300000${String(i).padStart(2, "0")}`).join("\n");
  assert.equal((await importarClientes(dono, loja.barbeariaId, csv)).novos, 60);

  const primeira = await listarClientes(dono, loja.barbeariaId, {});
  assert.equal(primeira.total, 60);
  assert.equal(primeira.pagina, 1);
  assert.equal(primeira.clientes.length, 50);
  assert.equal(primeira.clientes[0].nome, "Ana (filha), 100%");
  assert.equal((await listarClientes(dono, loja.barbeariaId, { pagina: "2" })).clientes.length, 10);
  const alem = await listarClientes(dono, loja.barbeariaId, { pagina: 9 });
  assert.deepEqual([alem.clientes.length, alem.total], [0, 60]);
  for (const pagina of ["x", -3, 1e30, {}]) await listarClientes(dono, loja.barbeariaId, { pagina });

  const achar = async (busca: unknown) => (await listarClientes(dono, loja.barbeariaId, { busca })).clientes.map((c) => c.nome);
  assert.deepEqual(await achar("cliente 07"), ["Cliente 07"]);
  assert.deepEqual(await achar("(33) 9 3000-0007"), ["Cliente 07"]);
  assert.deepEqual(await achar("+55 33 93000-0007"), ["Cliente 07"]);
  for (const busca of ["(filha), 100%", "%", ",", "(", ")"]) assert.deepEqual(await achar(busca), ["Ana (filha), 100%"], busca);
  assert.deepEqual(await achar("_"), ["Zeca_1"]);
  assert.deepEqual(await achar("x,nome.ilike.*"), []);
  assert.deepEqual(await achar("a),or(nome.neq.a"), []);
  assert.equal((await listarClientes(dono, loja.barbeariaId, { busca: ["x"] })).total, 60);

  // o filtro por barbearia não depende da RLS
  assert.equal((await listarClientes(db, outra.barbeariaId, { busca: "cliente 07" })).total, 0);
  assert.equal((await listarClientes(dono, outra.barbeariaId, {})).total, 0);
});

test("ficha: próximo horário, histórico, total, última visita, ritmo e plano; a de outra barbearia vem vazia", async () => {
  await zerar(loja.barbeariaId);
  const [id] = await criarClientes(db, loja.barbeariaId, ["33940000001"]);
  const marcar = (dia: string, status: string, total: number) => ({
    barbearia_id: loja.barbeariaId,
    barbeiro_id: loja.barbeiroIds[0],
    cliente_id: id,
    inicio: paraBanco(`${dia}T10:00`),
    fim: paraBanco(`${dia}T10:30`),
    servico_ids: [loja.servicoIds.corte, loja.servicoIds.barba],
    total,
    status,
    origem: "painel",
    criado_em: paraBanco(`${hoje}T08:00`),
  });
  const ag = await db
    .from("agendamentos")
    .insert([
      marcar(addDias(hoje, -40), "marcado", 50),
      marcar(addDias(hoje, -20), "marcado", 35),
      marcar(addDias(hoje, -10), "faltou", 99),
      marcar(addDias(hoje, 5), "marcado", 75),
      marcar(addDias(hoje, 9), "cancelado", 75),
    ]);
  assert.equal(ag.error, null);
  const plano = await db
    .from("planos")
    .insert({ barbearia_id: loja.barbeariaId, nome: "Clube", preco: 80, tipo: "cortes", cortes_mes: 4, servico_ids: [loja.servicoIds.corte] })
    .select("id")
    .single();
  assert.equal(plano.error, null);
  const assinatura = await db.from("assinaturas").insert({
    barbearia_id: loja.barbeariaId,
    cliente_id: id,
    plano_id: plano.data!.id,
    inicio: addDias(hoje, -5),
    vence_em: addDias(hoje, 25),
  });
  assert.equal(assinatura.error, null);

  const f = (await fichaCliente(dono, barbearia, id))!;
  assert.equal(f.nome, "Cliente 1");
  assert.equal(f.whatsapp, "33940000001");
  assert.equal(f.lembretes, true);
  assert.deepEqual(f.naoChamar, []);
  assert.equal(f.proximo!.inicio, `${addDias(hoje, 5)}T10:00`);
  assert.equal(f.proximo!.barbeiro, "Barbeiro A");
  assert.equal(f.proximo!.servicos, "Corte e Barba");
  assert.equal(f.ultimaVisita, addDias(hoje, -20));
  assert.equal(f.gasto, 85);
  assert.match(f.ritmo, /^Ritmo: /);
  assert.equal(f.historico.length, 5);
  assert.equal(f.historico[0].inicio, `${addDias(hoje, 9)}T10:00`); // o mais recente primeiro
  assert.equal(f.historico[0].status, "cancelado");
  assert.deepEqual(f.plano, { nome: "Clube", venceEm: addDias(hoje, 25), vencido: false, cortesMes: 4, usados: 0 });

  assert.equal(await fichaCliente(db, { id: outra.barbeariaId, deslocamentoDias: 0 }, id), null);
  for (const ruim of ["não-é-uuid", randomUUID(), undefined, 7]) assert.equal(await fichaCliente(dono, barbearia, ruim), null);
});

const pedido = (mudanca: Record<string, unknown> = {}) => ({
  nome: "  Beto  Lima ",
  whatsapp: "(33) 9 5000-0001",
  nascimento: "",
  lembretes: true,
  naoChamar: [] as string[],
  ...mudanca,
});

test("gravar: cria, edita, não repete número e não mexe em cliente de outra barbearia", async () => {
  await zerar(loja.barbeariaId);
  const criado = await gravarCliente(dono, barbearia, pedido());
  assert.equal(criado.ok, true);
  const id = criado.id!;
  const editado = await gravarCliente(
    dono,
    barbearia,
    pedido({ id, nome: "Beto", nascimento: "1991-07-02", lembretes: false, naoChamar: ["sumido", "sumido", "lembrete"] }),
  );
  assert.equal(editado.ok, true);
  const f = (await fichaCliente(dono, barbearia, id))!;
  assert.deepEqual(
    [f.nome, f.whatsapp, f.nascimento, f.lembretes, f.naoChamar],
    ["Beto", "33950000001", "1991-07-02", false, ["sumido", "lembrete"]],
  );

  const repetido = await gravarCliente(dono, barbearia, pedido({ nome: "Outro" }));
  assert.equal(repetido.ok, false);
  assert.match(repetido.mensagem!, /já existe/i);
  const segundo = await gravarCliente(dono, barbearia, pedido({ whatsapp: "33950000002" }));
  assert.equal((await gravarCliente(dono, barbearia, pedido({ id: segundo.id }))).ok, false);

  for (const ruim of [
    { nome: "a" },
    { nome: "x".repeat(61) },
    { nome: 7 },
    { whatsapp: "33 9 9999" },
    { whatsapp: null },
    { nascimento: "02/07/1991" },
    { nascimento: "1899-12-31" },
    { nascimento: hoje },
    { lembretes: "sim" },
    { naoChamar: ["qualquer"] },
    { naoChamar: "sumido" },
    { id: 5 },
    { id: "não-é-uuid" },
    { id: randomUUID() },
  ])
    assert.equal((await gravarCliente(dono, barbearia, pedido({ whatsapp: "33950000003", ...ruim }))).ok, false, JSON.stringify(ruim));
  assert.equal((await clientesDe(loja.barbeariaId)).length, 2);

  const [alheio] = await criarClientes(db, outra.barbeariaId, ["33960000001"]);
  assert.equal((await gravarCliente(db, barbearia, pedido({ id: alheio, whatsapp: "33950000004" }))).ok, false);
  assert.equal((await clientesDe(outra.barbeariaId)).find((c) => c.id === alheio)!.whatsapp, "33960000001");
});

test("excluir: leva o histórico junto e só na própria barbearia", async () => {
  await zerar(loja.barbeariaId);
  const [id] = await criarClientes(db, loja.barbeariaId, ["33970000001"]);
  const ag = await db.from("agendamentos").insert({
    barbearia_id: loja.barbeariaId,
    barbeiro_id: loja.barbeiroIds[1],
    cliente_id: id,
    inicio: paraBanco(`${addDias(hoje, 2)}T11:00`),
    fim: paraBanco(`${addDias(hoje, 2)}T11:30`),
    servico_ids: [loja.servicoIds.corte],
    total: 50,
    origem: "painel",
    criado_em: paraBanco(`${hoje}T08:00`),
  });
  assert.equal(ag.error, null);

  assert.equal((await excluirCliente(db, outra.barbeariaId, id)).ok, false);
  for (const ruim of ["x", undefined, randomUUID()]) assert.equal((await excluirCliente(dono, loja.barbeariaId, ruim)).ok, false);
  assert.equal((await clientesDe(loja.barbeariaId)).length, 1);

  assert.deepEqual(await excluirCliente(dono, loja.barbeariaId, id), { ok: true });
  assert.equal((await clientesDe(loja.barbeariaId)).length, 0);
  assert.deepEqual((await db.from("agendamentos").select("id").eq("cliente_id", id)).data, []);
});
