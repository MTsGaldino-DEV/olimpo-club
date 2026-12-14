// Números do mês e Ajustes com a sessão do dono (vale a RLS). Os argumentos podem ser qualquer coisa.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDias } from "../../lib/horarios.ts";
import { agoraDemo, hojeDemo, paraBanco } from "../../lib/relogio.ts";
import { agendar } from "../../lib/servidor/agendar.ts";
import { todas } from "../../lib/servidor/carregar.ts";
import {
  arquivarDoCatalogo,
  carregarBarbeiros,
  gravarBarbeiro,
  gravarDados,
  gravarExpediente,
  gravarServico,
  trocarSenha,
} from "../../lib/servidor/painel-ajustes.ts";
import { carregarNumeros } from "../../lib/servidor/painel-numeros.ts";
import { admin, criarBarbeariaTeste, criarClientes, diaTeste, publico } from "./ajuda.ts";

type Loja = Awaited<ReturnType<typeof criarBarbeariaTeste>>;
const db = admin();
const senha = "senha-de-teste-123";
const usuarios: string[] = [];
let loja: Loja;
let outra: Loja;
let barbearia: { id: string; deslocamentoDias: number };
let clientes: string[];
let dono: SupabaseClient;

before(async () => {
  const email = `ajustes-${randomUUID().slice(0, 8)}@teste.local`;
  const r = await db.auth.admin.createUser({ email, password: senha, email_confirm: true });
  assert.equal(r.error, null);
  usuarios.push(r.data.user!.id);
  loja = await criarBarbeariaTeste(db, { donoId: r.data.user!.id });
  outra = await criarBarbeariaTeste(db);
  barbearia = { id: loja.barbeariaId, deslocamentoDias: 0 };
  clientes = await criarClientes(db, loja.barbeariaId, ["33922220001"]);
  dono = publico();
  assert.equal((await dono.auth.signInWithPassword({ email, password: senha })).error, null);
});

after(async () => {
  await loja?.limpar();
  await outra?.limpar();
  for (const u of usuarios) await db.auth.admin.deleteUser(u);
});

async function linha(tabela: string, id: string) {
  const r = await db.from(tabela).select("*").eq("id", id).single();
  assert.equal(r.error, null);
  return r.data!;
}
async function porNome(tabela: string, nome: string) {
  const r = await db.from(tabela).select("*").eq("barbearia_id", loja.barbeariaId).eq("nome", nome).single();
  assert.equal(r.error, null);
  return r.data!;
}
const servico = (mudanca: Record<string, unknown> = {}) => ({ nome: "Pezinho", tipo: "Cabelo", preco: 20, min: 15, itens: null, ...mudanca });

test("serviço: cria no fim da lista, edita e recusa valores inválidos", async () => {
  assert.deepEqual(await gravarServico(dono, loja.barbeariaId, servico({ nome: "  Pezinho " })), { ok: true });
  const p = await porNome("servicos", "Pezinho");
  assert.equal(p.ordem, 3);
  assert.equal(p.itens, null);
  assert.deepEqual(await gravarServico(dono, loja.barbeariaId, servico({ id: p.id, preco: 0.01, min: 45 })), { ok: true });
  const editado = await linha("servicos", p.id);
  assert.equal(Number(editado.preco), 0.01);
  assert.equal(editado.min, 45);
  for (const ruim of [
    { nome: " " },
    { nome: "x".repeat(61) },
    { nome: 7 },
    { tipo: "" },
    { preco: 0 },
    { preco: 0.009 },
    { preco: "10" },
    { preco: NaN },
    { min: 0 },
    { min: 20 },
    { min: -15 },
    { min: 15.5 },
    { min: "30" },
    { itens: "corte" },
    { id: 7 },
    { id: "nao-e-uuid" },
    { id: outra.servicoIds.corte },
  ])
    assert.equal((await gravarServico(dono, loja.barbeariaId, servico(ruim))).ok, false, JSON.stringify(ruim));
  assert.equal((await gravarServico(dono, loja.barbeariaId, null)).ok, false);
  assert.equal((await linha("servicos", outra.servicoIds.corte)).nome, "Corte");
});

