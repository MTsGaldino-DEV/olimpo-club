// Agente com um modelo de mentira sobre o banco local: ferramentas, estado da conversa e o que o cliente recebe.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { criarAgente } from "../../lib/agente/conversar.ts";
import { ferramentas } from "../../lib/agente/ferramentas.ts";
import type { Chamada, Modelo, MsgModelo } from "../../lib/agente/modelo.ts";
import { addDias } from "../../lib/horarios.ts";
import { hojeDemo, paraBanco } from "../../lib/relogio.ts";
import { mudarEstado, receberMensagem } from "../../lib/servidor/conversas.ts";
import { admin, criarBarbeariaTeste, criarClientes, diaTeste } from "./ajuda.ts";

type Loja = Awaited<ReturnType<typeof criarBarbeariaTeste>>;
type Volta = { texto: string; chamadas: Chamada[] };
type Passo = (resultados: string[]) => Volta | Promise<Volta>;

const db = admin();
const hoje = hojeDemo(0);
const amanha = addDias(hoje, 1);
const AVISO = "Vou chamar alguém da barbearia para te responder, só um instante.";
const SEMPRE = { horario: { de: "00:00", ate: "24:00" } };
const [SUMIDO, ALHEIO, NOVO] = ["33955551001", "33955551002", "33955551003"];

let loja: Loja;
let outra: Loja;
let sumido: string;
let alheio: string;

const diz = (texto: string): Passo => () => ({ texto, chamadas: [] });
const chama = (nome: string, args: unknown = {}, texto = ""): Passo => () => ({
  texto,
  chamadas: [{ id: `${nome}-1`, nome, args }],
});

/** Modelo de mentira: um passo por volta, que enxerga os resultados das ferramentas até ali. */
function falso(...roteiro: Passo[]) {
  const recebidas: { sistema: string; mensagens: MsgModelo[] }[] = [];
  const resultados: string[] = [];
  const modelo: Modelo = {
    async gerar({ sistema, mensagens }) {
      const passo = roteiro[recebidas.length] ?? diz("fim");
      recebidas.push({ sistema, mensagens: [...mensagens] });
      resultados.splice(0, resultados.length, ...mensagens.flatMap((m) => (m.papel === "ferramenta" ? [m.resultado] : [])));
      return passo(resultados);
    },
  };
  return { modelo, recebidas, resultados };
}

async function inserir(tabela: string, linha: object): Promise<string> {
  const r = await db.from(tabela).insert(linha).select("id").single();
  assert.equal(r.error, null, tabela);
  return r.data!.id;
}
const marcar = (barbeariaId: string, barbeiroId: string, clienteId: string, servico: string, dia: string, hora: string) =>
  inserir("agendamentos", {
    barbearia_id: barbeariaId,
    barbeiro_id: barbeiroId,
    cliente_id: clienteId,
    inicio: paraBanco(`${dia}T${hora}`),
    fim: paraBanco(`${dia}T${hora.slice(0, 2)}:30`),
    servico_ids: [servico],
    total: 50,
    origem: "painel",
    criado_em: paraBanco(`${hoje}T00:00`),
  });

const receber = (whatsapp: string, texto: string, modelo: Modelo) =>
  receberMensagem(db, { barbeariaId: loja.barbeariaId, whatsapp, texto }, criarAgente(modelo));

async function conversa(id: string) {
  const r = await db.from("conversas").select("estado, motivo").eq("id", id).single();
  assert.equal(r.error, null);
  return r.data!;
}
async function respostas(id: string) {
  const r = await db.from("mensagens").select("autor, texto").eq("conversa_id", id).neq("autor", "cliente").order("em");
  assert.equal(r.error, null);
  return r.data!;
}
async function agendamentos(barbeariaId = loja.barbeariaId) {
  const r = await db
    .from("agendamentos")
    .select("id, cliente_id, barbeiro_id, status, origem, inicio, total")
    .eq("barbearia_id", barbeariaId)
    .order("inicio")
    .order("id");
  assert.equal(r.error, null);
  return r.data!;
}
async function configurar(agente: object) {
  assert.equal((await db.from("barbearias").update({ agente }).eq("id", loja.barbeariaId)).error, null);
}

before(async () => {
  loja = await criarBarbeariaTeste(db);
  outra = await criarBarbeariaTeste(db);
  [sumido, alheio] = await criarClientes(db, loja.barbeariaId, [SUMIDO, ALHEIO]);
});
beforeEach(async () => {
  await configurar(SEMPRE);
  for (const tabela of ["mensagens", "conversas", "sequencias", "agendamentos"])
    assert.equal((await db.from(tabela).delete().eq("barbearia_id", loja.barbeariaId)).error, null);
});
after(async () => {
  await loja?.limpar();
  await outra?.limpar();
});

