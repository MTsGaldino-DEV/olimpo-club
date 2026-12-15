import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { test } from "node:test";
import { addDias } from "../../lib/horarios.ts";
import { addMeses, doBanco, hojeDemo, paraBanco } from "../../lib/relogio.ts";
import { agendar, cancelar, remarcar, type PedidoAgendamento, type Resultado } from "../../lib/servidor/agendar.ts";
import { carregarOcupacao } from "../../lib/servidor/carregar.ts";
import { admin, criarBarbeariaTeste, criarClientes, diaTeste, local } from "./ajuda.ts";

const db = admin();
const hoje = hojeDemo(0);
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

function pedir(t: T, o: Partial<PedidoAgendamento> & { hora?: string } = {}) {
  const { hora = "10:00", ...resto } = o;
  return agendar(db, {
    barbeariaId: t.barbeariaId,
    barbeiroId: t.barbeiroIds[0],
    inicio: `${dia}T${hora}`,
    servicoIds: [t.servicoIds.corte],
    cliente: { whatsapp: "33998124471", nome: "Cliente teste" },
    origem: "cliente",
    ...resto,
  });
}

function feito(r: Resultado) {
  assert.ok(r.ok, r.ok ? "" : `${r.erro}: ${r.mensagem}`);
  return r.agendamento;
}

const erro = (r: Resultado) => (r.ok ? "ok" : r.erro);

async function inserir(tabela: string, linha: Record<string, unknown>): Promise<string> {
  const r = await db.from(tabela).insert(linha).select("id").single();
  if (r.error) throw new Error(`${tabela}: ${r.error.message}`);
  return r.data.id;
}

async function quantos(tabela: string, barbeariaId: string): Promise<number> {
  const r = await db.from(tabela).select("id", { count: "exact", head: true }).eq("barbearia_id", barbeariaId);
  assert.equal(r.error, null);
  return r.count!;
}

const bloquear = (t: T, barbeiroId: string | null, inicio: string, fim: string) =>
  inserir("bloqueios", { barbearia_id: t.barbeariaId, barbeiro_id: barbeiroId, inicio: paraBanco(inicio), fim: paraBanco(fim) });

test("o mesmo WhatsApp em formatos diferentes é um cliente só", () =>
  comLoja(async (t) => {
    feito(await pedir(t, { cliente: { whatsapp: "+55 (33) 99812-4471", nome: "Lucas" } }));
    const a = feito(await pedir(t, { hora: "11:00", cliente: { whatsapp: "33998124471" } }));
    assert.equal(a.inicio, `${dia}T11:00`);
    assert.equal(a.total, 50);
    assert.equal(a.min, 30);
    assert.equal(await quantos("clientes", t.barbeariaId), 1);
    assert.equal(await quantos("agendamentos", t.barbeariaId), 2);
  }));

test("serviço, barbeiro ou cliente de outra barbearia é inválido", () =>
  comLoja((t) =>
    comLoja(async (outra) => {
      const [alheio] = await criarClientes(db, outra.barbeariaId, ["33911110009"]);
      assert.equal(erro(await pedir(t, { servicoIds: [outra.servicoIds.corte] })), "invalido");
      assert.equal(erro(await pedir(t, { barbeiroId: outra.barbeiroIds[0] })), "invalido");
      assert.equal(erro(await pedir(t, { cliente: { id: alheio } })), "invalido");
      assert.equal(erro(await pedir(t, { cliente: { id: "não-é-uuid" } })), "invalido");
      assert.equal(await quantos("agendamentos", t.barbeariaId), 0);
    }),
  ));

test("combo junto com um item dele é inválido", () =>
  comLoja(async (t) => {
    assert.equal(erro(await pedir(t, { servicoIds: [t.servicoIds.combo, t.servicoIds.corte] })), "invalido");
  }));

test("fora da grade só no encaixe", () =>
  comLoja(async (t) => {
    assert.equal(erro(await pedir(t, { hora: "08:15" })), "invalido");
    assert.equal(erro(await pedir(t, { hora: "08:15", foraDaGrade: true })), "invalido");
    feito(await pedir(t, { hora: "08:15", origem: "encaixe", foraDaGrade: true }));
  }));

