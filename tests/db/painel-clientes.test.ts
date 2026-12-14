// Clientes das automações com a sessão do dono (vale a RLS): configurações, listas e o que ele faz com cada mensagem.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { agenteManual } from "../../lib/agente/manual.ts";
import { AUTOMACOES } from "../../lib/demo/barbearias.ts";
import { addDias, DIAS_CURTOS, diaSemana } from "../../lib/horarios.ts";
import { agoraDemo, doBanco, hojeDemo, paraBanco } from "../../lib/relogio.ts";
import { camposDoCliente, rodarAutomacoes } from "../../lib/servidor/automacoes.ts";
import { carregarBarbearia, type BarbeariaDados } from "../../lib/servidor/carregar.ts";
import { receberMensagem } from "../../lib/servidor/conversas.ts";
import {
  carregarAutomacoes,
  carregarExemplo,
  carregarLateral,
  carregarLista,
  editarMensagem,
  enviarJa,
  gravarAutomacao,
  gravarRetorno,
  programarEnvio,
  pularPasso,
  voltarMensagem,
} from "../../lib/servidor/painel-clientes.ts";
import type { TipoAutomacao } from "../../lib/tipos.ts";
import { admin, criarBarbeariaTeste, publico } from "./ajuda.ts";

type Loja = Awaited<ReturnType<typeof criarBarbeariaTeste>>;
const db = admin();
const senha = "senha-de-teste-123";
const hoje = hojeDemo(0);
const dia = (n: number) => addDias(hoje, n);
const def = (tipo: TipoAutomacao) => AUTOMACOES.find((a) => a.tipo === tipo)!;
const usuarios: string[] = [];
const lojas: Loja[] = [];

let loja: Loja;
let outra: Loja;
let dono: SupabaseClient;
let barbearia: BarbeariaDados;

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
async function ler(tabela: string, id: string) {
  const r = await db.from(tabela).select("*").eq("id", id).single();
  assert.equal(r.error, null, tabela);
  return r.data!;
}

function automacao(l: Loja, tipo: TipoAutomacao, o: object = {}) {
  const d = def(tipo);
  const passos = d.passos.map((p) => ("mimo" in p && p.mimo ? { ...p, mimo: "pezinho grátis" } : p));
  return gravar("automacoes", { barbearia_id: l.barbeariaId, tipo, modo: "semi", config: d.config, passos, ...o });
}

let numero = 0;
/** 4 visitas a cada 21 dias, a última há 40: sumido. Sem `visitas`, só o cadastro. */
async function cliente(l: Loja, nome: string, hora: string | null = null) {
  numero++;
  const id = await gravar("clientes", {
    barbearia_id: l.barbeariaId,
    nome,
    whatsapp: `3393333${String(numero).padStart(4, "0")}`,
    criado_em: "2020-01-01T10:00:00-03:00",
  });
  if (hora)
    for (const n of [103, 82, 61, 40]) {
      const inicio = paraBanco(`${dia(-n)}T${hora}`);
      await gravar("agendamentos", {
        barbearia_id: l.barbeariaId,
        barbeiro_id: l.barbeiroIds[0],
        cliente_id: id,
        inicio,
        fim: new Date(Date.parse(inicio) + 30 * 60_000).toISOString(),
        servico_ids: [l.servicoIds.corte],
        total: 50,
        origem: "cliente",
        criado_em: "2020-01-01T10:00:00-03:00",
      });
    }
  return id;
}

const sequenciaDe = async (clienteId: string) => {
  const r = await db.from("sequencias").select("*").eq("cliente_id", clienteId).single();
  assert.equal(r.error, null);
  return r.data!;
};
const enviadas = async (sequenciaId: string) => {
  const r = await db.from("mensagens").select("texto, passo, editada, mimo").eq("sequencia_id", sequenciaId).order("passo");
  assert.equal(r.error, null);
  return r.data!;
};
const auto = async (tipo: TipoAutomacao) => (await carregarAutomacoes(dono, loja.barbeariaId)).find((a) => a.tipo === tipo)!;
const lista = async (qual: "revisar" | "sequencia" | "pararam" = "revisar") => carregarLista(dono, barbearia, await auto("sumido"), qual, 1);

