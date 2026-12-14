// Configurar agente e resultados, com a sessão do dono (vale a RLS). O pedido pode ser qualquer coisa.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { carregarConfig } from "../../lib/agente/ferramentas.ts";
import { lerConfig } from "../../lib/agente/instrucoes.ts";
import { paraBanco } from "../../lib/relogio.ts";
import { gravarAgente, resultadosDoAgente } from "../../lib/servidor/painel-agente.ts";
import { admin, criarBarbeariaTeste, criarClientes, publico } from "./ajuda.ts";

type Loja = Awaited<ReturnType<typeof criarBarbeariaTeste>>;
const db = admin();
let usuario: string;
let loja: Loja;
let outra: Loja;
let dono: SupabaseClient;

const pedido = {
  jeito: "  Formal e breve  ",
  mimoMaximo: "cafezinho",
  podeResponder: { precos: false, endereco: true, pagamento: false },
  horario: { de: "09:00", ate: "18:30" },
};
const gravado = async (id: string) => (await db.from("barbearias").select("agente").eq("id", id).single()).data!.agente;

before(async () => {
  const email = `agente-${randomUUID().slice(0, 8)}@teste.local`;
  const senha = "senha-de-teste-123";
  const r = await db.auth.admin.createUser({ email, password: senha, email_confirm: true });
  assert.equal(r.error, null);
  usuario = r.data.user!.id;
  loja = await criarBarbeariaTeste(db, { donoId: usuario });
  outra = await criarBarbeariaTeste(db);
  dono = publico();
  assert.equal((await dono.auth.signInWithPassword({ email, password: senha })).error, null);
});

after(async () => {
  await loja?.limpar();
  await outra?.limpar();
  if (usuario) await db.auth.admin.deleteUser(usuario);
});

test("configuração: grava só as chaves conhecidas, aparada, e volta como foi salva", async () => {
  const comSobra = {
    ...pedido,
    extra: "x",
    podeResponder: { ...pedido.podeResponder, fiado: true },
    horario: { ...pedido.horario, domingo: true },
  };
  assert.deepEqual(await gravarAgente(dono, loja.barbeariaId, comSobra), { ok: true });
  const esperado = { ...pedido, jeito: "Formal e breve" };
  assert.deepEqual(await gravado(loja.barbeariaId), esperado);
  // o formulário compara o texto para mostrar "Salvo": a ordem das chaves tem de ser a mesma
  assert.equal(JSON.stringify(await carregarConfig(dono, loja.barbeariaId)), JSON.stringify(lerConfig(esperado)));
  assert.equal(JSON.stringify(lerConfig(await gravado(loja.barbeariaId))), JSON.stringify(esperado));
});

test("configuração: recusa o que vier torto e não grava em barbearia de outro dono", async () => {
  const antes = await gravado(loja.barbeariaId);
  const tortos: unknown[] = [
    null,
    "x",
    { ...pedido, jeito: "   " },
    { ...pedido, jeito: "a".repeat(201) },
    { ...pedido, jeito: "uma linha\noutra" },
    { ...pedido, mimoMaximo: 10 },
    { ...pedido, mimoMaximo: "a".repeat(101) },
    { ...pedido, podeResponder: { precos: "sim", endereco: true, pagamento: true } },
    { ...pedido, podeResponder: undefined },
    { ...pedido, horario: { de: "9:00", ate: "18:00" } },
    { ...pedido, horario: { de: "09:00", ate: "24:00" } },
    { ...pedido, horario: { de: "18:00", ate: "18:00" } },
    { ...pedido, horario: { de: "19:00", ate: "08:00" } },
  ];
  for (const t of tortos) assert.equal((await gravarAgente(dono, loja.barbeariaId, t)).ok, false, JSON.stringify(t));
  assert.deepEqual(await gravado(loja.barbeariaId), antes);

  assert.equal((await gravarAgente(dono, outra.barbeariaId, pedido)).ok, false);
  assert.deepEqual(await gravado(outra.barbeariaId), {});
});

test("resultados: só o agente, mês em -03:00, sem cancelados, faturamento só do atendido, além de 1000 linhas", async () => {
  const [cliente] = await criarClientes(db, loja.barbeariaId, ["33933330001"]);
  const [a, b] = loja.barbeiroIds;
  const em = (inicio: string, barbeiro_id: string, total: number, status = "marcado", origem = "agente") => ({
    barbearia_id: loja.barbeariaId,
    barbeiro_id,
    cliente_id: cliente,
    servico_ids: [loja.servicoIds.corte],
    total,
    status,
    origem,
    inicio: paraBanco(inicio),
    fim: new Date(Date.parse(paraBanco(inicio)) + 60_000).toISOString(),
    criado_em: "2030-01-01T10:00:00-03:00",
  });
  // 1100 atendimentos de 1 minuto em março de 2031, para o barbeiro A
  const doisDigitos = (n: number) => String(n).padStart(2, "0");
  const muitos = Array.from({ length: 1100 }, (_, i) =>
    em(`2031-03-${doisDigitos(1 + Math.floor(i / 100))}T${doisDigitos(8 + Math.floor((i % 100) / 60))}:${doisDigitos((i % 100) % 60)}`, a, 10),
  );
  const r = await db.from("agendamentos").insert([
    ...muitos,
    em("2031-03-31T23:30", b, 40), // já é abril em UTC, e ainda não passou do "agora" abaixo
    em("2031-03-20T12:00", b, 99, "cancelado"),
    em("2031-03-20T13:00", b, 99, "faltou"),
    em("2031-03-20T14:00", b, 99, "marcado", "painel"),
    em("2031-04-01T00:00", b, 99),
    em("2031-02-28T23:59", b, 99),
  ]);
  assert.equal(r.error, null);

  // fechados: 1100 + o de 31/03 + a falta; faturamento: só os 1100 já atendidos
  assert.deepEqual(await resultadosDoAgente(dono, loja.barbeariaId, "2031-03-25T12:00"), {
    fechados: 1102,
    faturamento: 11000,
  });
});
