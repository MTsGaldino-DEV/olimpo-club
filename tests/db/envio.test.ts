// Barbearia real: nada é enviado sozinho; a mensagem só conta como enviada quando o dono abre o WhatsApp.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AUTOMACOES } from "../../lib/demo/barbearias.ts";
import { addDias } from "../../lib/horarios.ts";
import { hojeDemo } from "../../lib/relogio.ts";
import { rodarAutomacoes } from "../../lib/servidor/automacoes.ts";
import { carregarBarbearia, type BarbeariaDados } from "../../lib/servidor/carregar.ts";
import { simularProximoDia } from "../../lib/servidor/demo.ts";
import {
  carregarAutomacoes,
  carregarFila,
  carregarLateral,
  carregarLista,
  contarFila,
  enviarJa,
  gravarAutomacao,
  naoChamarMais,
  programarEnvio,
  pularPasso,
} from "../../lib/servidor/painel-clientes.ts";
import type { TipoAutomacao } from "../../lib/tipos.ts";
import { admin, criarBarbeariaTeste, publico } from "./ajuda.ts";

type Loja = Awaited<ReturnType<typeof criarBarbeariaTeste>>;
const db = admin();
const senha = "senha-de-teste-123";
const hoje = hojeDemo(0);
const NADA = { enviadas: 0, paraRevisar: 0, encerradas: 0 };
const daquiA = (horas: number) => new Date(Date.now() + horas * 3600_000).toISOString();
const usuarios: string[] = [];
const lojas: Loja[] = [];

after(async () => {
  for (const l of lojas) await l.limpar();
  for (const u of usuarios) await db.auth.admin.deleteUser(u);
});

async function gravar(tabela: string, linha: object): Promise<string> {
  const r = await db.from(tabela).insert(linha).select("id").single();
  assert.equal(r.error, null, tabela);
  return r.data!.id as string;
}
async function mudar(tabela: string, id: string, campos: object) {
  assert.equal((await db.from(tabela).update(campos).eq("id", id)).error, null, tabela);
}

/** Barbearia com o dono logado: as funções do painel rodam com a sessão dele (vale a RLS). */
async function comDono(demo: boolean) {
  const email = `envio-${randomUUID().slice(0, 8)}@teste.local`;
  const r = await db.auth.admin.createUser({ email, password: senha, email_confirm: true });
  assert.equal(r.error, null);
  usuarios.push(r.data.user!.id);
  const loja = await criarBarbeariaTeste(db, { donoId: r.data.user!.id, demo });
  lojas.push(loja);
  const dono: SupabaseClient = publico();
  assert.equal((await dono.auth.signInWithPassword({ email, password: senha })).error, null);
  const barbearia: BarbeariaDados = (await carregarBarbearia(dono, { id: loja.barbeariaId }))!;
  return { loja, dono, barbearia };
}

function automacao(l: Loja, tipo: TipoAutomacao, o: object = {}) {
  const d = AUTOMACOES.find((a) => a.tipo === tipo)!;
  const passos = d.passos.map((p) => ("mimo" in p && p.mimo ? { ...p, mimo: "pezinho grátis" } : p));
  return gravar("automacoes", { barbearia_id: l.barbeariaId, tipo, modo: "semi", config: d.config, passos, ...o });
}

let numero = 0;
function cliente(l: Loja, nome: string, o: object = {}) {
  numero++;
  return gravar("clientes", {
    barbearia_id: l.barbeariaId,
    nome,
    whatsapp: `3394444${String(numero).padStart(4, "0")}`,
    criado_em: "2020-01-01T10:00:00-03:00",
    ...o,
  });
}

/** Atendimento daqui a `horas` (negativo: já passou). Barbeiros alternados para não sobrepor. */
function horario(l: Loja, clienteId: string, horas: number, barbeiro = 0) {
  return gravar("agendamentos", {
    barbearia_id: l.barbeariaId,
    barbeiro_id: l.barbeiroIds[barbeiro],
    cliente_id: clienteId,
    inicio: daquiA(horas),
    fim: daquiA(horas + 0.25),
    servico_ids: [l.servicoIds.corte],
    total: 50,
    origem: "cliente",
    criado_em: "2020-01-01T10:00:00-03:00",
  });
}

const mensagens = async (l: Loja) => {
  const r = await db.from("mensagens").select("texto, passo, sequencia_id").eq("barbearia_id", l.barbeariaId);
  assert.equal(r.error, null);
  return r.data!;
};
const sequenciaDe = async (clienteId: string) => {
  const r = await db.from("sequencias").select("*").eq("cliente_id", clienteId).single();
  assert.equal(r.error, null);
  return r.data!;
};
const clienteDe = async (id: string) => (await db.from("clientes").select("whatsapp, nao_chamar").eq("id", id).single()).data!;