before(async () => {
  const email = `clientes-${randomUUID().slice(0, 8)}@teste.local`;
  const r = await db.auth.admin.createUser({ email, password: senha, email_confirm: true });
  assert.equal(r.error, null);
  usuarios.push(r.data.user!.id);
  loja = await criarBarbeariaTeste(db, { donoId: r.data.user!.id });
  lojas.push(loja);
  outra = await criarBarbeariaTeste(db);
  lojas.push(outra);
  dono = publico();
  assert.equal((await dono.auth.signInWithPassword({ email, password: senha })).error, null);
  barbearia = (await carregarBarbearia(dono, { id: loja.barbeariaId }))!;
  await automacao(loja, "sumido");
});

test("salvar automação: valida passos e configurações e não toca na de outra barbearia", async () => {
  const alheia = await automacao(outra, "aniversario");
  const antes = await ler("automacoes", alheia);
  const atual = await auto("sumido");
  const salvar = (mudanca: object, tipo: unknown = "sumido") =>
    gravarAutomacao(dono, loja.barbeariaId, tipo, { ligada: true, modo: "semi", passos: atual.passos, config: atual.config, ...mudanca });
  const passo = { nome: "Oi", aposDias: 0, modelo: "Oi, {nome}", mimo: null };

  for (const [nome, mudanca] of Object.entries({
    "sem passo": { passos: [] },
    "modo": { modo: "turbo" },
    "ligada": { ligada: "sim" },
    "campo desconhecido": { passos: [{ ...passo, modelo: "Oi, {apelido}" }] },
    "chave solta": { passos: [{ ...passo, modelo: "Oi, {nome" }] },
    "texto vazio": { passos: [{ ...passo, modelo: "  " }] },
    "texto longo": { passos: [{ ...passo, modelo: "a".repeat(1001) }] },
    "dias negativos": { passos: [{ ...passo, aposDias: -1 }] },
    "segundo passo no mesmo dia": { passos: [passo, passo] },
    "cita mimo sem mimo": { passos: [{ ...passo, modelo: "Leve {mimo}" }] },
    "padrão de dias": { config: { ...atual.config, padraoDias: 0 } },
    "horário": { config: { ...atual.config, horarioEnvio: "25:00" } },
    "booleano": { config: { ...atual.config, usarRitmo: "true" } },
  }))
    assert.equal((await salvar(mudanca)).ok, false, nome);
  assert.equal((await salvar({}, "outra_coisa")).ok, false);
  assert.equal((await salvar({}, "aniversario")).ok, false); // esta loja não tem
  assert.deepEqual(await ler("automacoes", alheia), antes);
  assert.deepEqual(await auto("sumido"), atual);

  assert.deepEqual(await salvar({ config: { ...atual.config, padraoDias: 45, sobra: 1 } }), { ok: true });
  const salva = await auto("sumido");
  assert.deepEqual(salva.config, { ...atual.config, padraoDias: 45 });
  assert.deepEqual(salva.passos, atual.passos);
});

test("prazo de retorno: de 1 a 30 dias", async () => {
  for (const n of [0, 31, 1.5, "7"]) assert.equal((await gravarRetorno(dono, loja.barbeariaId, n)).ok, false, String(n));
  assert.deepEqual(await gravarRetorno(dono, loja.barbeariaId, 10), { ok: true });
  assert.equal((await ler("barbearias", loja.barbeariaId)).retorno_dias, 10);
});

