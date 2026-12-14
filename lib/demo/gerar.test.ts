import assert from "node:assert/strict";
import { test } from "node:test";
import { addDias, diaSemana, minutos } from "../horarios.ts";
import { cicloInicio } from "../plano.ts";
import { addMeses, diasEntre, doBanco } from "../relogio.ts";
import { retornos } from "../resultados.ts";
import { ehSumido, ritmo } from "../ritmo.ts";
import { DEMO } from "./barbearias.ts";
import { gerarDemo, type LinhasDemo } from "./gerar.ts";

// O reinício usa o dia real: as regras valem para qualquer dia da semana e virada de mês ou de ano.
const DIAS = [0, 1, 2, 3, 4, 5, 6]
  .map((n) => addDias("2026-12-14", n))
  .concat("2027-01-31", "2027-03-01", "2028-02-29", "2028-03-31");
const CASOS = DIAS.flatMap((hoje) => DEMO.map((def) => ({ hoje, def, d: gerarDemo(def, hoje, 1), onde: `${def.barbearia.slug} ${hoje}` })));

/** Dias atendidos, se há horário de hoje em diante e o ritmo de cada cliente. */
function clientes(d: LinhasDemo, hoje: string) {
  const cfg = d.automacoes.find((a) => a.tipo === "sumido")!.config as { padraoDias: number; usarRitmo: boolean };
  return d.clientes.map((c) => {
    const ags = d.agendamentos.filter((a) => a.cliente_id === c.id && a.status === "marcado");
    const visitas = ags.map((a) => doBanco(a.inicio).slice(0, 10)).filter((dia) => dia < hoje);
    const futuro = ags.some((a) => doBanco(a.inicio).slice(0, 10) >= hoje);
    return { ...c, visitas: [...new Set(visitas)], futuro, r: ritmo(visitas, cfg, hoje) };
  });
}

test("nenhum par de agendamentos do mesmo barbeiro se sobrepõe", () => {
  for (const { d, onde } of CASOS) {
    const ags = d.agendamentos
      .filter((a) => a.status !== "cancelado")
      .map((a) => ({ b: a.barbeiro_id, de: Date.parse(a.inicio), ate: Date.parse(a.fim) }))
      .sort((x, y) => x.b.localeCompare(y.b) || x.de - y.de);
    ags.forEach((a, i) => assert.ok(i === 0 || ags[i - 1].b !== a.b || ags[i - 1].ate <= a.de, onde));
  }
});

test("horários de hoje em diante caem no expediente, fora do almoço, com 50 a 70% de ocupação", () => {
  for (const { hoje, def, d, onde } of CASOS) {
    for (const a of d.agendamentos.filter((x) => doBanco(x.inicio) >= `${hoje}T00:00`)) {
      const inicio = doBanco(a.inicio);
      const de = minutos(inicio.slice(11));
      const ate = de + (Date.parse(a.fim) - Date.parse(a.inicio)) / 60_000;
      const exp = def.barbearia.expediente[diaSemana(inicio.slice(0, 10))];
      assert.ok(exp && de >= exp[0] && ate <= exp[1], `${onde}: fora do expediente ${inicio}`);
      assert.ok(ate <= 720 || de >= 780, `${onde}: no almoço ${inicio}`);
    }
    for (let i = 0; i < 7; i++) {
      const dia = addDias(hoje, i);
      const exp = def.barbearia.expediente[diaSemana(dia)];
      if (!exp) continue;
      assert.ok(d.bloqueios.some((b) => b.barbeiro_id === null && doBanco(b.inicio) === `${dia}T12:00` && doBanco(b.fim) === `${dia}T13:00`), `${onde}: sem almoço em ${dia}`);
      for (const b of d.barbeiros) {
        const ocupado = d.agendamentos
          .filter((a) => a.barbeiro_id === b.id && a.status !== "cancelado" && doBanco(a.inicio).startsWith(dia))
          .reduce((s, a) => s + (Date.parse(a.fim) - Date.parse(a.inicio)) / 60_000, 0);
        const fracao = ocupado / (exp[1] - exp[0] - 60);
        assert.ok(fracao >= 0.5 && fracao <= 0.7, `${onde}: ocupação ${fracao} em ${dia}`);
      }
    }
  }
});