test("combo: precisa de 2 ou mais avulsos desta barbearia e não muda de espécie", async () => {
  const { corte, barba, combo } = loja.servicoIds;
  const combinado = (itens: unknown) => servico({ nome: "Corte + Barba 2", tipo: "Combo", preco: 70, min: 60, itens });
  for (const ruim of [[], [corte], [corte, corte], [corte, combo], [corte, outra.servicoIds.barba], [corte, "x"], [corte, 7]])
    assert.equal((await gravarServico(dono, loja.barbeariaId, combinado(ruim))).ok, false, JSON.stringify(ruim));
  // avulso que já é item não vira combo, e combo não vira avulso
  const p = await porNome("servicos", "Pezinho");
  assert.equal((await gravarServico(dono, loja.barbeariaId, { ...combinado([barba, p.id]), id: corte })).ok, false);
  assert.equal((await gravarServico(dono, loja.barbeariaId, servico({ id: combo }))).ok, false);
  assert.deepEqual(await gravarServico(dono, loja.barbeariaId, combinado([corte, p.id])), { ok: true });
  assert.deepEqual((await porNome("servicos", "Corte + Barba 2")).itens, [corte, p.id]);
});

test("combos com item em comum não entram no mesmo agendamento", async () => {
  const outroCombo = (await porNome("servicos", "Corte + Barba 2")).id;
  const r = await agendar(db, {
    barbeariaId: loja.barbeariaId,
    barbeiroId: loja.barbeiroIds[0],
    inicio: `${diaTeste()}T09:00`,
    servicoIds: [loja.servicoIds.combo, outroCombo],
    cliente: { id: clientes[0] },
    origem: "cliente",
  });
  assert.equal(r.ok, false);
});

test("arquivar: item de combo ou de plano é recusado, com o nome de quem usa", async () => {
  const { corte, barba, combo } = loja.servicoIds;
  const emCombo = await arquivarDoCatalogo(dono, loja.barbeariaId, barba);
  assert.equal(emCombo.ok, false);
  assert.match(emCombo.mensagem!, /combo “Combo”/);
  assert.equal((await linha("servicos", barba)).ativo, true);

  assert.deepEqual(await arquivarDoCatalogo(dono, loja.barbeariaId, combo), { ok: true });
  assert.equal((await linha("servicos", combo)).ativo, false);
  assert.equal((await arquivarDoCatalogo(dono, loja.barbeariaId, combo)).ok, false); // já arquivado
  assert.equal((await gravarServico(dono, loja.barbeariaId, { ...servico(), id: combo, itens: [corte, barba] })).ok, false);

  const plano = { barbearia_id: loja.barbeariaId, nome: "Mensal", preco: 100, tipo: "livre", servico_ids: [barba] };
  assert.equal((await db.from("planos").insert(plano)).error, null);
  const noPlano = await arquivarDoCatalogo(dono, loja.barbeariaId, barba);
  assert.equal(noPlano.ok, false);
  assert.match(noPlano.mensagem!, /plano “Mensal”/);
  assert.equal((await db.from("planos").delete().eq("barbearia_id", loja.barbeariaId)).error, null);
  assert.deepEqual(await arquivarDoCatalogo(dono, loja.barbeariaId, barba), { ok: true });

  for (const id of [outra.servicoIds.corte, "x", 7, undefined])
    assert.equal((await arquivarDoCatalogo(dono, loja.barbeariaId, id)).ok, false);
  assert.equal((await linha("servicos", outra.servicoIds.corte)).ativo, true);
});

test("barbeiro: cria, edita e recusa cor fora de #rrggbb", async () => {
  assert.deepEqual(await gravarBarbeiro(dono, barbearia, { nome: " Cida ", cor: "#2FB57D", ativo: true }), { ok: true });
  const c = await porNome("barbeiros", "Cida");
  assert.equal(c.ordem, 2);
  assert.equal(c.cor, "#2fb57d");
  for (const ruim of [
    { nome: "" },
    { nome: "x".repeat(41) },
    { cor: "red" },
    { cor: "#fff" },
    { cor: "#2fb57d;x" },
    { cor: 1 },
    { ativo: "false" },
    { id: outra.barbeiroIds[0] },
    { id: "x" },
  ])
    assert.equal(
      (await gravarBarbeiro(dono, barbearia, { id: c.id, nome: "Cida", cor: "#2fb57d", ativo: true, ...ruim })).ok,
      false,
      JSON.stringify(ruim),
    );
  assert.deepEqual(await gravarBarbeiro(dono, barbearia, { id: c.id, nome: "Cida", cor: "#000000", ativo: false }), { ok: true });
  const todos = await carregarBarbeiros(dono, loja.barbeariaId);
  assert.deepEqual(todos.map((b) => b.ativo), [true, true, false]);
});