test("dia passado ou além de 60 dias é inválido", () =>
  comLoja(async (t) => {
    assert.equal(erro(await pedir(t, { inicio: `${addDias(hoje, -1)}T10:00` })), "invalido");
    assert.equal(erro(await pedir(t, { inicio: `${addDias(hoje, 61)}T10:00` })), "invalido");
    assert.equal(erro(await pedir(t, { inicio: "2026-02-31T10:00" })), "invalido");
    feito(await pedir(t, { inicio: `${addDias(hoje, 60)}T10:00` }));
  }));

test("cliente novo precisa de WhatsApp, nome e nascimento válidos", () =>
  comLoja(async (t) => {
    const com = (c: { whatsapp: string; nome?: string; nascimento?: string }) => pedir(t, { cliente: c });
    assert.equal(erro(await com({ whatsapp: "123", nome: "Lucas" })), "invalido");
    assert.equal(erro(await com({ whatsapp: "33998124471" })), "invalido");
    assert.equal(erro(await com({ whatsapp: "33998124471", nome: " L " })), "invalido");
    assert.equal(erro(await com({ whatsapp: "33998124471", nome: "Lucas", nascimento: addDias(hoje, 1) })), "invalido");
    assert.equal(erro(await com({ whatsapp: "33998124471", nome: "Lucas", nascimento: "1990-13-01" })), "invalido");
    assert.equal(await quantos("clientes", t.barbeariaId), 0);
  }));

test("horário bloqueado aparece como ocupado", () =>
  comLoja(async (t) => {
    await bloquear(t, t.barbeiroIds[0], `${dia}T10:00`, `${dia}T11:00`);
    assert.equal(erro(await pedir(t, { hora: "10:30" })), "ocupado");
  }));

test("bloqueio de todos, atravessando dias, vale no dia do meio", () =>
  comLoja(async (t) => {
    await bloquear(t, null, `${addDias(dia, -1)}T18:00`, `${addDias(dia, 1)}T09:00`);
    assert.equal(erro(await pedir(t, { barbeiroId: "qualquer" })), "ocupado");
    const ocupado = await carregarOcupacao(db, t.barbeariaId, dia, dia);
    assert.deepEqual(
      ocupado.map((o) => [o.inicio, o.min]),
      [[`${dia}T00:00`, 1440], [`${dia}T00:00`, 1440]],
    );
  }));

test('"qualquer" vai para quem está livre', () =>
  comLoja(async (t) => {
    feito(await pedir(t));
    const a = feito(await pedir(t, { barbeiroId: "qualquer", cliente: { whatsapp: "33911110002", nome: "Outro" } }));
    assert.equal(a.barbeiroId, t.barbeiroIds[1]);
  }));

test("assinante paga só o que o plano não cobre", () =>
  comLoja(async (t) => {
    const barbeariaId = t.barbeariaId;
    assert.equal((await db.from("servicos").update({ preco: 45 }).eq("id", t.servicoIds.barba)).error, null);
    const [clienteId] = await criarClientes(db, barbeariaId, ["33998124471"]);
    const planoId = await inserir("planos", {
      barbearia_id: barbeariaId, nome: "Mensal", preco: 90, tipo: "cortes", cortes_mes: 4, servico_ids: [t.servicoIds.corte],
    });
    await inserir("assinaturas", {
      barbearia_id: barbeariaId, cliente_id: clienteId, plano_id: planoId,
      inicio: addDias(hoje, -40), vence_em: addDias(hoje, 20),
    });
    const uso = (quando: string, status: string) =>
      inserir("agendamentos", {
        barbearia_id: barbeariaId, barbeiro_id: t.barbeiroIds[0], cliente_id: clienteId,
        inicio: paraBanco(`${quando}T10:00`), fim: paraBanco(`${quando}T10:30`),
        servico_ids: [t.servicoIds.corte], total: 0, usou_plano: true, status, origem: "cliente",
        criado_em: paraBanco(`${quando}T09:00`),
      });
    await uso(addDias(hoje, -35), "marcado"); // ciclo anterior
    await uso(addDias(hoje, -4), "cancelado"); // não conta
    await uso(addDias(hoje, -5), "marcado"); // o único que conta
    const a = feito(await pedir(t, { servicoIds: [t.servicoIds.combo], cliente: { id: clienteId } }));
    assert.equal(a.total, 45);
    assert.equal(a.uso, "2 de 4");
    assert.equal(a.aviso, null);
    const g = await db.from("agendamentos").select("usou_plano, total").eq("id", a.id).single();
    assert.deepEqual(g.data, { usou_plano: true, total: 45 });
  }));