test("revisar: editar, voltar ao padrão, agendar, pular e enviar agora", async () => {
  const id = await cliente(loja, "Ana Souza", "10:00");
  assert.equal((await rodarAutomacoes(db, loja.barbeariaId)).paraRevisar, 1);
  const s = await sequenciaDe(id);

  const l = await lista();
  assert.deepEqual(l.contagens, { revisar: 1, sequencia: 0, responderam: 0, voltaram: 0, sem_resposta: 0, pararam: 0 });
  const [linha] = l.linhas;
  assert.deepEqual(
    [linha.nome, linha.barbeiro, linha.visitas, linha.diasSemCorte, linha.passo, linha.total, linha.proximo, linha.mensagem],
    ["Ana Souza", "Barbeiro A", 4, 40, 1, 3, `${hoje}T10:00`, { editada: false, falta: null }],
  );
  assert.equal(linha.ritmo, "a cada 21 dias · sumido há 8");

  const ficha = (await carregarLateral(dono, barbearia, await auto("sumido"), id, "revisar"))!;
  assert.deepEqual([ficha.gasto, ficha.barbeiro, ficha.ultimoCorte?.dia, ficha.ultimoCorte?.servicos], [200, "Barbeiro A", dia(-40), "Corte"]);
  assert.match(ficha.ritmo, /^Ritmo: a cada 21 dias/);
  assert.ok(ficha.envio!.texto.startsWith("E aí, Ana! Faz 40 dias"), ficha.envio!.texto);
  assert.deepEqual([ficha.envio!.passo, ficha.envio!.mimo, ficha.envio!.editada], [1, null, false]);

  // campo digitado é preenchido; o desconhecido fica e trava o envio
  assert.deepEqual(await editarMensagem(dono, barbearia, s.id, { passo: 1, texto: " Oi {nome}, tudo bem? ", mimo: "10% off" }), { ok: true });
  let r = (await sequenciaDe(id)).rascunho;
  assert.deepEqual(r, { passo: 1, texto: "Oi Ana, tudo bem?", mimo: "10% off", editada: true, programadoPara: null });
  assert.deepEqual((await lista()).linhas[0].mensagem, { editada: true, falta: null });

  // chave sobrando (campo desconhecido, com acento ou espaço) não é salva
  for (const sobra of ["Oi {xyz}", "Tenho {horário_1}", "Oi { nome }", "Oi {nome", "Oi nome}", "Plano {plano}"]) {
    const recusada = await editarMensagem(dono, barbearia, s.id, { passo: 1, texto: sobra, mimo: null });
    assert.equal(recusada.ok, false, sobra);
  }
  assert.equal((await sequenciaDe(id)).rascunho.texto, "Oi Ana, tudo bem?");

  // trocar o mimo troca o texto que o citava
  await editarMensagem(dono, barbearia, s.id, { passo: 1, texto: "Ganhe 10% off", mimo: "10% off" });
  await editarMensagem(dono, barbearia, s.id, { passo: 1, texto: "Ganhe 10% off", mimo: "pezinho grátis" });
  assert.equal((await sequenciaDe(id)).rascunho.texto, "Ganhe pezinho grátis");
  const invalidos = [{ texto: "", mimo: null }, { texto: "a".repeat(1001), mimo: null }, { texto: "Oi", mimo: "{x}" }];
  for (const pedido of [...invalidos.map((x) => ({ passo: 1, ...x })), null])
    assert.equal((await editarMensagem(dono, barbearia, s.id, pedido)).ok, false);

  for (const quando of [`${dia(-1)}T10:00`, `${dia(90)}T10:00`, "amanhã", null])
    assert.equal((await programarEnvio(dono, barbearia, s.id, quando, 1)).ok, false, String(quando));
  assert.deepEqual(await programarEnvio(dono, barbearia, s.id, `${dia(1)}T10:00`, 1), { ok: true });
  assert.equal((await lista()).contagens.revisar, 0);
  assert.equal((await lista("sequencia")).linhas[0].proximo, `${dia(1)}T10:00`);

  // voltar ao padrão mantém o agendamento
  assert.deepEqual(await voltarMensagem(dono, barbearia, s.id, 1), { ok: true });
  r = (await sequenciaDe(id)).rascunho;
  assert.deepEqual([r.editada, r.programadoPara, r.texto.startsWith("E aí, Ana!")], [false, `${dia(1)}T10:00`, true]);

  assert.deepEqual(await pularPasso(dono, barbearia, s.id, 1), { ok: true });
  let depois = await sequenciaDe(id);
  assert.deepEqual([depois.passo_feito, depois.rascunho, depois.ultimo_envio], [1, null, hoje]);
  assert.equal((await lista("sequencia")).linhas[0].proximo, `${dia(3)}T10:00`);
  assert.deepEqual(await enviadas(s.id), []);

  // ficha velha (passo 1) não mexe no passo 2: nem salva, nem volta, pula, agenda ou envia
  const velhas = [
    await editarMensagem(dono, barbearia, s.id, { passo: 1, texto: "Oi", mimo: null }),
    await voltarMensagem(dono, barbearia, s.id, 1),
    await pularPasso(dono, barbearia, s.id, 1),
    await programarEnvio(dono, barbearia, s.id, `${dia(1)}T10:00`, 1),
    await enviarJa(dono, barbearia, s.id, 1),
    await enviarJa(dono, barbearia, s.id, undefined),
  ];
  for (const v of velhas) assert.deepEqual(v, { ok: false, mensagem: "Essa sequência acabou de mudar. Confira a lista." });
  depois = await sequenciaDe(id);
  assert.deepEqual([depois.passo_feito, depois.rascunho], [1, null]);

  // enviar agora manda o passo seguinte, mesmo antes do prazo
  assert.deepEqual(await enviarJa(dono, barbearia, s.id, 2), { ok: true });
  depois = await sequenciaDe(id);
  assert.deepEqual([depois.passo_feito, depois.rascunho], [2, null]);
  assert.deepEqual((await enviadas(s.id)).map((m) => [m.passo, m.editada]), [[2, false]]);
});