test("barbeiro com horários pela frente não é desativado, e a recusa diz quantos", async () => {
  const [a, b] = loja.barbeiroIds;
  const marcar = (barbeiroId: string, hora: string) =>
    agendar(db, {
      barbeariaId: loja.barbeariaId,
      barbeiroId,
      inicio: `${diaTeste()}T${hora}`,
      servicoIds: [loja.servicoIds.corte],
      cliente: { id: clientes[0] },
      origem: "cliente",
    });
  assert.equal((await marcar(a, "10:00")).ok, true);
  assert.equal((await marcar(a, "11:00")).ok, true);
  const desativar = (id: string, nome: string) => gravarBarbeiro(dono, barbearia, { id, nome, cor: "#4f7cf3", ativo: false });
  const r = await desativar(a, "Barbeiro A");
  assert.equal(r.ok, false);
  assert.match(r.mensagem!, /2 horários marcados pela frente\. Cancele os horários \(ou peça ao cliente para remarcar\) antes de desativar\./);
  assert.equal((await linha("barbeiros", a)).ativo, true);

  // passado e cancelado não seguram
  const ontem = addDias(hojeDemo(0), -1);
  const passado = {
    barbearia_id: loja.barbeariaId,
    barbeiro_id: b,
    cliente_id: clientes[0],
    servico_ids: [loja.servicoIds.corte],
    total: 50,
    origem: "painel",
    criado_em: paraBanco(agoraDemo(0)),
  };
  const semear = await db.from("agendamentos").insert([
    { ...passado, inicio: paraBanco(`${ontem}T10:00`), fim: paraBanco(`${ontem}T10:30`), status: "marcado" },
    { ...passado, inicio: paraBanco(`${diaTeste()}T15:00`), fim: paraBanco(`${diaTeste()}T15:30`), status: "cancelado" },
  ]);
  assert.equal(semear.error, null);
  assert.deepEqual(await desativar(b, "Barbeiro B"), { ok: true });
});

test("o último barbeiro ativo não é desativado", async () => {
  const nova = await db.from("barbeiros").select("id, nome").eq("barbearia_id", loja.barbeariaId).eq("ativo", true);
  assert.equal(nova.data!.length, 1); // só o A, que tem horários: libera antes
  assert.equal((await db.from("agendamentos").delete().eq("barbearia_id", loja.barbeariaId)).error, null);
  const r = await gravarBarbeiro(dono, barbearia, { id: loja.barbeiroIds[0], nome: "Barbeiro A", cor: "#4f7cf3", ativo: false });
  assert.equal(r.ok, false);
  assert.match(r.mensagem!, /pelo menos um/);
});

test("expediente: abre antes de fechar, em múltiplos de 30 minutos, com algum dia aberto", async () => {
  const semana = (dia1: unknown) => ({ 0: null, 1: dia1, 2: [540, 1140], 3: null, 4: null, 5: null, 6: null });
  assert.deepEqual(await gravarExpediente(dono, loja.barbeariaId, semana([600, 1080])), { ok: true });
  assert.deepEqual((await linha("barbearias", loja.barbeariaId)).expediente["1"], [600, 1080]);
  for (const ruim of [
    semana([600, 600]),
    semana([1080, 600]),
    semana([615, 1080]),
    semana([600, 1470]),
    semana([-30, 600]),
    semana([600]),
    semana(["600", 1080]),
    semana(undefined),
    Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, null])),
    { ...semana(null), 7: null },
    null,
    [],
  ])
    assert.equal((await gravarExpediente(dono, loja.barbeariaId, ruim)).ok, false, JSON.stringify(ruim));
  // barbearia de outro dono: a RLS não deixa gravar
  assert.equal((await gravarExpediente(dono, outra.barbeariaId, semana([600, 1080]))).ok, false);
  assert.deepEqual((await linha("barbearias", outra.barbeariaId)).expediente["1"], [480, 1200]);
});