test("agendar fecha a sequência do cliente", () =>
  comLoja(async (t) => {
    const barbeariaId = t.barbeariaId;
    const [clienteId] = await criarClientes(db, barbeariaId, ["33998124471"]);
    const automacaoId = await inserir("automacoes", { barbearia_id: barbeariaId, tipo: "sumido", passos: [] });
    const sequenciaId = await inserir("sequencias", {
      barbearia_id: barbeariaId, automacao_id: automacaoId, cliente_id: clienteId, iniciada_em: hoje, passo_feito: 1,
    });
    const a = feito(await pedir(t, { cliente: { id: clienteId } }));
    const s = await db.from("sequencias").select("estado, agendamento_id").eq("id", sequenciaId).single();
    assert.deepEqual(s.data, { estado: "voltou", agendamento_id: a.id });
  }));

test("sequência sem nenhuma mensagem enviada é encerrada, não conta como retorno", () =>
  comLoja(async (t) => {
    const barbeariaId = t.barbeariaId;
    const [clienteId] = await criarClientes(db, barbeariaId, ["33998124471"]);
    const automacaoId = await inserir("automacoes", { barbearia_id: barbeariaId, tipo: "sumido", passos: [] });
    const sequenciaId = await inserir("sequencias", {
      barbearia_id: barbeariaId, automacao_id: automacaoId, cliente_id: clienteId, iniciada_em: hoje,
      rascunho: { passo: 1, texto: "Oi", mimo: null, editada: false, programadoPara: null },
    });
    feito(await pedir(t, { cliente: { id: clienteId } }));
    const s = await db.from("sequencias").select("estado, agendamento_id, encerrada_em, rascunho").eq("id", sequenciaId).single();
    assert.deepEqual(s.data, { estado: "encerrada", agendamento_id: null, encerrada_em: hoje, rascunho: null });
  }));

test("cancelar exige o WhatsApp do próprio cliente", () =>
  comLoja((t) =>
    comLoja(async (outra) => {
      const a = feito(await pedir(t));
      const barbeariaId = t.barbeariaId;
      const nao = { ok: false, mensagem: "Agendamento não encontrado." };
      await criarClientes(db, barbeariaId, ["33911110002"]);
      assert.deepEqual(await cancelar(db, { barbeariaId, agendamentoId: a.id, whatsapp: "33911110002" }), nao);
      assert.deepEqual(await cancelar(db, { barbeariaId, agendamentoId: a.id, whatsapp: "" }), nao);
      assert.deepEqual(await cancelar(db, { barbeariaId: outra.barbeariaId, agendamentoId: a.id }), nao);
      assert.deepEqual(await cancelar(db, { barbeariaId, agendamentoId: "não-é-uuid" }), nao);
      assert.deepEqual(await cancelar(db, { barbeariaId, agendamentoId: a.id, whatsapp: "+55 33 99812-4471" }), { ok: true });
      const g = await db.from("agendamentos").select("status").eq("id", a.id).single();
      assert.equal(g.data!.status, "cancelado");
    }),
  ));

test("remarcar muda o horário do mesmo agendamento", () =>
  comLoja(async (t) => {
    const barbeariaId = t.barbeariaId;
    const a = feito(await pedir(t));
    feito(await pedir(t, { hora: "14:00", cliente: { whatsapp: "33911110002", nome: "Outro" } }));
    const p = { barbeariaId, agendamentoId: a.id, whatsapp: "33998124471" };
    assert.equal(erro(await remarcar(db, { ...p, inicio: `${dia}T14:00` })), "ocupado");
    assert.equal(erro(await remarcar(db, { ...p, whatsapp: "33911110002", inicio: `${dia}T15:00` })), "invalido");
    assert.equal(erro(await remarcar(db, { ...p, inicio: `${dia}T15:15` })), "invalido");
    // sobrepõe só o próprio horário antigo: pode
    const meia = feito(await remarcar(db, { ...p, inicio: `${dia}T10:00` }));
    assert.equal(meia.id, a.id);
    const b = feito(await remarcar(db, { ...p, inicio: `${dia}T15:00`, barbeiroId: t.barbeiroIds[1] }));
    assert.equal(b.id, a.id);
    assert.equal(b.barbeiroId, t.barbeiroIds[1]);
    const g = await db.from("agendamentos").select("inicio, barbeiro_id").eq("id", a.id).single();
    assert.equal(doBanco(g.data!.inicio), `${dia}T15:00`);
    assert.equal(g.data!.barbeiro_id, t.barbeiroIds[1]);
  }));