test("não envia para quem pediu para parar, para sequência encerrada, de automação desligada ou de outra barbearia", async () => {
  const id = await cliente(loja, "Bia Lima", "11:00");
  await rodarAutomacoes(db, loja.barbeariaId);
  const s = await sequenciaDe(id);
  const acoes = () => [
    enviarJa(dono, barbearia, s.id, 1),
    programarEnvio(dono, barbearia, s.id, `${dia(1)}T10:00`, 1),
  ];
  const recusadas = async (motivo: string) => {
    for (const r of await Promise.all(acoes())) assert.equal(r.ok, false, motivo);
    assert.deepEqual(await enviadas(s.id), [], motivo);
  };

  await mudar("clientes", id, { nao_chamar: ["sumido"] });
  await recusadas("pediu para parar");
  await mudar("clientes", id, { nao_chamar: [] });

  await mudar("sequencias", s.id, { estado: "respondeu" });
  await recusadas("respondeu");
  assert.equal((await pularPasso(dono, barbearia, s.id, 1)).ok, false);
  await mudar("sequencias", s.id, { estado: "na_sequencia" });

  const a = await auto("sumido");
  await mudar("automacoes", a.id, { ligada: false });
  await recusadas("desligada");
  await mudar("automacoes", a.id, { ligada: true });

  const alheia = await gravar("sequencias", {
    barbearia_id: outra.barbeariaId,
    automacao_id: await automacao(outra, "sumido"),
    cliente_id: await cliente(outra, "De Fora"),
    iniciada_em: hoje,
  });
  for (const x of [alheia, "nao-e-uuid", 5]) {
    assert.equal((await enviarJa(dono, barbearia, x, 1)).ok, false, String(x));
    assert.equal((await pularPasso(dono, barbearia, x, 1)).ok, false, String(x));
    assert.equal((await editarMensagem(dono, barbearia, x, { passo: 1, texto: "Oi", mimo: null })).ok, false, String(x));
    assert.equal((await voltarMensagem(dono, barbearia, x, 1)).ok, false, String(x));
  }
  assert.deepEqual([(await ler("sequencias", alheia)).passo_feito, (await ler("sequencias", alheia)).rascunho], [0, null]);
  const clienteAlheio = (await ler("sequencias", alheia)).cliente_id;
  assert.equal(await carregarLateral(dono, barbearia, a, clienteAlheio, "revisar"), null);
});