test("números: mês em -03:00, só o que já passou, uma linha por barbeiro e além de 1000 linhas", async () => {
  const [a, b] = loja.barbeiroIds;
  const base = {
    barbearia_id: loja.barbeariaId,
    cliente_id: clientes[0],
    servico_ids: [loja.servicoIds.corte],
    origem: "painel",
    criado_em: "2030-01-01T10:00:00-03:00",
  };
  const em = (inicio: string, barbeiro_id: string, total: number, status = "marcado") => {
    const t = Date.parse(paraBanco(inicio));
    return { ...base, barbeiro_id, total, status, inicio: paraBanco(inicio), fim: new Date(t + 60_000).toISOString() };
  };
  // 1100 atendimentos de 1 minuto em março de 2031, para o barbeiro A
  const muitos = Array.from({ length: 1100 }, (_, i) =>
    em(`2031-03-${String(1 + Math.floor(i / 100)).padStart(2, "0")}T${String(8 + Math.floor((i % 100) / 60)).padStart(2, "0")}:${String((i % 100) % 60).padStart(2, "0")}`, a, 10),
  );
  const r = await db.from("agendamentos").insert([
    ...muitos,
    em("2031-03-31T23:30", b, 40), // já é abril em UTC
    em("2031-03-20T12:00", b, 99, "cancelado"),
    em("2031-03-20T13:00", b, 99, "faltou"),
    em("2031-04-01T00:00", b, 99),
    em("2031-02-28T23:59", b, 99),
  ]);
  assert.equal(r.error, null);

  const n = await carregarNumeros(dono, loja.barbeariaId, "2031-03", "2031-05-01T00:00");
  assert.equal(n.total.atendimentos, 1101);
  assert.equal(n.total.faturamento, 11040);
  assert.equal(n.total.ticketMedio, 11040 / 1101);
  // o B está desativado, mas atendeu no mês; a Cida, desativada e sem atendimento, fica de fora
  assert.deepEqual(
    n.barbeiros.map((l) => [l.nome, l.atendimentos, l.faturamento]),
    [["Barbeiro A", 1100, 11000], ["Barbeiro B", 1, 40]],
  );
  // no mês em curso, só o que já passou
  const parcial = await carregarNumeros(dono, loja.barbeariaId, "2031-03", "2031-03-01T08:10");
  assert.equal(parcial.total.atendimentos, 10);
  const alheia = await carregarNumeros(dono, outra.barbeariaId, "2031-03", "2031-05-01T00:00");
  assert.equal(alheia.total.atendimentos, 0);
  assert.equal((await todas(() => db.from("agendamentos").select("id").eq("barbearia_id", outra.barbeariaId).order("id"))).length, 0);
});

test("arquivar: o último serviço avulso fica, para o agendamento ter o que oferecer", async () => {
  const arquivar = async (nome: string) => arquivarDoCatalogo(dono, loja.barbeariaId, (await porNome("servicos", nome)).id);
  assert.deepEqual(await arquivar("Corte + Barba 2"), { ok: true });
  assert.deepEqual(await arquivar("Corte"), { ok: true });
  const r = await arquivar("Pezinho");
  assert.equal(r.ok, false);
  assert.match(r.mensagem!, /pelo menos um serviço/);
  assert.equal((await porNome("servicos", "Pezinho")).ativo, true);
});

const ficha = (mudanca: Record<string, unknown> = {}) => ({
  nome: "Navalha de Ouro",
  cidade: "Valadares",
  endereco: "Rua A, 10",
  cor: "#2fb57d",
  instagram: "https://instagram.com/navalha",
  mapa: "",
  ...mudanca,
});