let real: Awaited<ReturnType<typeof comDono>>;
let ana: string;

before(async () => {
  real = await comDono(false);
  // "automatico" guardado numa barbearia real vale como semi
  await automacao(real.loja, "lembrete", { modo: "automatico" });
  ana = await cliente(real.loja, "Ana Lima");
  await horario(real.loja, ana, 20);
});

test("barbearia real: o motor cria a sequência e não grava mensagem nenhuma", async () => {
  const { loja, dono } = real;
  assert.deepEqual(await rodarAutomacoes(dono, loja.barbeariaId), { ...NADA, paraRevisar: 1 });
  const s = await sequenciaDe(ana);
  assert.equal(s.passo_feito, 0);
  assert.equal(s.rascunho.passo, 1);
  // nem envio programado que ficou para trás sai sozinho, nem com "simular próximo dia"
  await mudar("sequencias", s.id, { rascunho: { ...s.rascunho, programadoPara: `${hoje}T00:00` } });
  assert.deepEqual(await rodarAutomacoes(dono, loja.barbeariaId), NADA);
  assert.deepEqual(await rodarAutomacoes(dono, loja.barbeariaId, { porData: true }), NADA);
  assert.deepEqual(await mensagens(loja), []);
});

test("barbearia real: programar envio e modo automático são recusados", async () => {
  const { loja, dono, barbearia } = real;
  const s = await sequenciaDe(ana);
  assert.equal((await programarEnvio(dono, barbearia, s.id, `${addDias(hoje, 1)}T10:00`, 1)).ok, false);
  const [a] = await carregarAutomacoes(dono, loja.barbeariaId);
  assert.equal(a.modo, "semi");
  const pedido = { ligada: true, passos: a.passos, config: a.config };
  const recusada = await gravarAutomacao(dono, loja.barbeariaId, "lembrete", { ...pedido, modo: "automatico" });
  assert.deepEqual(recusada, { ok: false, mensagem: "Disponível quando o WhatsApp oficial for ligado." });
  assert.deepEqual(await gravarAutomacao(dono, loja.barbeariaId, "lembrete", { ...pedido, modo: "semi" }), { ok: true });
});

test("enviar grava uma mensagem e devolve o link; a segunda vez não grava nem abre de novo", async () => {
  const { loja, dono, barbearia } = real;
  const outra = await cliente(loja, "Bia Souza");
  await horario(loja, outra, 21, 1);
  await rodarAutomacoes(dono, loja.barbeariaId);
  const s = await sequenciaDe(ana);
  // a outra também tem envio programado para trás: enviar uma não leva a outra junto
  const sOutra = await sequenciaDe(outra);
  await mudar("sequencias", sOutra.id, { rascunho: { ...sOutra.rascunho, programadoPara: `${hoje}T00:00` } });

  // duas abas ao mesmo tempo
  const respostas = await Promise.all([enviarJa(dono, barbearia, s.id, 1), enviarJa(dono, barbearia, s.id, 1)]);
  const [certa, ...resto] = respostas.filter((r) => r.ok);
  assert.equal(resto.length, 0, JSON.stringify(respostas));
  const gravadas = await mensagens(loja);
  assert.deepEqual(gravadas.map((m) => [m.sequencia_id, m.passo]), [[s.id, 1]]);
  const { whatsapp } = await clienteDe(ana);
  assert.equal(certa.link, `https://wa.me/55${whatsapp}?text=${encodeURIComponent(gravadas[0].texto)}`);

  const denovo = await enviarJa(dono, barbearia, s.id, 1);
  assert.equal(denovo.ok, false);
  assert.equal(denovo.link, undefined);
  assert.equal((await mensagens(loja)).length, 1);
});

test("passo pulado não é enviado depois", async () => {
  const { loja, dono, barbearia } = real;
  const id = await cliente(loja, "Caio Reis");
  await horario(loja, id, 22);
  await rodarAutomacoes(dono, loja.barbeariaId);
  const s = await sequenciaDe(id);
  assert.deepEqual(await pularPasso(dono, barbearia, s.id, 1), { ok: true });
  assert.equal((await enviarJa(dono, barbearia, s.id, 1)).ok, false);
  assert.ok((await mensagens(loja)).every((m) => m.sequencia_id !== s.id));
});