test("manual: mostra quem está devido, não envia e ignora o que estava agendado", async () => {
  const id = await cliente(loja, "Caio Nunes", "12:00");
  await rodarAutomacoes(db, loja.barbeariaId);
  const s = await sequenciaDe(id);
  await mudar("sequencias", s.id, { rascunho: { ...s.rascunho, programadoPara: `${hoje}T00:00` } });
  const a = await auto("sumido");
  await mudar("automacoes", a.id, { modo: "manual" });

  assert.ok((await lista()).linhas.some((x) => x.clienteId === id));
  assert.equal((await enviarJa(dono, barbearia, s.id, 1)).ok, false);
  await rodarAutomacoes(db, loja.barbeariaId);
  assert.deepEqual(await enviadas(s.id), []);
  await mudar("automacoes", a.id, { modo: "semi" });
});

test("exemplo das configurações tem os campos de um cliente de verdade", async () => {
  const e = (await carregarExemplo(dono, barbearia, "sumido", agoraDemo(0)))!;
  assert.ok(e.nome && e.campos.nome && e.campos.barbeiro && e.campos.link, JSON.stringify(e));
});

test("responderam: a lista e a ficha mostram a última resposta, com a conversa", async () => {
  const id = await cliente(loja, "Duda Reis", "13:00");
  await rodarAutomacoes(db, loja.barbeariaId);
  const s = await sequenciaDe(id);
  assert.deepEqual(await enviarJa(dono, barbearia, s.id, 1), { ok: true });
  const whatsapp = (await ler("clientes", id)).whatsapp;
  for (const texto of ["primeira", "semana que vem eu passo aí"])
    await receberMensagem(dono, { barbeariaId: loja.barbeariaId, whatsapp, texto }, agenteManual);

  const a = await auto("sumido");
  const l = await carregarLista(dono, barbearia, a, "responderam", 1);
  const linha = l.linhas.find((x) => x.clienteId === id)!;
  assert.deepEqual([linha.resposta?.texto, linha.passo, linha.total, linha.proximo], ["semana que vem eu passo aí", 1, 3, null]);
  assert.equal((await carregarLista(dono, barbearia, a, "responderam", 2)).linhas.length, 0);
  const ficha = (await carregarLateral(dono, barbearia, a, id, "responderam"))!;
  assert.deepEqual([ficha.resposta, ficha.conversaId, ficha.envio], ["semana que vem eu passo aí", linha.resposta!.conversaId, null]);
});

test("lembrete: o próximo envio sai do horário marcado, e o agendamento não passa dele", async () => {
  await automacao(loja, "lembrete");
  const id = await cliente(loja, "Edu Braga");
  const inicio = new Date(Math.ceil(Date.now() / 60_000) * 60_000 + 72 * 3600_000);
  const agendamentoId = await gravar("agendamentos", {
    barbearia_id: loja.barbeariaId,
    barbeiro_id: loja.barbeiroIds[1],
    cliente_id: id,
    inicio: inicio.toISOString(),
    fim: new Date(inicio.getTime() + 30 * 60_000).toISOString(),
    servico_ids: [loja.servicoIds.corte],
    total: 50,
    origem: "cliente",
    criado_em: "2020-01-01T10:00:00-03:00",
  });
  const automacaoId = (await auto("lembrete")).id;
  const sequenciaId = await gravar("sequencias", {
    barbearia_id: loja.barbeariaId,
    automacao_id: automacaoId,
    cliente_id: id,
    referencia_id: agendamentoId,
    iniciada_em: hoje,
  });

  const a = await auto("lembrete");
  const [linha] = (await carregarLista(dono, barbearia, a, "sequencia", 1)).linhas;
  assert.deepEqual([linha.passo, linha.total, linha.ritmo], [1, 2, null]);
  assert.equal(linha.proximo, doBanco(new Date(inicio.getTime() - 24 * 3600_000).toISOString()));
  const ficha = (await carregarLateral(dono, barbearia, a, id, "sequencia"))!;
  assert.ok(ficha.envio!.texto.includes(doBanco(inicio.toISOString()).slice(11)), ficha.envio!.texto);
  assert.ok((await carregarExemplo(dono, barbearia, "lembrete", agoraDemo(0)))!.campos.hora);

  const depois = doBanco(new Date(inicio.getTime() + 3600_000).toISOString());
  assert.equal((await programarEnvio(dono, barbearia, sequenciaId, depois, 1)).ok, false);
  assert.deepEqual(await enviarJa(dono, barbearia, sequenciaId, 1), { ok: true });
  assert.deepEqual((await enviadas(sequenciaId)).map((m) => m.passo), [1]);
});