test("a agenda continua com horários por 14 dias, para a demo avançar sem esvaziar", () => {
  for (const { hoje, def, d, onde } of CASOS) {
    for (let n = 0; n <= 14; n++) {
      const dia = addDias(hoje, n);
      if (!def.barbearia.expediente[diaSemana(dia)]) continue;
      for (const b of d.barbeiros)
        assert.ok(d.agendamentos.some((a) => a.barbeiro_id === b.id && doBanco(a.inicio).startsWith(dia)), `${onde}: ${b.nome} sem horário em ${dia}`);
    }
  }
});

test("há clientes sumidos hoje e pelo menos um que vira sumido amanhã", () => {
  for (const { hoje, d, onde } of CASOS) {
    const c = clientes(d, hoje);
    assert.ok(c.filter((x) => ehSumido(x.r, x.futuro, hoje)).length >= 3, onde);
    assert.ok(c.some((x) => !x.futuro && x.r.viraSumidoEm === addDias(hoje, 1)), onde);
  }
});

test("há ritmos curtos, longos e clientes com menos de 3 visitas", () => {
  for (const { hoje, d, onde } of CASOS) {
    const c = clientes(d, hoje);
    const proprio = (de: number, ate: number) => c.some((x) => !x.r.usaPadrao && x.r.intervalo! >= de && x.r.intervalo! <= ate);
    assert.ok(proprio(14, 21), onde);
    assert.ok(proprio(28, 35), onde);
    assert.ok(c.some((x) => x.visitas.length < 3), onde);
  }
});

test("há aniversariantes hoje e nos próximos 7 dias", () => {
  for (const { hoje, d, onde } of CASOS) {
    const em = (k: number) => d.clientes.filter((c) => c.nascimento?.slice(5) === addDias(hoje, k).slice(5)).length;
    assert.ok(em(0) >= 1, onde);
    assert.ok([1, 2, 3, 4, 5, 6, 7].reduce((s, k) => s + em(k), 0) >= 2, onde);
  }
});

test("Navalha: assinaturas em dia, uma vencida e uma com os cortes do ciclo esgotados", () => {
  for (const { hoje, def, d, onde } of CASOS.filter((c) => c.def.barbearia.slug === "navalha")) {
    const ativas = d.assinaturas.filter((a) => a.situacao === "ativa");
    assert.ok(ativas.filter((a) => a.vence_em >= hoje).length >= 4, onde);
    assert.ok(ativas.some((a) => a.vence_em < hoje), onde);
    assert.equal(def.planos.length, 2);
    const esgotada = ativas.some((a) => {
      const plano = d.planos.find((p) => p.id === a.plano_id)!;
      const ciclo = cicloInicio(a.inicio, hoje);
      const usos = d.agendamentos.filter(
        (g) => g.cliente_id === a.cliente_id && g.usou_plano && g.status !== "cancelado" && cicloInicio(a.inicio, doBanco(g.inicio).slice(0, 10)) === ciclo && doBanco(g.inicio).slice(0, 10) >= a.inicio,
      ).length;
      return a.vence_em >= hoje && plano.tipo === "cortes" && usos >= plano.cortes_mes!;
    });
    assert.ok(esgotada, onde);
  }
});

test("Porto: nenhum plano nem assinatura", () => {
  for (const { d } of CASOS.filter((c) => c.def.barbearia.slug === "porto")) {
    assert.equal(d.planos.length, 0);
    assert.equal(d.assinaturas.length, 0);
  }
});