/** Lê o primeiro horário que `buscar_horarios` devolveu e marca. */
const marcarOPrimeiro =
  (extra: object = {}): Passo =>
  (r) => {
    const [, barbeiroId, inicio] = r.at(-1)!.match(/barbeiroId: ([\w-]+), inicio: ([\dT:-]+)/)!;
    return chama("marcar", { barbeiroId, inicio, servicoIds: [loja.servicoIds.corte], ...extra })([]) as Volta;
  };

test("busca, marca e responde: horário do agente, sequência voltou, conversa continua com o agente", async () => {
  await marcar(loja.barbeariaId, loja.barbeiroIds[0], sumido, loja.servicoIds.corte, addDias(hoje, -40), "10:00");
  const automacao =
    (await db.from("automacoes").select("id").eq("barbearia_id", loja.barbeariaId).maybeSingle()).data?.id ??
    (await inserir("automacoes", { barbearia_id: loja.barbeariaId, tipo: "sumido", passos: [] }));
  const seq = await inserir("sequencias", {
    barbearia_id: loja.barbeariaId,
    automacao_id: automacao,
    cliente_id: sumido,
    iniciada_em: hoje,
    passo_feito: 1,
  });

  const f = falso(
    chama("buscar_horarios", { dia: amanha, servicos: [loja.servicoIds.corte] }),
    marcarOPrimeiro({ nome: "Outro Nome" }),
    diz("Fechado!"),
  );
  const { conversaId } = await receber(SUMIDO, "tem horário amanhã?", f.modelo);

  const [, novo] = await agendamentos();
  assert.equal(novo.origem, "agente");
  assert.equal(novo.cliente_id, sumido);
  assert.ok(novo.inicio.startsWith(amanha));
  assert.equal((await db.from("sequencias").select("estado").eq("id", seq).single()).data!.estado, "voltou");
  assert.deepEqual(await respostas(conversaId), [{ autor: "agente", texto: "Fechado!" }]);
  assert.deepEqual(await conversa(conversaId), { estado: "agente", motivo: null });
  // o cliente escreveu "Outro Nome" para o modelo: o cadastro não muda
  assert.equal((await db.from("clientes").select("nome").eq("id", sumido).single()).data!.nome, "Cliente 1");

  assert.equal(f.resultados[0].match(/barbeiroId:/g)?.length, 3, "três horários");
  assert.match(f.resultados[1], /^Marcado: .+ com Barbeiro A, Corte, R\$\s50\.$/);
  assert.match(f.recebidas[0].sistema, /Cliente 1[\s\S]*Barbeiro de costume: Barbeiro A/);
  assert.deepEqual(f.recebidas[0].mensagens, [{ papel: "cliente", texto: "tem horário amanhã?" }]);
});

test("número novo: marcar pede o nome e cadastra com o número da conversa, ignorando o que vier nos argumentos", async () => {
  const dia = diaTeste();
  const args = { barbeiroId: loja.barbeiroIds[0], inicio: `${dia}T10:00`, servicoIds: [loja.servicoIds.corte] };
  const f = falso(
    chama("marcar", args),
    chama("marcar", { ...args, nome: "Fulano Novo", whatsapp: ALHEIO, barbeariaId: outra.barbeariaId }),
    diz("Pronto"),
  );
  await receber(NOVO, "quero cortar", f.modelo);
  assert.match(f.resultados[0], /^Erro: .*nome/);
  assert.match(f.resultados[1], /^Marcado: /);
  const [a] = await agendamentos();
  const c = await db.from("clientes").select("nome, whatsapp").eq("id", a.cliente_id).single();
  assert.deepEqual(c.data, { nome: "Fulano Novo", whatsapp: NOVO });
  assert.deepEqual(await agendamentos(outra.barbeariaId), []);
});

test("não cancela nem remarca horário de outro cliente, de outra barbearia ou que já passou", async () => {
  const dia = diaTeste();
  const deOutro = await marcar(loja.barbeariaId, loja.barbeiroIds[0], alheio, loja.servicoIds.corte, dia, "10:00");
  const passado = await marcar(loja.barbeariaId, loja.barbeiroIds[0], sumido, loja.servicoIds.corte, addDias(hoje, -1), "10:00");
  const [fora] = await criarClientes(db, outra.barbeariaId, [SUMIDO]);
  const deFora = await marcar(outra.barbeariaId, outra.barbeiroIds[0], fora, outra.servicoIds.corte, dia, "10:00");
  const antes = [await agendamentos(), await agendamentos(outra.barbeariaId)];

  const inicio = `${dia}T15:00`;
  const f = falso(
    chama("cancelar", { agendamentoId: deOutro }),
    chama("remarcar", { agendamentoId: deOutro, inicio }),
    chama("cancelar", { agendamentoId: deFora }),
    chama("cancelar", { agendamentoId: passado }),
    diz("Não achei"),
  );
  await receber(SUMIDO, "cancela o horário das 10", f.modelo);
  assert.equal(f.resultados.length, 4);
  for (const r of f.resultados) assert.match(r, /^Erro: /);
  assert.deepEqual([await agendamentos(), await agendamentos(outra.barbeariaId)], antes);
});