/**
 * Plano de 4 cortes cujo ciclo vira entre hoje e o dia de teste (dia do mês até 28, sem ajuste de fim de mês).
 * Vence amanhã: ainda não venceu hoje, mesmo para horários depois disso.
 */
async function assinante(t: T) {
  let virada = addDias(hoje, 2);
  while (Number(virada.slice(8)) > 28) virada = addDias(virada, 1);
  const [clienteId] = await criarClientes(db, t.barbeariaId, ["33998124471"]);
  const planoId = await inserir("planos", {
    barbearia_id: t.barbeariaId, nome: "Mensal", preco: 90, tipo: "cortes", cortes_mes: 4, servico_ids: [t.servicoIds.corte],
  });
  await inserir("assinaturas", {
    barbearia_id: t.barbeariaId, cliente_id: clienteId, plano_id: planoId,
    inicio: addMeses(virada, -1), vence_em: addDias(hoje, 1),
  });
  const usar = async (quando: string, horas: number[]) => {
    for (const h of horas)
      await inserir("agendamentos", {
        barbearia_id: t.barbeariaId, barbeiro_id: t.barbeiroIds[1], cliente_id: clienteId,
        inicio: paraBanco(`${quando}T${h}:00`), fim: paraBanco(`${quando}T${h}:30`),
        servico_ids: [t.servicoIds.corte], total: 0, usou_plano: true, origem: "cliente", criado_em: paraBanco(`${hoje}T00:00`),
      });
  };
  const marcar = (quando: string, hora = "10:00") => pedir(t, { inicio: `${quando}T${hora}`, cliente: { id: clienteId } });
  return { usar, marcar, atual: addDias(hoje, 1), seguinte: dia };
}

const resumo = (a: { total: number; uso: string | null; aviso: string | null }) => [a.total, a.uso, a.aviso];
const ESGOTADO = [50, null, "Seu plano já usou 4 de 4"];

test("cota esgotada no ciclo atual não vale para o ciclo seguinte", () =>
  comLoja(async (t) => {
    const p = await assinante(t);
    await p.usar(addDias(hoje, -1), [10, 11, 12, 13]);
    await p.usar(addMeses(p.seguinte, 1), [10]); // dois ciclos à frente: não conta
    assert.deepEqual(resumo(feito(await p.marcar(p.atual))), ESGOTADO);
    assert.deepEqual(resumo(feito(await p.marcar(p.seguinte))), [0, "1 de 4", null]);
  }));

test("ciclo seguinte cheio cobra preço normal, mesmo com o atual livre", () =>
  comLoja(async (t) => {
    const p = await assinante(t);
    await p.usar(p.seguinte, [12, 13, 14, 15]);
    assert.deepEqual(resumo(feito(await p.marcar(p.seguinte))), ESGOTADO);
    assert.deepEqual(resumo(feito(await p.marcar(p.atual))), [0, "1 de 4", null]);
  }));

test("remarcar para outro ciclo recalcula o plano", () =>
  comLoja(async (t) => {
    const p = await assinante(t);
    await p.usar(addDias(hoje, -1), [10, 11, 12, 13]);
    const a = feito(await p.marcar(p.atual));
    const mudar = async (quando: string, hora = "10:00") =>
      resumo(feito(await remarcar(db, { barbeariaId: t.barbeariaId, agendamentoId: a.id, inicio: `${quando}T${hora}` })));
    const gravado = async () => (await db.from("agendamentos").select("usou_plano, total").eq("id", a.id).single()).data;

    assert.deepEqual(await mudar(p.seguinte), [0, "1 de 4", null]);
    assert.deepEqual(await gravado(), { usou_plano: true, total: 0 });
    assert.deepEqual(await mudar(p.seguinte, "11:00"), [0, null, null]); // mesmo ciclo: preço como estava
    assert.deepEqual(await gravado(), { usou_plano: true, total: 0 });
    assert.deepEqual(await mudar(p.atual), ESGOTADO);
    assert.deepEqual(await gravado(), { usou_plano: false, total: 50 });
  }));