test("há sequências passadas com mensagens e pelo menos um retorno em 7 dias", () => {
  for (const { hoje, d, onde } of CASOS) {
    const sumido = d.automacoes.find((a) => a.tipo === "sumido")!.id;
    for (const estado of ["voltou", "sem_resposta", "respondeu"])
      assert.ok(d.sequencias.some((s) => s.automacao_id === sumido && s.estado === estado), `${onde}: ${estado}`);
    for (const s of d.sequencias) {
      assert.ok(d.mensagens.some((m) => m.sequencia_id === s.id), onde);
      assert.ok(s.iniciada_em < hoje, onde);
    }
    const envios = d.sequencias
      .filter((s) => s.automacao_id === sumido)
      .flatMap((s) =>
        d.mensagens
          .filter((m) => m.sequencia_id === s.id)
          .map((m) => ({ sequenciaId: s.id, clienteId: s.cliente_id, passo: m.passo!, em: doBanco(m.em), editada: m.editada, comMimo: m.mimo !== null })),
      );
    const ags = d.agendamentos.map((a) => ({ id: a.id, clienteId: a.cliente_id, criadoEm: doBanco(a.criado_em), inicio: doBanco(a.inicio), total: a.total, status: a.status }));
    assert.ok(retornos(envios, ags, 7).length >= 1, onde);
    // nada no futuro e nenhum campo de modelo sem preencher
    for (const m of d.mensagens) {
      assert.ok(doBanco(m.em).slice(0, 10) <= hoje, onde);
      assert.doesNotMatch(m.texto, /\{\w+\}/, onde);
    }
    for (const a of d.agendamentos) assert.ok(doBanco(a.criado_em).slice(0, 10) < hoje, onde);
  }
});

test("nos 45 dias anteriores, cada barbeiro fica com 45 a 65% de ocupação nos dias abertos", () => {
  for (const { hoje, def, d, onde } of CASOS) {
    const minutosPor = new Map<string, number>();
    for (const a of d.agendamentos.filter((x) => x.status !== "cancelado")) {
      const chave = `${a.barbeiro_id}|${doBanco(a.inicio).slice(0, 10)}`;
      minutosPor.set(chave, (minutosPor.get(chave) ?? 0) + (Date.parse(a.fim) - Date.parse(a.inicio)) / 60_000);
    }
    for (let i = 1; i <= 45; i++) {
      const dia = addDias(hoje, -i);
      const exp = def.barbearia.expediente[diaSemana(dia)];
      if (!exp) continue;
      for (const b of d.barbeiros) {
        const fracao = (minutosPor.get(`${b.id}|${dia}`) ?? 0) / (exp[1] - exp[0] - 60);
        assert.ok(fracao >= 0.45 && fracao <= 0.65, `${onde}: ocupação ${fracao} em ${dia}`);
      }
    }
  }
});

test("cerca de 150 clientes na Navalha e 100 no Porto", () => {
  for (const { def, d, onde } of CASOS) {
    const alvo = def.barbearia.slug === "navalha" ? 150 : 100;
    assert.ok(Math.abs(d.clientes.length - alvo) <= 10, `${onde}: ${d.clientes.length}`);
    assert.equal(new Set(d.clientes.map((c) => c.nome)).size, d.clientes.length, onde);
  }
});

test("de hoje em diante, cada cliente aparece no máximo 2 vezes", () => {
  for (const { hoje, d, onde } of CASOS) {
    const vezes = new Map<string, number>();
    for (const a of d.agendamentos.filter((x) => x.status !== "cancelado" && doBanco(x.inicio) >= `${hoje}T00:00`))
      vezes.set(a.cliente_id, (vezes.get(a.cliente_id) ?? 0) + 1);
    assert.ok(Math.max(...vezes.values()) <= 2, `${onde}: ${Math.max(...vezes.values())}`);
  }
});

test("mesma semente, mesma saída; ids não se repetem entre barbearias", () => {
  for (const def of DEMO) assert.deepEqual(gerarDemo(def, "2026-12-14", 1), gerarDemo(def, "2026-12-14", 1));
  const ids = DEMO.flatMap((def) => Object.values(gerarDemo(def, "2026-12-14", 1)).flat().map((l) => l.id));
  assert.equal(new Set(ids).size, ids.length);
});

test("nomes fictícios e WhatsApps no formato 33 9 0000-xxxx", () => {
  const famosos = /neymar|pel[eé] |ronaldo|messi|ronaldinho|thiago silva|lucas moura|gabriel jesus|anitta|silvio santos|ayrton|lula|bolsonaro|rom[aá]rio|paulo guedes|thiago lacerda|pedro sampaio|henrique meireles|eduardo braga|bruno barreto|diego alves|m[aá]rcio rezende/i;
  for (const { d, onde } of CASOS.slice(0, DEMO.length)) {
    assert.equal(new Set(d.clientes.map((c) => c.whatsapp)).size, d.clientes.length, onde);
    for (const c of d.clientes) {
      assert.doesNotMatch(c.nome, famosos);
      assert.match(c.whatsapp, /^3390000\d{4}$/);
    }
  }
});