test("mensagem editada não congela os horários: eles são preenchidos na hora do envio", async () => {
  const id = await cliente(loja, "Fabi Melo", "14:00");
  await rodarAutomacoes(db, loja.barbeariaId);
  const s = await sequenciaDe(id);
  const campos = async () => camposDoCliente(db, barbearia, id, agoraDemo(0));
  const antes = await campos();
  const texto = `Tenho ${antes.horario_1} ou ${antes.horario_2}. Serve?`;

  assert.deepEqual(await editarMensagem(dono, barbearia, s.id, { passo: 1, texto, mimo: null }), { ok: true });
  assert.equal((await sequenciaDe(id)).rascunho.texto, "Tenho {horario_1} ou {horario_2}. Serve?");
  const ficha = async () => (await carregarLateral(dono, barbearia, await auto("sumido"), id, "revisar"))!;
  assert.equal((await ficha()).envio!.texto, texto);
  assert.deepEqual((await ficha()).envio!.horarios, [antes.horario_1, antes.horario_2]);
  assert.deepEqual((await lista()).linhas.find((x) => x.clienteId === id)!.mensagem, { editada: true, falta: null });

  // a agenda lota: sem horário o envio trava, o texto guardado continua com os campos e o dono é avisado
  const lotado = await gravar("bloqueios", {
    barbearia_id: loja.barbeariaId,
    inicio: paraBanco(`${hoje}T00:00`),
    fim: paraBanco(`${dia(20)}T00:00`),
  });
  const recusada = await enviarJa(dono, barbearia, s.id, 1);
  assert.equal(recusada.ok, false);
  assert.match(recusada.mensagem!, /\{horario_1\}/);
  await mudar("sequencias", s.id, { rascunho: { ...(await sequenciaDe(id)).rascunho, programadoPara: `${hoje}T00:00` } });
  await rodarAutomacoes(db, loja.barbeariaId);
  const travado = (await sequenciaDe(id)).rascunho;
  assert.deepEqual([travado.texto, travado.programadoPara], ["Tenho {horario_1} ou {horario_2}. Serve?", null]);
  assert.equal((await lista()).linhas.find((x) => x.clienteId === id)!.mensagem!.falta, "{horario_1}");
  assert.deepEqual(await enviadas(s.id), []);
  assert.equal((await db.from("bloqueios").delete().eq("id", lotado)).error, null);

  // o dono viu `antes`; o primeiro horário é ocupado enquanto ele edita
  // depois do último horário do dia ele é de amanhã: o bloqueio parte do dia dele, não de hoje
  const [semana, hora] = antes.horario_1.split(" ");
  const quando = [0, 1, 2, 3, 4, 5, 6].map(dia).find((d) => DIAS_CURTOS[diaSemana(d)] === semana)!;
  await gravar("bloqueios", {
    barbearia_id: loja.barbeariaId,
    inicio: paraBanco(`${quando}T${hora}`),
    fim: paraBanco(`${addDias(quando, 1)}T${hora}`),
  });
  const agora = await campos();
  assert.notEqual(agora.horario_1, antes.horario_1);
  const pedido = { passo: 1, texto: `${texto} Me avisa.`, mimo: null, horarios: [antes.horario_1, antes.horario_2] };
  assert.deepEqual(await editarMensagem(dono, barbearia, s.id, pedido), { ok: true });
  assert.equal((await sequenciaDe(id)).rascunho.texto, "Tenho {horario_1} ou {horario_2}. Serve? Me avisa.");

  assert.deepEqual(await enviarJa(dono, barbearia, s.id, 1), { ok: true });
  assert.equal((await enviadas(s.id))[0].texto, `Tenho ${agora.horario_1} ou ${agora.horario_2}. Serve? Me avisa.`);
});