test("novo agendamento não mexe nos lembretes dos anteriores", () =>
  comLoja(async (t) => {
    const barbeariaId = t.barbeariaId;
    const [clienteId] = await criarClientes(db, barbeariaId, ["33998124471"]);
    const primeiro = feito(await pedir(t, { cliente: { id: clienteId } }));
    const sequencia = async (tipo: string, extra: Record<string, unknown>) => {
      const automacaoId = await inserir("automacoes", { barbearia_id: barbeariaId, tipo, passos: [] });
      return inserir("sequencias", {
        barbearia_id: barbeariaId, automacao_id: automacaoId, cliente_id: clienteId, iniciada_em: hoje, ...extra,
      });
    };
    const lembrete = await sequencia("lembrete", { referencia_id: primeiro.id, agendamento_id: primeiro.id });
    const sumido = await sequencia("sumido", { passo_feito: 1 });
    const segundo = feito(await pedir(t, { hora: "11:00", cliente: { id: clienteId } }));
    const ler = async (id: string) => (await db.from("sequencias").select("estado, agendamento_id").eq("id", id).single()).data;
    assert.deepEqual(await ler(sumido), { estado: "voltou", agendamento_id: segundo.id });
    assert.deepEqual(await ler(lembrete), { estado: "na_sequencia", agendamento_id: primeiro.id });
  }));

test("lembretes que não é sim ou não é inválido", () =>
  comLoja(async (t) => {
    const lembretes = "talvez" as unknown as boolean;
    assert.equal(erro(await pedir(t, { cliente: { whatsapp: "33998124471", nome: "Lucas", lembretes } })), "invalido");
    assert.equal(await quantos("clientes", t.barbeariaId), 0);
  }));

test("pelo público, nome e nascimento de quem já é cliente só são preenchidos se vazios", () =>
  comLoja(async (t) => {
    const [id] = await criarClientes(db, t.barbeariaId, ["33998124471"]);
    const ler = async () => (await db.from("clientes").select("nome, nascimento").eq("id", id).single()).data;
    const com = (nome: string, nascimento: string) => ({ whatsapp: "33998124471", nome, nascimento });
    feito(await pedir(t, { cliente: com("Intruso", "1990-01-01") }));
    assert.deepEqual(await ler(), { nome: "Cliente 1", nascimento: "1990-01-01" });
    feito(await pedir(t, { hora: "11:00", cliente: com("Intruso", "1980-05-05") }));
    assert.deepEqual(await ler(), { nome: "Cliente 1", nascimento: "1990-01-01" });
    // o painel continua corrigindo
    feito(await pedir(t, { hora: "12:00", origem: "painel", cliente: com("Lucas", "1980-05-05") }));
    assert.deepEqual(await ler(), { nome: "Lucas", nascimento: "1980-05-05" });
  }));

test("cancelar não mexe no agendamento que deixou de estar marcado no meio do caminho", () =>
  comLoja(async (t) => {
    const a = feito(await pedir(t));
    const { url, secret } = local();
    // o dono marca falta entre a leitura e a escrita do cancelamento
    const corrida = createClient(url, secret, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: async (alvo, opcoes) => {
          if (opcoes?.method === "PATCH") await db.from("agendamentos").update({ status: "faltou" }).eq("id", a.id);
          return fetch(alvo, opcoes);
        },
      },
    });
    const r = await cancelar(corrida, { barbeariaId: t.barbeariaId, agendamentoId: a.id });
    assert.deepEqual(r, { ok: false, mensagem: "Agendamento não encontrado." });
    const g = await db.from("agendamentos").select("status").eq("id", a.id).single();
    assert.equal(g.data!.status, "faltou");
  }));

test("leitura com id malformado estoura, não vira agenda livre", () =>
  comLoja(async (t) => {
    feito(await pedir(t));
    await assert.rejects(carregarOcupacao(db, t.barbeariaId, dia, dia, "não-é-uuid"));
  }));

test("barbearia real: pedido público desliga os lembretes, mas nunca religa", async () => {
  const lembretes = async (demo: boolean, atual: boolean, pedido: boolean) => {
    const t = await criarBarbeariaTeste(db, { demo });
    try {
      const [id] = await criarClientes(db, t.barbeariaId, ["33998124471"]);
      assert.equal((await db.from("clientes").update({ lembretes: atual }).eq("id", id)).error, null);
      feito(await pedir(t, { cliente: { whatsapp: "33998124471", nome: "Outro", lembretes: pedido } }));
      return (await db.from("clientes").select("lembretes").eq("id", id).single()).data!.lembretes;
    } finally {
      await t.limpar();
    }
  };
  assert.equal(await lembretes(false, false, true), false);
  assert.equal(await lembretes(false, true, false), false);
  // demonstração como sempre
  assert.equal(await lembretes(true, false, true), true);
});