test("o mimo das automações é um serviço que a barbearia vende", () => {
  for (const { def, d, onde } of CASOS) {
    const esperado = def.barbearia.slug === "porto" ? "sobrancelha grátis" : "pezinho grátis";
    const nosPassos = d.automacoes.flatMap((a) => a.passos).flatMap((p) => ("mimo" in p && p.mimo ? [p.mimo] : []));
    assert.deepEqual([...new Set(nosPassos)], [esperado], onde);
    const enviados = d.mensagens.filter((m) => m.mimo !== null);
    assert.ok(enviados.length > 0, onde);
    for (const m of enviados) assert.equal(m.mimo, esperado, onde);
    if (def.barbearia.slug === "porto") for (const m of d.mensagens) assert.doesNotMatch(m.texto, /pezinho/i, onde);
  }
});

test("cada um dos últimos 6 meses tem retorno de sumido e de aniversário", () => {
  for (const { hoje, d, onde } of CASOS) {
    const tipoDe = new Map(d.automacoes.map((a) => [a.id, a.tipo]));
    const buscam = d.sequencias.filter((s) => ["sumido", "aniversario"].includes(tipoDe.get(s.automacao_id)!));
    const envios = buscam.flatMap((s) =>
      d.mensagens
        .filter((m) => m.sequencia_id === s.id && m.autor === "automacao")
        .map((m) => ({ sequenciaId: s.id, clienteId: s.cliente_id, passo: m.passo!, em: doBanco(m.em), editada: m.editada, comMimo: m.mimo !== null })),
    );
    const ags = d.agendamentos.map((a) => ({ id: a.id, clienteId: a.cliente_id, criadoEm: doBanco(a.criado_em), inicio: doBanco(a.inicio), total: a.total, status: a.status }));
    const rets = retornos(envios, ags, 7);
    for (let n = 0; n <= 5; n++) {
      const mes = addMeses(hoje, -n).slice(0, 7);
      // no dia 1 o mês ainda não tem passado: nada pode ter sido enviado antes de hoje
      if (n === 0 && hoje.endsWith("-01")) continue;
      for (const tipo of ["sumido", "aniversario"]) {
        const doMes = rets.filter((r) => {
          const s = buscam.find((x) => x.id === r.sequenciaId)!;
          // enviado e marcado no mesmo mês: é o que "Este mês" mostra
          return tipoDe.get(s.automacao_id) === tipo && r.em.startsWith(mes) && envios.some((e) => e.sequenciaId === s.id && e.em.startsWith(mes));
        });
        assert.ok(doMes.length >= 1, `${onde}: sem retorno de ${tipo} em ${mes}`);
        assert.ok(doMes.every((r) => r.valor > 0), `${onde}: retorno sem valor em ${mes}`);
      }
    }
  }
});

test("quem foi chamado como sumido estava há pelo menos 21 dias sem vir", () => {
  for (const { d, onde } of CASOS) {
    const sumido = d.automacoes.find((a) => a.tipo === "sumido")!.id;
    for (const s of d.sequencias.filter((x) => x.automacao_id === sumido)) {
      const visitas = d.agendamentos
        .filter((a) => a.cliente_id === s.cliente_id && a.status === "marcado")
        .map((a) => doBanco(a.inicio).slice(0, 10))
        .filter((dia) => dia < s.iniciada_em)
        .sort();
      assert.ok(visitas.length && diasEntre(visitas.at(-1)!, s.iniciada_em) >= 21, `${onde}: ${visitas.at(-1)} / ${s.iniciada_em}`);
    }
  }
});

test("Navalha: planos recuperados em pelo menos 2 meses", () => {
  for (const { d, onde } of CASOS.filter((c) => c.def.barbearia.slug === "navalha")) {
    const meses = new Set(d.sequencias.filter((s) => s.estado === "pago").map((s) => s.encerrada_em!.slice(0, 7)));
    assert.ok(meses.size >= 2, `${onde}: ${[...meses]}`);
  }
});