test("mudar os passos apaga os rascunhos e não repete nem pula lembrete", async () => {
  const id = await cliente(loja, "Gui Prado");
  const marcar = (horas: number) => ({
    inicio: new Date(Date.now() + horas * 3600_000).toISOString(),
    fim: new Date(Date.now() + (horas + 0.5) * 3600_000).toISOString(),
  });
  const agendamentoId = await gravar("agendamentos", {
    barbearia_id: loja.barbeariaId,
    barbeiro_id: loja.barbeiroIds[0],
    cliente_id: id,
    ...marcar(20),
    servico_ids: [loja.servicoIds.corte],
    total: 50,
    origem: "cliente",
    criado_em: "2020-01-01T10:00:00-03:00",
  });
  await mudar("automacoes", (await auto("lembrete")).id, { modo: "automatico" });
  await rodarAutomacoes(db, loja.barbeariaId);

  const sequencias = async () => {
    const r = await db.from("sequencias").select("*").eq("cliente_id", id);
    assert.equal(r.error, null);
    return r.data!;
  };
  const aberta = async () => (await sequencias()).find((x) => x.estado === "na_sequencia")!;
  const mensagensDele = async () => (await Promise.all((await sequencias()).map((x) => enviadas(x.id)))).flat().length;
  assert.deepEqual([(await aberta()).passo_feito, await mensagensDele()], [1, 1]);

  const [umDia, duasHoras] = (await auto("lembrete")).passos;
  const doisDias = { nome: "Dois dias antes", antesHoras: 48, modelo: "Faltam dois dias, {nome}." };
  const salvar = async (passos: object[]) => {
    await mudar("sequencias", (await aberta()).id, { rascunho: { passo: 2, texto: "velho", mimo: null, editada: true, programadoPara: null } });
    const a = await auto("lembrete");
    assert.deepEqual(await gravarAutomacao(dono, loja.barbeariaId, "lembrete", { ...a, passos }), { ok: true });
    await rodarAutomacoes(db, loja.barbeariaId);
    const s = await aberta();
    assert.equal(s.rascunho, null);
    return s.passo_feito;
  };

  // só o texto mudou: o rascunho fica
  const a = await auto("lembrete");
  await mudar("sequencias", (await aberta()).id, { rascunho: { passo: 2, texto: "fica", mimo: null, editada: true, programadoPara: null } });
  await gravarAutomacao(dono, loja.barbeariaId, "lembrete", { ...a, passos: [{ ...umDia, modelo: "Oi, {nome}" }, duasHoras] });
  assert.equal((await aberta()).rascunho.texto, "fica");

  assert.equal(await salvar([doisDias, umDia, duasHoras]), 2); // o de 24 h já saiu e não repete
  assert.equal(await salvar([umDia, duasHoras]), 1);
  assert.equal(await salvar([duasHoras]), 0);
  assert.equal(await mensagensDele(), 1);

  // o de 2 h ainda sai, sem esbarrar no envio antigo do mesmo número
  await mudar("agendamentos", agendamentoId, marcar(1));
  await rodarAutomacoes(db, loja.barbeariaId);
  assert.equal(await mensagensDele(), 2);
  assert.equal((await aberta()).passo_feito, 1);
});

test("tirar um passo apaga os rascunhos das outras automações também", async () => {
  const id = await cliente(loja, "Hugo Dias", "15:00");
  await rodarAutomacoes(db, loja.barbeariaId);
  assert.ok((await sequenciaDe(id)).rascunho);
  const a = await auto("sumido");
  assert.deepEqual(await gravarAutomacao(dono, loja.barbeariaId, "sumido", { ...a, passos: a.passos.slice(0, 2) }), { ok: true });
  assert.equal((await sequenciaDe(id)).rascunho, null);
});