test("remarca e cancela o próprio horário, listado nas instruções com o id", async () => {
  const dia = diaTeste();
  const meu = await marcar(loja.barbeariaId, loja.barbeiroIds[0], sumido, loja.servicoIds.corte, dia, "10:00");
  const f = falso(
    chama("remarcar", { agendamentoId: meu, inicio: `${dia}T15:00` }),
    chama("cancelar", { agendamentoId: meu }),
    diz("Feito"),
  );
  await receber(SUMIDO, "muda para as 15h, ou melhor, cancela", f.modelo);
  assert.ok(f.recebidas[0].sistema.includes(`agendamentoId: ${meu}`));
  assert.match(f.resultados[0], /^Remarcado: .+ 15:00 com Barbeiro A, Corte, R\$\s50\.$/);
  assert.match(f.resultados[1], /^Cancelado: .+ 15:00 com Barbeiro A/);
  assert.equal((await agendamentos())[0].status, "cancelado");
});

test("argumentos tortos viram erro, sem escrever nada", async () => {
  const dia = diaTeste();
  const bom = { barbeiroId: loja.barbeiroIds[0], inicio: `${dia}T10:00`, servicoIds: [loja.servicoIds.corte] };
  const ruins: [string, unknown][] = [
    ["marcar", null],
    ["marcar", { ...bom, servicoIds: loja.servicoIds.corte }],
    ["marcar", { ...bom, barbeiroId: outra.barbeiroIds[0] }],
    ["marcar", { ...bom, servicoIds: [outra.servicoIds.corte] }],
    ["marcar", { ...bom, inicio: 10 }],
    ["remarcar", { agendamentoId: 1, inicio: bom.inicio }],
    ["cancelar", { agendamentoId: "qualquer coisa" }],
    ["buscar_horarios", { dia: addDias(hoje, 15) }],
    ["buscar_horarios", { dia: "amanhã" }],
    ["buscar_horarios", { barbeiro: outra.barbeiroIds[0] }],
    ["buscar_horarios", { servicos: [outra.servicoIds.corte] }],
    ["buscar_horarios", { aPartirDe: "tarde" }],
  ];
  // uma volta com todas: o limite de voltas não entra na conta
  const f = falso(() => ({ texto: "", chamadas: ruins.map(([nome, args], i) => ({ id: String(i), nome, args })) }), diz("Ok"));
  await receber(SUMIDO, "oi", f.modelo);
  assert.equal(f.resultados.length, ruins.length);
  f.resultados.forEach((r, i) => assert.match(r, /^Erro: /, JSON.stringify(ruins[i])));
  assert.deepEqual(await agendamentos(), []);
});

test("sem preços: nem as instruções nem os resultados das ferramentas mostram valor", async () => {
  await configurar({ ...SEMPRE, podeResponder: { precos: false } });
  const f = falso(chama("buscar_horarios", { dia: amanha, aPartirDe: "15:00" }), marcarOPrimeiro(), diz("Fechado"));
  await receber(SUMIDO, "quero amanhã à tarde", f.modelo);
  assert.match(f.resultados[0], /inicio: .{10}T15:00/);
  assert.match(f.resultados[1], /^Marcado: /);
  for (const texto of [f.recebidas[0].sistema, ...f.resultados]) assert.doesNotMatch(texto, /R\$/);
});

test("o dono assume no meio: ferramenta recusa, nada é enviado e a conversa fica com ele", async () => {
  const assumir: Passo = async () => {
    const r = await db.from("conversas").select("id").eq("barbearia_id", loja.barbeariaId).single();
    await mudarEstado(db, r.data!.id, "dono");
    return chama("marcar", {
      barbeiroId: loja.barbeiroIds[0],
      inicio: `${diaTeste()}T10:00`,
      servicoIds: [loja.servicoIds.corte],
    })([]) as Volta;
  };
  for (const fim of [diz("Fechado!"), chama("passar_para_barbeiro", { motivo: "Reclamação" })]) {
    assert.equal((await db.from("conversas").delete().eq("barbearia_id", loja.barbeariaId)).error, null);
    const f = falso(assumir, fim);
    const { conversaId } = await receber(SUMIDO, "oi", f.modelo);
    assert.match(f.resultados[0], /^Erro: /);
    assert.deepEqual(await agendamentos(), []);
    assert.deepEqual(await respostas(conversaId), []);
    assert.deepEqual(await conversa(conversaId), { estado: "dono", motivo: null });
  }
  // agente que estoura depois de o dono assumir também não mexe na conversa
  assert.equal((await db.from("conversas").delete().eq("barbearia_id", loja.barbeariaId)).error, null);
  const { conversaId } = await receberMensagem(
    db,
    { barbeariaId: loja.barbeariaId, whatsapp: SUMIDO, texto: "oi" },
    {
      async responder({ conversaId }) {
        await mudarEstado(db, conversaId, "dono");
        throw new Error("estourou");
      },
    },
  );
  assert.deepEqual(await conversa(conversaId), { estado: "dono", motivo: null });
});