test("fila: lembretes primeiro e por horário; sem número ou com campo sem preencher não sai; não chamar", async () => {
  const { loja, dono, barbearia } = await comDono(false);
  await automacao(loja, "lembrete");
  await automacao(loja, "plano_vencido", { config: { horarioEnvio: "10:00" } });
  await automacao(loja, "aniversario", { modo: "manual" });

  const tarde = await cliente(loja, "Alice Tarde");
  await horario(loja, tarde, 23);
  const cedo = await cliente(loja, "Zeca Cedo", { whatsapp: "3399998888" }); // celular faltando um dígito
  await horario(loja, cedo, 2, 1);
  const cancelado = await cliente(loja, "Cida Cancelou");
  const marcado = await horario(loja, cancelado, 3);
  const passou = await cliente(loja, "Davi Passou");
  const antigo = await horario(loja, passou, 4, 1);
  const parou = await cliente(loja, "Edu Parou");
  await horario(loja, parou, 5);
  await cliente(loja, "Fabi Niver", { nascimento: `1990${hoje.slice(4)}` });
  const assinante = await cliente(loja, "Gil Plano");
  const plano = await gravar("planos", {
    barbearia_id: loja.barbeariaId,
    nome: "Plano",
    preco: 90,
    tipo: "livre",
    servico_ids: [loja.servicoIds.corte],
  });
  await gravar("assinaturas", {
    barbearia_id: loja.barbeariaId,
    cliente_id: assinante,
    plano_id: plano,
    inicio: addDias(hoje, -30),
    vence_em: hoje,
  });
  await rodarAutomacoes(dono, loja.barbeariaId);
  // depois de criadas as sequências: cancela, passa e pede para parar
  await mudar("agendamentos", marcado, { status: "cancelado" });
  await mudar("agendamentos", antigo, { inicio: daquiA(-2), fim: daquiA(-1.75) });
  await mudar("clientes", parou, { nao_chamar: ["lembrete"] });

  const fila = await carregarFila(dono, barbearia);
  assert.deepEqual(fila.map((i) => i.cliente), ["Zeca Cedo", "Alice Tarde", "Gil Plano"]);
  assert.equal(await contarFila(dono, barbearia), 3);
  const [zeca, alice, gil] = fila;
  assert.deepEqual([zeca.semNumero, alice.semNumero, alice.falta, gil.falta], [true, false, null, "{como_pagar}"]);
  assert.deepEqual([alice.tipo, alice.passo, alice.total], ["lembrete", 1, 2]);
  assert.ok(alice.texto.includes("Alice"), alice.texto);

  const semNumero = await enviarJa(dono, barbearia, zeca.id, zeca.passo);
  assert.match(semNumero.mensagem!, /WhatsApp/);
  const semCampo = await enviarJa(dono, barbearia, gil.id, gil.passo);
  assert.match(semCampo.mensagem!, /\{como_pagar\}/);
  assert.deepEqual([semNumero.link, semCampo.link, await mensagens(loja)], [undefined, undefined, []]);

  // outra barbearia não mexe na sequência desta
  assert.equal((await naoChamarMais(real.dono, real.barbearia, alice.id)).ok, false);
  assert.equal((await naoChamarMais(dono, barbearia, "x")).ok, false);
  assert.deepEqual(await naoChamarMais(dono, barbearia, alice.id), { ok: true });
  assert.deepEqual((await clienteDe(tarde)).nao_chamar, ["lembrete"]);
  assert.equal((await sequenciaDe(tarde)).estado, "parou");
  assert.equal((await enviarJa(dono, barbearia, alice.id, 1)).ok, false);
  assert.equal(await contarFila(dono, barbearia), 2);
});

test("lista e ficha da barbearia real ignoram envio programado que ficou para trás", async () => {
  const { loja, dono, barbearia } = await comDono(false);
  await automacao(loja, "lembrete");
  const id = await cliente(loja, "Hugo Sá");
  await horario(loja, id, 20);
  await rodarAutomacoes(dono, loja.barbeariaId);
  const s = await sequenciaDe(id);
  await mudar("sequencias", s.id, { rascunho: { ...s.rascunho, programadoPara: `${addDias(hoje, 1)}T10:00` } });
  const [a] = await carregarAutomacoes(dono, loja.barbeariaId);
  const lista = await carregarLista(dono, barbearia, a, "revisar", 1);
  assert.deepEqual(lista.linhas.map((l) => l.clienteId), [id]);
  assert.equal((await carregarLateral(dono, barbearia, a, id, "revisar"))!.envio!.programado, false);
});

test("barbearia de demonstração continua enviando sozinha", async () => {
  const { loja, dono, barbearia } = await comDono(true);
  await automacao(loja, "lembrete", { modo: "automatico" });
  const id = await cliente(loja, "Iara Demo");
  await horario(loja, id, 20);
  assert.deepEqual(await rodarAutomacoes(dono, loja.barbeariaId), { ...NADA, enviadas: 1 });
  assert.equal((await mensagens(loja)).length, 1);
  assert.equal((await carregarAutomacoes(dono, loja.barbeariaId))[0].modo, "automatico");
  // o segundo passo, enviado na mão, não devolve link
  assert.deepEqual(await enviarJa(dono, barbearia, (await sequenciaDe(id)).id, 2), { ok: true });
  await simularProximoDia(dono, loja.barbeariaId);
});