test("dados: recusa nome, cor e link inválidos sem gravar nada", async () => {
  const antes = await linha("barbearias", loja.barbeariaId);
  for (const ruim of [
    { nome: " " },
    { nome: "x".repeat(61) },
    { nome: 7 },
    { cidade: "x".repeat(61) },
    { cidade: null },
    { endereco: "x".repeat(121) },
    { cor: "red" },
    { cor: "#fff" },
    { cor: "#2fb57d;x" },
    { instagram: "javascript:alert(1)" },
    { instagram: "http://instagram.com/x" },
    { instagram: "https://" },
    { mapa: "javascript:alert(1)" },
    { mapa: `https://x.com/${"a".repeat(300)}` },
    { mapa: undefined },
  ])
    assert.equal((await gravarDados(dono, loja.barbeariaId, ficha(ruim))).ok, false, JSON.stringify(ruim));
  assert.equal((await gravarDados(dono, loja.barbeariaId, null)).ok, false);
  assert.deepEqual(await linha("barbearias", loja.barbeariaId), antes);
});

test("dados: grava, o logo passa a ter a cor nova e o endereço da página não muda", async () => {
  assert.deepEqual(await gravarDados(dono, loja.barbeariaId, ficha({ nome: "  Navalha de Ouro ", cor: "#2FB57D", slug: "outro" })), {
    ok: true,
  });
  const b = await linha("barbearias", loja.barbeariaId);
  assert.deepEqual([b.nome, b.cidade, b.endereco, b.cor], ["Navalha de Ouro", "Valadares", "Rua A, 10", "#2fb57d"]);
  assert.match(b.logo_svg, /fill="#2fb57d"/);
  assert.match(b.logo_svg, />NO<\/text>/);
  assert.equal(b.slug, loja.slug);
  assert.deepEqual(b.links, [{ rotulo: "Instagram", url: "https://instagram.com/navalha" }]);

  // campos opcionais em branco limpam
  const vazio = ficha({ cidade: "", endereco: "", instagram: "", mapa: " https://maps.example.com/x " });
  assert.deepEqual(await gravarDados(dono, loja.barbeariaId, vazio), { ok: true });
  const depois = await linha("barbearias", loja.barbeariaId);
  assert.deepEqual([depois.cidade, depois.endereco], ["", ""]);
  assert.deepEqual(depois.links, [{ rotulo: "Como chegar", url: "https://maps.example.com/x" }]);

  // barbearia de outro dono: a RLS não deixa gravar
  assert.equal((await gravarDados(dono, outra.barbeariaId, ficha())).ok, false);
  assert.equal((await linha("barbearias", outra.barbeariaId)).nome, "Barbearia de teste");
});

test("senha: confere a atual, pede 8+ e confirmação, e é recusada na demonstração", async () => {
  const email = `senha-${randomUUID().slice(0, 8)}@teste.local`;
  const r = await db.auth.admin.createUser({ email, password: senha, email_confirm: true });
  assert.equal(r.error, null);
  usuarios.push(r.data.user!.id);
  const sessao = publico();
  assert.equal((await sessao.auth.signInWithPassword({ email, password: senha })).error, null);
  const visitante = publico(); // um só: cada `publico()` consulta o `supabase status`
  const entra = async (password: string) => !(await visitante.auth.signInWithPassword({ email, password })).error;
  const nova = "senha-nova-456";
  const pedido = { atual: senha, nova, confirma: nova };

  assert.equal((await trocarSenha(sessao, { demo: true }, pedido)).ok, false);
  for (const ruim of [
    { atual: "errada-123" },
    { atual: "" },
    { atual: 7 },
    { nova: "1234567", confirma: "1234567" },
    { nova: "x".repeat(73), confirma: "x".repeat(73) },
    { confirma: "senha-nova-457" },
    { nova: senha, confirma: senha },
  ])
    assert.equal((await trocarSenha(sessao, { demo: false }, { ...pedido, ...ruim })).ok, false, JSON.stringify(ruim));
  assert.equal((await trocarSenha(sessao, { demo: false }, null)).ok, false);
  assert.equal(await entra(senha), true);

  assert.deepEqual(await trocarSenha(sessao, { demo: false }, pedido), { ok: true });
  assert.equal(await entra(nova), true);
  assert.equal(await entra(senha), false);
});