test("passar para o barbeiro, resposta vazia, resposta grande demais e erro do modelo: avisa e chama o dono", async () => {
  const casos: [Passo, string, string[]][] = [
    [chama("passar_para_barbeiro", { motivo: "Reclamação" }), "Reclamação", [AVISO]],
    [diz("  "), "O agente não respondeu", [AVISO]],
    [diz("x".repeat(1001)), "A resposta do agente não foi enviada: A mensagem vai de 1 a 1000 caracteres.", [AVISO]],
    [
      () => {
        throw new Error("sem rede");
      },
      "Erro do modelo",
      [AVISO],
    ],
  ];
  for (const [passo, motivo, textos] of casos) {
    assert.equal((await db.from("conversas").delete().eq("barbearia_id", loja.barbeariaId)).error, null);
    const { conversaId } = await receber(SUMIDO, "oi", falso(passo).modelo);
    assert.deepEqual(await conversa(conversaId), { estado: "precisa_voce", motivo });
    assert.deepEqual((await respostas(conversaId)).map((m) => m.texto), textos);
  }
});

test("marcou e a resposta não saiu: o cliente fica sabendo do horário antes do aviso, e o dono também", async () => {
  const marca = chama("marcar", {
    barbeiroId: loja.barbeiroIds[0],
    inicio: `${diaTeste()}T10:00`,
    servicoIds: [loja.servicoIds.corte],
  });
  const estoura: Passo = () => {
    throw new Error("sem rede");
  };
  const casos: [Passo, string][] = [
    [estoura, "Erro do modelo"],
    [diz(""), "O agente não respondeu"],
  ];
  for (const [fim, motivo] of casos) {
    for (const tabela of ["conversas", "agendamentos"])
      assert.equal((await db.from(tabela).delete().eq("barbearia_id", loja.barbeariaId)).error, null);
    const f = falso(marca, fim);
    const { conversaId } = await receber(SUMIDO, "pode marcar", f.modelo);
    assert.equal((await agendamentos()).length, 1);
    const linha = f.resultados[0];
    assert.match(linha, /^Marcado: .+ 10:00 com Barbeiro A/);
    assert.deepEqual((await respostas(conversaId)).map((m) => m.texto), [linha, AVISO]);
    assert.deepEqual(await conversa(conversaId), { estado: "precisa_voce", motivo: `${motivo} · ${linha}` });
  }
});

test("leitura que falha depois de gravar não vira erro: o modelo não repete a marcação", async () => {
  const conversaId = await inserir("conversas", { barbearia_id: loja.barbeariaId, whatsapp: SUMIDO, cliente_id: sumido });
  // a config só é lida para montar o resumo, depois que o horário já está gravado
  const semConfig = {
    from(tabela: string) {
      const consulta = db.from(tabela);
      const select = consulta.select.bind(consulta);
      consulta.select = ((colunas: string) => {
        if (colunas === "agente") throw new Error("leitura falhou");
        return select(colunas);
      }) as typeof consulta.select;
      return consulta;
    },
  } as unknown as SupabaseClient;
  const feitas: string[] = [];
  const marca = ferramentas({
    db: semConfig,
    barbeariaId: loja.barbeariaId,
    conversaId,
    clienteId: sumido,
    whatsapp: SUMIDO,
    agora: `${hoje}T00:00`,
    feitas,
  }).find((f) => f.nome === "marcar")!;
  const resultado = await marca.executar({
    barbeiroId: loja.barbeiroIds[0],
    inicio: `${diaTeste()}T10:00`,
    servicoIds: [loja.servicoIds.corte],
  });
  assert.match(resultado, /^Marcado: \S+ \d\d\/\d\d 10:00\.$/);
  assert.deepEqual(feitas, [resultado]);
  assert.equal((await agendamentos()).length, 1);
});

test("fora do horário do agente: não chama o modelo nem escreve ao cliente", async () => {
  await configurar({ horario: { de: "00:00", ate: "00:00" } });
  const f = falso(diz("oi"));
  const { conversaId } = await receber(SUMIDO, "oi", f.modelo);
  assert.deepEqual(await conversa(conversaId), { estado: "precisa_voce", motivo: "Fora do horário do agente" });
  assert.deepEqual(await respostas(conversaId), []);
  assert.equal(f.recebidas.length, 0);
});
