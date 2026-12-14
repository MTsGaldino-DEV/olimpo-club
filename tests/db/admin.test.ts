// Tela do operador: criar, suspender e trocar a senha, com o cliente de chave secreta.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import * as modulo from "node:module";
import { after, test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { admin, criarBarbeariaTeste, publico } from "./ajuda.ts";

type Resolver = (nome: string, contexto: unknown, proximo: (nome: string, contexto: unknown) => unknown) => unknown;
// os tipos do Node instalados (v20) ainda não conhecem registerHooks
(modulo as unknown as { registerHooks: (g: { resolve: Resolver }) => void }).registerHooks({
  resolve: (nome, contexto, proximo) =>
    proximo(nome === "next/navigation" || nome === "next/headers" ? `${nome}.js` : nome, contexto),
});

const { criarBarbearia, definirAtiva, ehAdmin, listarBarbearias, novaSenha } = await import("../../lib/servidor/admin.ts");

const db = admin();
const emails: string[] = [];
const slugs: string[] = [];
const lojas: { limpar(): Promise<void> }[] = [];

function pedido() {
  const sufixo = randomUUID().slice(0, 8);
  const p = { nome: "Barbearia São João", slug: `op-${sufixo}`, email: `op-${sufixo}@teste.local`, cidade: "Valadares" };
  emails.push(p.email);
  slugs.push(p.slug);
  return p;
}

async function contaDe(email: string) {
  const r = await db.auth.admin.listUsers({ perPage: 1000 });
  assert.equal(r.error, null);
  return r.data.users.find((u) => u.email === email);
}

const lojaDe = async (slug: string) => (await db.from("barbearias").select("*").eq("slug", slug).maybeSingle()).data;

async function entra(email: string, senha: string) {
  const cliente = publico();
  const { error } = await cliente.auth.signInWithPassword({ email, password: senha });
  return error ? null : cliente;
}

async function criada() {
  const p = pedido();
  const r = await criarBarbearia(db, p);
  assert.ok(r.ok, JSON.stringify(r));
  return { ...p, senha: r.senha, loja: (await lojaDe(p.slug))! };
}

after(async () => {
  for (const slug of slugs) await db.from("barbearias").delete().eq("slug", slug);
  for (const t of lojas) await t.limpar();
  for (const email of emails) {
    const conta = await contaDe(email);
    if (conta) await db.auth.admin.deleteUser(conta.id);
  }
});

test("criação completa: conta que entra, barbearia real, expediente, logo e automações", async () => {
  const { email, senha, loja } = await criada();
  assert.equal(senha.length, 12);
  assert.ok(await entra(email, senha));
  assert.equal(loja.dono_id, (await contaDe(email))!.id);
  assert.deepEqual([loja.nome, loja.cidade, loja.demo, loja.ativa], ["Barbearia São João", "Valadares", false, true]);
  assert.deepEqual(loja.expediente["2"], [540, 1140]);
  assert.equal(loja.expediente["1"], null);
  assert.match(loja.logo_svg, />BS<\/text>/);
  const automacoes = await db.from("automacoes").select("tipo, modo").eq("barbearia_id", loja.id);
  assert.equal(automacoes.data!.length, 4);
  assert.ok(automacoes.data!.every((a) => a.modo === "semi"));
});

test("endereço em branco sai do nome", async () => {
  const p = pedido();
  const slug = p.slug.replace("op-", "zona-");
  slugs.push(slug);
  const r = await criarBarbearia(db, { ...p, nome: `Zona ${slug.slice(5)}`, slug: "" });
  assert.ok(r.ok, JSON.stringify(r));
  assert.ok(await lojaDe(slug));
});

test("recusa nome, endereço e e-mail inválidos sem criar nada", async () => {
  const p = pedido();
  const ruins = [
    { nome: "   " },
    { nome: 7 },
    ...["ab", "Com Espaço", "a".repeat(41), "admin", "suspensa", "login", "painel", "api"].map((slug) => ({ slug })),
    { email: "sem-arroba" },
  ];
  for (const ruim of ruins) {
    const r = await criarBarbearia(db, { ...p, ...ruim } as typeof p);
    assert.equal(r.ok, false, JSON.stringify(ruim));
  }
  assert.equal(await contaDe(p.email), undefined);
  assert.equal(await lojaDe(p.slug), null);
});

test("endereço repetido não deixa conta órfã", async () => {
  const primeira = await criada();
  const p = pedido();
  const r = await criarBarbearia(db, { ...p, slug: primeira.slug });
  assert.equal(r.ok, false);
  assert.equal(await contaDe(p.email), undefined);
});

test("e-mail repetido é recusado", async () => {
  const primeira = await criada();
  const p = pedido();
  const r = await criarBarbearia(db, { ...p, email: primeira.email });
  assert.equal(r.ok, false);
  assert.equal(await lojaDe(p.slug), null);
  assert.ok(await entra(primeira.email, primeira.senha), "a conta que já existia continua valendo");
});

test("falha no meio da criação apaga a barbearia e a conta", async () => {
  const p = pedido();
  const quebrado = Object.assign(Object.create(db), {
    from: (tabela: string) =>
      tabela === "automacoes" ? { insert: async () => ({ data: null, error: { message: "falha de teste" } }) } : db.from(tabela),
  }) as SupabaseClient;
  await assert.rejects(criarBarbearia(quebrado, p), /falha de teste/);
  assert.equal(await lojaDe(p.slug), null);
  assert.equal(await contaDe(p.email), undefined);
});

test("conta de dono não passa por exigirAdmin; a do operador passa", async () => {
  const { email, senha } = await criada();
  const claims = async (cliente: SupabaseClient) => (await cliente.auth.getClaims()).data!.claims;
  assert.equal(ehAdmin(await claims((await entra(email, senha))!)), false);

  const p = pedido();
  const r = await db.auth.admin.createUser({ email: p.email, password: senha, email_confirm: true, app_metadata: { papel: "admin" } });
  assert.equal(r.error, null);
  assert.equal(ehAdmin(await claims((await entra(p.email, senha))!)), true);
  assert.equal(ehAdmin(undefined), false);
});

test("lista com e-mail do dono, data, situação e marca de demonstração", async () => {
  const { email, loja } = await criada();
  const demo = await criarBarbeariaTeste(db);
  lojas.push(demo);
  const lista = await listarBarbearias(db);
  const real = lista.find((b) => b.id === loja.id)!;
  assert.deepEqual([real.slug, real.email, real.ativa, real.demo], [loja.slug, email, true, false]);
  assert.ok(real.criadoEm);
  const outra = lista.find((b) => b.id === demo.barbeariaId)!;
  assert.deepEqual([outra.email, outra.demo], ["", true]);
});

test("suspende e reativa; demonstração e id inexistente são recusados", async () => {
  const { loja, slug } = await criada();
  assert.deepEqual(await definirAtiva(db, loja.id, false), { ok: true });
  assert.equal((await lojaDe(slug))!.ativa, false);
  assert.deepEqual(await definirAtiva(db, loja.id, true), { ok: true });
  assert.equal((await lojaDe(slug))!.ativa, true);

  const demo = await criarBarbeariaTeste(db);
  lojas.push(demo);
  for (const id of [demo.barbeariaId, randomUUID(), "nada"]) assert.equal((await definirAtiva(db, id, false)).ok, false, id);
  assert.equal((await lojaDe(demo.slug))!.ativa, true);
});

test("nova senha troca a anterior; demonstração é recusada", async () => {
  const { loja, email, senha } = await criada();
  const r = await novaSenha(db, loja.id);
  assert.ok(r.ok, JSON.stringify(r));
  assert.notEqual(r.senha, senha);
  assert.equal(await entra(email, senha), null);
  assert.ok(await entra(email, r.senha));

  const p = pedido();
  const conta = await db.auth.admin.createUser({ email: p.email, password: senha, email_confirm: true });
  assert.equal(conta.error, null);
  const demo = await criarBarbeariaTeste(db, { donoId: conta.data.user!.id });
  lojas.push(demo);
  assert.equal((await novaSenha(db, demo.barbeariaId)).ok, false);
  assert.ok(await entra(p.email, senha), "a senha da demonstração não mudou");
  assert.equal((await novaSenha(db, "nada")).ok, false);
});
