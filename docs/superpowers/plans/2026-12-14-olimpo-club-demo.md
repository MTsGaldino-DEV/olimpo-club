# Olimpo Club (demonstração): plano de construção

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir a demonstração do Olimpo Club: área do cliente no celular, painel da barbearia no computador (agenda em tempo real, automações, assinantes, conversas) e simulador de WhatsApp, sobre Supabase de verdade. O agente de IA entra por último, atrás de uma interface própria.

**Architecture:** Next.js 16 (App Router) com Supabase (Postgres, Auth, Realtime). Toda regra de negócio fica em funções puras em `lib/` testadas com `node --test`. O servidor fala com o banco por `lib/servidor/`. O banco garante que não há dois atendimentos sobrepostos (restrição de exclusão) e isola cada barbearia por RLS. O público nunca acessa o banco direto: a área do cliente lê e grava por componentes de servidor e rotas `app/api/` com a chave secreta. O painel usa a sessão do dono (RLS). O "agora" vem de um relógio da demo com deslocamento de dias guardado na barbearia. O simulador funciona com respostas manuais do dono até a Etapa 8, quando o agente entra por `lib/agente/`.

**Tech Stack:** Next.js 16.5.1, React 19.3.1, Tailwind 4.3.3 (`@tailwindcss/turbopack`), lucide-react, `@supabase/supabase-js` e `@supabase/ssr`, Supabase CLI (já instalado, 3.6.0), Docker (para o Supabase local dos testes), Node 24 (`node --test` lendo TypeScript direto).

**Spec:** `docs/superpowers/specs/2026-12-14-olimpo-club-design.md`. Rascunhos de tela aprovados em `c:\APPWEB\blueflame\agenda-barbearia-demo\.superpowers\brainstorm\285-1797213778\content\`: `cliente-fluxo.html` (telas 1 a 7), `painel-v3.html` (seções A, A2, B, C), `painel-v4.html` (D1, D2) e `painel-v5-abas.html` (E1, E2, E3). `painel.html`, `painel-v2.html` e `painel-v5.html` foram substituídos: não usar.

## Global Constraints

- Next.js 16, React 19, Tailwind 4, lucide-react. Antes de escrever código de Next, ler o guia certo em `node_modules/next/dist/docs/` (proxy: `app/getting-started/proxy.md`; rotas: `app/getting-started/route-handlers.md`; ações: `app/getting-started/mutating-data.md`). Não ligar `cacheComponents`.
- `.env` nunca é mostrado, lido em voz alta nem commitado. Para conferir, listar só os nomes das variáveis. Variáveis existentes: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `SUPABASE_DB_PASSWORD`, `ANTHROPIC_API_KEY` (vazia ou provisória: o provedor do agente não está decidido). A Tarefa 10 pede ao usuário para acrescentar `DEMO_SENHA`.
- `SUPABASE_SECRET_KEY`, `SUPABASE_DB_PASSWORD` e a chave do agente só no servidor. Só variáveis `NEXT_PUBLIC_*` podem aparecer em código de cliente.
- Toda tabela tem `barbearia_id` e RLS ligada. O papel anônimo não tem nenhuma política: o público só passa pelo servidor.
- Arquivos de `lib/` (fora de `lib/supabase/`) usam só sintaxe de TypeScript que o Node apaga (nada de `enum`, `namespace` ou propriedades no construtor), importam com caminho relativo e extensão `.ts` (`./horarios.ts`), nunca `@/`, e nunca importam `server-only` nem `next/*`. Funções do servidor recebem o cliente Supabase como parâmetro.
- Datas: no código, texto local de Brasília, `"YYYY-MM-DD"` e `"YYYY-MM-DDTHH:mm"`. No banco, `timestamptz` e `date`. A conversão passa só por `paraBanco`/`doBanco` (`lib/relogio.ts`), com fuso fixo `-03:00`.
- Todo "agora" sai de `agoraDemo(barbearia.deslocamento_dias)`. Nenhum `new Date()` solto em regra de negócio, e nenhum `now()` do Postgres em colunas que as automações leem: `criado_em` e `em` são gravados pela aplicação com o agora da demo.
- Painel: tema claro, só para computador. Abaixo de 1280 px mostra "Abra o painel no computador" (CSS, variante `max-[1279px]:`). Área do cliente: celular, fundo escuro, cor de destaque da barbearia.
- Toda tela mostra o aviso "Demonstração · barbearias e clientes fictícios".
- Mensagens que iniciam conversa usam modelo com campos (`{nome}`), sem IA e sem texto livre. Texto livre só com a janela de 24 horas aberta (o cliente escreveu nas últimas 24 horas).
- Mensagem de horário tomado, exata: `Esse horário acabou de ser ocupado. Escolha outro.`
- Tela e textos em português do Brasil, sem Title Case nos rótulos ("Agendar horário", não "Agendar Horário").
- Quem executa não deixa servidor de desenvolvimento rodando. Confere com `npm test`, `npm run test:db`, `npx tsc --noEmit`, `npm run lint` e `npm run build`. A conferência visual de cada etapa fica com o usuário, pela lista "Conferir na tela" no fim da etapa.
- Fontes: Bricolage Grotesque (títulos) e Inter (texto), por `next/font/google`.
- Cores do painel (dos rascunhos): fundo `#f5f6f8`, cartão `#fff`, linha `#e7e9ee`, texto `#1d2230`, apagado `#7c8394`, marca `#c8902a`, azul `#4f7cf3`, vermelho `#e5484d`. Área do cliente: `#0d0d0f`, `#17171a`, `#222226`, papel `#f4f1ea`, apagado `#8d8a85`, ok `#5fc48a`, destaque `var(--accent)`.

## Review Focus

1. **Servidor em UTC (Vercel) ou outro fuso:** o "agora" e os horários livres continuam em Brasília. Teste em `lib/relogio.test.ts` troca `process.env.TZ` (Tarefa 2).
2. **Pedido público adulterado** (serviço de outra barbearia, combo junto com item dele, horário fora da grade, no passado ou a mais de 60 dias, em cima de bloqueio, cancelar com outro WhatsApp): recusado com mensagem em português, nada gravado. Testes em `tests/db/agendar.test.ts` (Tarefa 9).
3. **WhatsApp digitado de jeitos diferentes** (`+55 (33) 99812-4471` e `33998124471`): é o mesmo cliente, sem cadastro duplicado. Teste em `tests/db/agendar.test.ts` (Tarefa 9).
4. **"Para quando tem horário?"** não é pedido para parar; "PARAR" é. Teste em `lib/mensagens.test.ts` (Tarefa 6).
5. **Dono tentando texto livre fora da janela de 24 horas:** recusado com explicação; modelo continua permitido. Teste em `tests/db/conversas.test.ts` (Tarefa 20).

## Desvios conscientes do desenho

- O anônimo não lê nada do banco, nem o que é público: a área do cliente lê pelo servidor. É mais restrito que o desenho pede e simplifica as regras de acesso.
- O agente devolve a resposta inteira, sem streaming. A resposta aparece no simulador por Realtime. Streaming entra se a espera incomodar na apresentação.
- "Horário de envio" e "só em dia que a barbearia abre" ficam na tela de Configurações, mas o motor não espera o relógio: na demo, cada "Simular próximo dia" envia o que estiver devido e grava `em` com a data do dia às `horarioEnvio`.

---

## Estrutura de arquivos

```
.gitignore  package.json  tsconfig.json  next.config.ts  eslint.config.mjs  proxy.ts
app/
  layout.tsx  globals.css  page.tsx                 raiz: links para as 2 barbearias e para /login
  login/page.tsx  login/acoes.ts
  [slug]/layout.tsx  [slug]/page.tsx                biolink (tema escuro, --accent)
  [slug]/agendar/page.tsx  [slug]/agendar/Fluxo.tsx (+ telas em [slug]/agendar/*.tsx)
  [slug]/meus-horarios/page.tsx  [slug]/meus-horarios/MeusHorarios.tsx
  api/[slug]/cliente/route.ts                       GET ?w=
  api/[slug]/agendamentos/route.ts                  GET ?w=, POST
  api/[slug]/agendamentos/[id]/route.ts             PATCH (cancelar, remarcar)
  painel/layout.tsx  painel/Menu.tsx  painel/BarraDemo.tsx  painel/acoes-demo.ts
  painel/page.tsx  painel/agenda/*.tsx  painel/agenda/acoes.ts
  painel/clientes/page.tsx  painel/clientes/[tipo]/page.tsx  painel/clientes/*.tsx  painel/clientes/acoes.ts
  painel/conversas/page.tsx  painel/conversas/*.tsx  painel/conversas/acoes.ts
  painel/simulador/page.tsx  painel/simulador/Simulador.tsx
  painel/assinantes/page.tsx  painel/assinantes/acoes.ts
  painel/numeros/page.tsx
  painel/ajustes/page.tsx  painel/ajustes/acoes.ts
  painel/agente/page.tsx                            (Etapa 8)
components/AvisoDemo.tsx  components/AoVivo.tsx
lib/                       regras puras, cada uma com seu .test.ts
  tipos.ts relogio.ts horarios.ts servicos.ts plano.ts ritmo.ts sequencia.ts mensagens.ts resultados.ts ics.ts
  teste-dados.ts             serviços de exemplo usados pelos testes
  demo/barbearias.ts demo/gerar.ts
  supabase/servidor.ts supabase/navegador.ts supabase/admin.ts
  servidor/carregar.ts servidor/agendar.ts servidor/painel.ts servidor/automacoes.ts
  servidor/conversas.ts servidor/resultados.ts servidor/demo.ts
  agente/tipos.ts agente/manual.ts agente/index.ts
  agente/modelo.ts agente/rodar.ts agente/ferramentas.ts agente/instrucoes.ts agente/conversar.ts
  agente/modelos/<provedor>.ts                                                     (Etapa 8)
supabase/config.toml  supabase/migrations/20261214000000_inicial.sql
scripts/seed.ts  scripts/supabase-remoto.mjs
tests/db/ajuda.ts  tests/db/*.test.ts
```

---

# Etapa 1: base e regras puras

### Task 1: Repositório e projeto Next

**Files:**
- Create: `.gitignore`, `package.json`, `tsconfig.json`, `next.config.ts`, `eslint.config.mjs`, `app/layout.tsx`, `app/globals.css`, `app/page.tsx`, `components/AvisoDemo.tsx`

**Interfaces:**
- Produces: `AvisoDemo()` (faixa fina "Demonstração · barbearias e clientes fictícios"), scripts `npm test` (`node --test "lib/**/*.test.ts"`) e `npm run test:db` (`node --test --test-concurrency=1 "tests/db/*.test.ts"`).

- [ ] **Step 1: Criar o repositório com `.env` ignorado antes de qualquer `git add`**

Copiar `.gitignore` de `c:\APPWEB\blueflame\agenda-barbearia-demo\.gitignore` e acrescentar `/supabase/.temp/` e `/supabase/.branches/`. A linha `.env*` já cobre `.env`.

```bash
git init
git check-ignore .env
```
Expected: imprime `.env`.

- [ ] **Step 2: Copiar a base da demo antiga**

Copiar de `c:\APPWEB\blueflame\agenda-barbearia-demo\`: `package.json` (trocar `name` para `olimpo-club`, trocar o script `test` e acrescentar `test:db` como acima), `tsconfig.json`, `eslint.config.mjs`, `next.config.ts` (sem `cacheComponents` e sem `partialPrefetching`; manter a regra do `@tailwindcss/turbopack`). Não copiar `app/`, `components/` nem `lib/` inteiros.

```bash
npm install
npm install @supabase/supabase-js @supabase/ssr
```

- [ ] **Step 3: Layout raiz e aviso de demonstração**

`app/layout.tsx`: `lang="pt-BR"`, fontes Bricolage Grotesque (`--font-display`) e Inter (`--font-sans`), `<AvisoDemo />` no topo do `body`. `app/globals.css`: `@import "tailwindcss";` e `@theme inline` com as cores do painel e da área do cliente das Global Constraints (`--color-ink`, `--color-ink-2`, `--color-ink-3`, `--color-paper`, `--color-mute`, `--color-ok`, `--color-accent: var(--accent)`, `--color-bg`, `--color-card`, `--color-line`, `--color-text`, `--color-brand`, `--color-blue`, `--color-red`). `app/page.tsx`: título "Olimpo Club · demonstração", links para `/navalha`, `/porto` e `/login`.

- [ ] **Step 4: Conferir**

Run: `npm run build && npm run lint`
Expected: os dois sem erro.

- [ ] **Step 5: Commit**

```bash
git add .gitignore package.json package-lock.json tsconfig.json next.config.ts eslint.config.mjs app components docs
git status --short   # .env não pode aparecer
git commit -m "chore: base Next.js 16 do Olimpo Club"
```

### Task 2: Relógio da demo e horários livres

**Files:**
- Create: `lib/tipos.ts`, `lib/relogio.ts`, `lib/relogio.test.ts`
- Copy then modify: `lib/horarios.ts`, `lib/horarios.test.ts` (de `c:\APPWEB\blueflame\agenda-barbearia-demo\lib\`)

**Interfaces:**
- Produces, em `lib/tipos.ts`:
  ```ts
  export type Expediente = Record<number, [abre: number, fecha: number] | null>; // minutos desde 0h; 0 = domingo
  export type Ocupado = { barbeiroId: string; inicio: string; min: number };   // inicio local "YYYY-MM-DDTHH:mm"
  export type Barbeiro = { id: string; nome: string; cor: string };
  export type Servico = { id: string; nome: string; tipo: string; preco: number; min: number; itens: string[] | null }; // itens != null: combo
  export type Plano = { id: string; nome: string; preco: number; tipo: "cortes" | "livre"; cortesMes: number | null; servicoIds: string[] };
  export type Assinatura = { id: string; clienteId: string; planoId: string; inicio: string; venceEm: string; situacao: "ativa" | "cancelada" };
  export type TipoAutomacao = "lembrete" | "sumido" | "aniversario" | "plano_vencido";
  export type Modo = "automatico" | "semi" | "manual";
  export type Passo = { nome: string; aposDias: number; modelo: string; mimo: string | null };
  export type PassoLembrete = { nome: string; antesHoras: number; modelo: string };
  ```
- Produces, em `lib/relogio.ts`: `FUSO = "-03:00"`; `agoraDemo(deslocamentoDias: number, real?: Date): string`; `hojeDemo(deslocamentoDias: number, real?: Date): string`; `paraBanco(local: string): string`; `doBanco(iso: string): string`; `diasEntre(de: string, ate: string): number`; `addMeses(dia: string, n: number): string` (dia do mês preso ao último dia do mês).
- Produces, em `lib/horarios.ts` (mantém `PASSO = 30`, `hhmm`, `minutos`, `addDias`, `diaSemana`, `brl`, `limparWhatsapp`; apaga os tipos antigos, `adicionar` e `agoraLocal`):
  - `horariosLivres(exp: Expediente, ocup: Ocupado[], barbeiroId: string, dia: string, min: number, agora: string): string[]` (mesmo corpo, lendo `exp` em vez de `b.expediente`)
  - `folgaApos(exp: Expediente, ocup: Ocupado[], barbeiroId: string, dia: string, hora: string): number` (minutos livres de `hora` até o próximo ocupado ou o fechamento)
  - `proximoLivre(exp: Expediente, ocup: Ocupado[], barbeiroId: string, agora: string, ateDias?: number): { dia: string; hora: string } | null` (padrão 30 dias, duração `PASSO`)
  - `livresQualquerUm(exp: Expediente, ocup: Ocupado[], barbeiroIds: string[], dia: string, min: number, agora: string): { hora: string; barbeiroIds: string[] }[]` (ordem dos horários; barbeiros na ordem recebida)
  - `fracaoLivre(exp: Expediente, ocup: Ocupado[], barbeiroIds: string[], dia: string, agora: string): number` (horários livres de 30 min somados entre os barbeiros, divididos pelo total do expediente; dia fechado ou passado dá 0)

- [ ] **Step 1: Escrever os testes do relógio**

```ts
// lib/relogio.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { agoraDemo, hojeDemo, paraBanco, doBanco, diasEntre, addMeses } from "./relogio.ts";

const real = new Date("2026-12-14T02:30:00Z"); // 13/12 às 23:30 em Brasília

test("agora em Brasília, em qualquer fuso do servidor", () => {
  for (const tz of ["UTC", "Asia/Tokyo", "America/Sao_Paulo"]) {
    process.env.TZ = tz;
    assert.equal(agoraDemo(0, real), "2026-12-13T23:30", tz);
    assert.equal(agoraDemo(1, real), "2026-12-14T23:30", tz);
    assert.equal(hojeDemo(3, real), "2026-12-16", tz);
  }
});

test("banco ida e volta", () => {
  assert.equal(paraBanco("2026-12-15T11:00"), "2026-12-15T11:00:00-03:00");
  assert.equal(doBanco("2026-12-15T14:00:00+00:00"), "2026-12-15T11:00");
  assert.equal(doBanco("2026-12-15T02:00:00.000Z"), "2026-12-14T23:00");
});

test("dias e meses", () => {
  assert.equal(diasEntre("2026-12-01", "2026-12-14"), 13);
  assert.equal(diasEntre("2026-12-14", "2026-12-01"), -13);
  assert.equal(addMeses("2026-01-31", 1), "2026-02-28");
  assert.equal(addMeses("2026-01-31", 2), "2026-03-31");
  assert.equal(addMeses("2026-11-20", 1), "2026-12-20");
});
```

- [ ] **Step 2: Ajustar os testes de horários**

Em `lib/horarios.test.ts`: trocar o objeto `b` por `const exp: Expediente = { 0: null, 1: aberto, ..., 6: aberto }`, o helper `ag` passa a devolver `Ocupado` (`{ barbeiroId, inicio, min }`), as chamadas passam `exp` no lugar de `b`, e o teste "adicionar recusa horário tomado" sai (o banco garante isso, Tarefa 8). Acrescentar:

```ts
test("folga até o próximo ocupado ou o fechamento", () => {
  const ocup = [ag("a", "2026-12-14T09:00")];
  assert.equal(folgaApos(exp, ocup, "a", "2026-12-14", "08:00"), 60);
  assert.equal(folgaApos(exp, ocup, "a", "2026-12-14", "09:30"), 30);
  assert.equal(folgaApos(exp, [], "b", "2026-12-14", "08:00"), 120);
});

test("próximo livre pula o dia fechado", () =>
  assert.deepEqual(proximoLivre(exp, [], "a", "2026-12-12T09:40"), { dia: "2026-12-14", hora: "08:00" }));

test("qualquer um junta os barbeiros", () => {
  const ocup = [ag("a", "2026-12-14T08:00", 120)];
  assert.deepEqual(livresQualquerUm(exp, ocup, ["a", "b"], "2026-12-14", 30, ontem)[0], { hora: "08:00", barbeiroIds: ["b"] });
});

test("fração livre do dia", () => {
  assert.equal(fracaoLivre(exp, [ag("a", "2026-12-14T08:00", 60)], ["a", "b"], "2026-12-14", ontem), 0.75);
  assert.equal(fracaoLivre(exp, [], ["a"], "2026-12-13", ontem), 0);
});
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `npm test`
Expected: FAIL (módulos e funções ainda não existem).

- [ ] **Step 4: Implementar `lib/tipos.ts`, `lib/relogio.ts` e as mudanças em `lib/horarios.ts`**

`agoraDemo`: `new Date(real.getTime() - 3 * 3600_000)` e ler com `getUTC*`, depois `addDias` no dia. Nunca `getHours()`. `doBanco`: mesma ideia a partir de `new Date(iso)`. `diasEntre`: diferença de `Date.UTC` dos dois dias, dividida por 86 400 000.

- [ ] **Step 5: Rodar e ver passar**

Run: `npm test`
Expected: PASS em `relogio` e `horarios`.

- [ ] **Step 6: Commit**

```bash
git add lib
git commit -m "feat: relógio da demo e regra de horários livres"
```

### Task 3: Serviços e combo

**Files:**
- Create: `lib/servicos.ts`, `lib/servicos.test.ts`, `lib/teste-dados.ts`

**Interfaces:**
- Consumes: `Servico` (`lib/tipos.ts`).
- Produces:
  - `alternar(selecionados: string[], id: string, servicos: Servico[]): string[]`: tocar de novo desmarca; marcar combo tira os itens dele; marcar item tira o combo que o contém; o novo vai para o fim.
  - `somar(selecionados: string[], servicos: Servico[]): { min: number; preco: number }`
  - `naoCabe(id: string, selecionados: string[], servicos: Servico[], folga: number): boolean` (soma de `alternar(selecionados, id)` passa da folga)
  - `pedidoValido(selecionados: string[], servicos: Servico[]): boolean` (não vazio, todos existem, sem repetição, sem combo junto com item dele)

- [ ] **Step 1: Escrever os testes**

```ts
// lib/teste-dados.ts
import type { Servico } from "./tipos.ts";

export const S: Servico[] = [
  { id: "corte", nome: "Corte", tipo: "Cabelo", preco: 50, min: 30, itens: null },
  { id: "pezinho", nome: "Pezinho", tipo: "Cabelo", preco: 20, min: 15, itens: null },
  { id: "barba", nome: "Barba", tipo: "Barba e rosto", preco: 45, min: 30, itens: null },
  { id: "barbo", nome: "Barboterapia", tipo: "Barba e rosto", preco: 60, min: 45, itens: null },
  { id: "combo", nome: "Corte + Barba", tipo: "Combo", preco: 90, min: 60, itens: ["corte", "barba"] },
];
```

```ts
// lib/servicos.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { alternar, somar, naoCabe, pedidoValido } from "./servicos.ts";
import { S } from "./teste-dados.ts";

test("combo desmarca os itens dele", () => assert.deepEqual(alternar(["corte", "barba", "pezinho"], "combo", S), ["pezinho", "combo"]));
test("item desmarca o combo que o contém", () => assert.deepEqual(alternar(["combo", "pezinho"], "corte", S), ["pezinho", "corte"]));
test("tocar de novo desmarca", () => assert.deepEqual(alternar(["corte"], "corte", S), []));
test("soma", () => assert.deepEqual(somar(["corte", "barba"], S), { min: 60, preco: 95 }));
test("não cabe no horário", () => {
  assert.equal(naoCabe("barbo", ["corte", "barba"], S, 90), true);
  assert.equal(naoCabe("pezinho", ["corte", "barba"], S, 90), false);
  assert.equal(naoCabe("combo", ["corte"], S, 60), false);
});
test("pedido válido", () => {
  assert.equal(pedidoValido(["combo", "corte"], S), false);
  assert.equal(pedidoValido(["x"], S), false);
  assert.equal(pedidoValido([], S), false);
  assert.equal(pedidoValido(["corte", "corte"], S), false);
  assert.equal(pedidoValido(["combo", "pezinho"], S), true);
});
```

- [ ] **Step 2: Rodar e ver falhar** — Run: `npm test` — Expected: FAIL em `servicos`.
- [ ] **Step 3: Implementar `lib/servicos.ts`**
- [ ] **Step 4: Rodar e ver passar** — Run: `npm test` — Expected: PASS.
- [ ] **Step 5: Commit** — `git add lib && git commit -m "feat: regra de combo e soma de serviços"`

### Task 4: Uso do plano

**Files:**
- Create: `lib/plano.ts`, `lib/plano.test.ts`

**Interfaces:**
- Consumes: `Servico`, `Plano`, `Assinatura`; `addMeses` (`lib/relogio.ts`).
- Produces:
  - `cicloInicio(assinaturaInicio: string, hoje: string): string`: maior `addMeses(inicio, k)` (k ≥ 0, sempre a partir do início original) que não passa de `hoje`.
  - `aplicarPlano(e: { selecionados: string[]; servicos: Servico[]; plano: Plano | null; assinatura: Assinatura | null; usadosNoCiclo: number; hoje: string }): { itens: { servicoId: string; preco: number; incluso: boolean }[]; total: number; usaPlano: boolean; aviso: string | null; uso: string | null }`

Regras: sem plano ou assinatura cancelada, preço normal. `hoje > venceEm`: preço normal e aviso `Plano vencido, fale com a barbearia`. Plano de cortes com `usadosNoCiclo >= cortesMes`: preço normal e aviso `Seu plano já usou {usados} de {cortes}`. Fora isso, combo que contém serviço do plano vira seus itens: os do plano custam 0 (`incluso: true`) e os outros, o preço avulso. Combo sem serviço do plano fica como combo. `uso`: `"{usados+1} de {cortes}"` no plano de cortes, `"incluso"` no à vontade, `null` quando `usaPlano` é falso. Cada agendamento que usa o plano conta 1.

- [ ] **Step 1: Escrever os testes**

```ts
// lib/plano.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { aplicarPlano, cicloInicio } from "./plano.ts";
import { S } from "./teste-dados.ts";
import type { Plano, Assinatura } from "./tipos.ts";

const mensal: Plano = { id: "p", nome: "Mensal", preco: 120, tipo: "cortes", cortesMes: 4, servicoIds: ["corte"] };
const livre: Plano = { ...mensal, tipo: "livre", cortesMes: null };
const ass: Assinatura = { id: "a", clienteId: "c", planoId: "p", inicio: "2026-10-20", venceEm: "2026-12-20", situacao: "ativa" };
const base = { servicos: S, hoje: "2026-12-14" };

test("combo com corte incluso paga só a barba", () => {
  const r = aplicarPlano({ ...base, selecionados: ["combo"], plano: mensal, assinatura: ass, usadosNoCiclo: 1 });
  assert.equal(r.total, 45);
  assert.equal(r.usaPlano, true);
  assert.equal(r.uso, "2 de 4");
  assert.equal(r.aviso, null);
  assert.deepEqual(r.itens, [
    { servicoId: "corte", preco: 0, incluso: true },
    { servicoId: "barba", preco: 45, incluso: false },
  ]);
});
test("cortes acabaram: preço normal com aviso", () => {
  const r = aplicarPlano({ ...base, selecionados: ["combo"], plano: mensal, assinatura: ass, usadosNoCiclo: 4 });
  assert.equal(r.total, 90);
  assert.equal(r.usaPlano, false);
  assert.equal(r.aviso, "Seu plano já usou 4 de 4");
});
test("vencido: preço normal com aviso", () => {
  const r = aplicarPlano({ ...base, selecionados: ["corte"], plano: mensal, assinatura: { ...ass, venceEm: "2026-12-10" }, usadosNoCiclo: 0 });
  assert.equal(r.total, 50);
  assert.equal(r.aviso, "Plano vencido, fale com a barbearia");
});
test("vence hoje ainda está em dia", () =>
  assert.equal(aplicarPlano({ ...base, selecionados: ["corte"], plano: mensal, assinatura: { ...ass, venceEm: "2026-12-14" }, usadosNoCiclo: 0 }).total, 0));
test("à vontade mostra só incluso", () => {
  const r = aplicarPlano({ ...base, selecionados: ["corte"], plano: livre, assinatura: ass, usadosNoCiclo: 30 });
  assert.equal(r.total, 0);
  assert.equal(r.uso, "incluso");
});
test("sem plano e plano cancelado", () => {
  assert.deepEqual(
    aplicarPlano({ ...base, selecionados: ["corte"], plano: null, assinatura: null, usadosNoCiclo: 0 }),
    { itens: [{ servicoId: "corte", preco: 50, incluso: false }], total: 50, usaPlano: false, aviso: null, uso: null },
  );
  assert.equal(aplicarPlano({ ...base, selecionados: ["corte"], plano: mensal, assinatura: { ...ass, situacao: "cancelada" }, usadosNoCiclo: 0 }).total, 50);
});
test("a contagem volta a zero no dia da assinatura", () => {
  assert.equal(cicloInicio("2026-10-20", "2026-12-14"), "2026-11-20");
  assert.equal(cicloInicio("2026-10-20", "2026-12-20"), "2026-12-20");
  assert.equal(cicloInicio("2026-01-31", "2026-03-05"), "2026-02-28");
  assert.equal(cicloInicio("2026-01-31", "2026-03-31"), "2026-03-31");
});
```

- [ ] **Step 2: Rodar e ver falhar** — `npm test` — FAIL em `plano`.
- [ ] **Step 3: Implementar `lib/plano.ts`**
- [ ] **Step 4: Rodar e ver passar** — `npm test` — PASS.
- [ ] **Step 5: Commit** — `git add lib && git commit -m "feat: regra de uso do plano de assinatura"`

### Task 5: Ritmo do cliente e sequência de mensagens

**Files:**
- Create: `lib/ritmo.ts`, `lib/ritmo.test.ts`, `lib/sequencia.ts`, `lib/sequencia.test.ts`

**Interfaces:**
- Consumes: `addDias`, `minutos`; `diasEntre`; `Passo`, `PassoLembrete`.
- Produces, em `lib/ritmo.ts`:
  - `type Ritmo = { intervalo: number | null; limiteDias: number; viraSumidoEm: string | null; faltam: number | null; usaPadrao: boolean }`
  - `ritmo(visitas: string[], cfg: { padraoDias: number; usarRitmo: boolean }, hoje: string): Ritmo` — `visitas` são dias de atendimentos já feitos, em ordem. Com 3 ou mais visitas e `usarRitmo`: `intervalo` = média arredondada dos intervalos, `limiteDias = max(21, ceil(1,5 × intervalo))`. Senão, `limiteDias = padraoDias`. `viraSumidoEm = addDias(últimaVisita, limiteDias)`; `faltam = diasEntre(hoje, viraSumidoEm)`.
  - `ehSumido(r: Ritmo, temHorarioFuturo: boolean, hoje: string): boolean`
  - `textoRitmo(r: Ritmo): string` — `Ritmo: a cada {intervalo} dias · vira sumido no dia {limite} · faltam {n} dias`; com padrão, `Ritmo: padrão de {limite} dias · ...`; `faltam` 0 vira `vira sumido hoje`; negativo vira `sumido há {n} dias`; sem visitas, `Sem visitas ainda`.
- Produces, em `lib/sequencia.ts`:
  - `type EstadoSeq = "na_sequencia" | "respondeu" | "voltou" | "sem_resposta" | "parou" | "pago" | "encerrada"`
  - `type Seq = { estado: EstadoSeq; passoFeito: number; iniciadaEm: string; ultimoEnvio: string | null }`
  - `devido(s: Seq, passos: Passo[], hoje: string, esperaFinalDias: number): { acao: "enviar"; passo: number } | { acao: "encerrar" } | null` — passos numerados a partir de 1; o prazo de cada passo conta do envio anterior (o primeiro, de `iniciadaEm`); com atraso, só o próximo passo sai.
  - `aoEvento(e: EstadoSeq, ev: "agendou" | "respondeu" | "pediu_parar" | "pago" | "cancelou_plano"): EstadoSeq` — só muda a partir de `na_sequencia`, e de `respondeu` para `voltou`.
  - `podeIniciar(ultima: { estado: EstadoSeq; encerradaEm: string | null } | null, hoje: string, pausaDias: number, pediuParar: boolean): boolean` — pausa conta depois de `sem_resposta` e `respondeu`.
  - `lembreteDevido(passoFeito: number, inicio: string, agora: string, passos: PassoLembrete[]): number | null` — o último passo cuja hora já chegou e que ainda não foi feito; nada depois do início do atendimento.

- [ ] **Step 1: Escrever os testes do ritmo**

```ts
// lib/ritmo.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { ritmo, ehSumido, textoRitmo } from "./ritmo.ts";

const cfg = { padraoDias: 30, usarRitmo: true };
const a21 = ["2026-09-16", "2026-10-07", "2026-10-28", "2026-11-18"];

test("ritmo de 21 dias", () => {
  const r = ritmo(a21, cfg, "2026-12-14");
  assert.deepEqual(r, { intervalo: 21, limiteDias: 32, viraSumidoEm: "2026-12-20", faltam: 6, usaPadrao: false });
  assert.equal(textoRitmo(r), "Ritmo: a cada 21 dias · vira sumido no dia 32 · faltam 6 dias");
  assert.equal(textoRitmo(ritmo(a21, cfg, "2026-12-23")), "Ritmo: a cada 21 dias · vira sumido no dia 32 · sumido há 3 dias");
});
test("menos de 3 visitas usa o padrão", () => {
  const r = ritmo(["2026-11-01", "2026-11-20"], cfg, "2026-12-14");
  assert.equal(r.usaPadrao, true);
  assert.equal(r.limiteDias, 30);
  assert.equal(r.viraSumidoEm, "2026-12-20");
});
test("mínimo de 21 dias", () => assert.equal(ritmo(["2026-11-20", "2026-11-30", "2026-12-10"], cfg, "2026-12-14").limiteDias, 21));
test("ritmo desligado usa o número fixo", () => assert.equal(ritmo(a21, { padraoDias: 30, usarRitmo: false }, "2026-12-14").limiteDias, 30));
test("sem visitas", () =>
  assert.deepEqual(ritmo([], cfg, "2026-12-14"), { intervalo: null, limiteDias: 30, viraSumidoEm: null, faltam: null, usaPadrao: true }));
test("vira sumido só sem horário marcado", () => {
  const r = ritmo(a21, cfg, "2026-12-20");
  assert.equal(ehSumido(r, false, "2026-12-20"), true);
  assert.equal(ehSumido(r, true, "2026-12-20"), false);
  assert.equal(ehSumido(r, false, "2026-12-19"), false);
});
```

- [ ] **Step 2: Escrever os testes da sequência**

```ts
// lib/sequencia.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { devido, aoEvento, podeIniciar, lembreteDevido, type Seq } from "./sequencia.ts";
import type { Passo, PassoLembrete } from "./tipos.ts";

const p = (nome: string, aposDias: number, mimo: string | null = null): Passo => ({ nome, aposDias, modelo: "", mimo });
const sumido = [p("Saudade", 0), p("Horário na mão", 3), p("Última chamada", 7, "pezinho grátis")];
const s0: Seq = { estado: "na_sequencia", passoFeito: 0, iniciadaEm: "2026-12-01", ultimoEnvio: null };

test("dia 0, +3, +7 e encerra sem resposta 7 dias depois", () => {
  assert.deepEqual(devido(s0, sumido, "2026-12-01", 7), { acao: "enviar", passo: 1 });
  const s1 = { ...s0, passoFeito: 1, ultimoEnvio: "2026-12-01" };
  assert.equal(devido(s1, sumido, "2026-12-03", 7), null);
  assert.deepEqual(devido(s1, sumido, "2026-12-04", 7), { acao: "enviar", passo: 2 });
  const s2 = { ...s1, passoFeito: 2, ultimoEnvio: "2026-12-04" };
  assert.equal(devido(s2, sumido, "2026-12-10", 7), null);
  assert.deepEqual(devido(s2, sumido, "2026-12-11", 7), { acao: "enviar", passo: 3 });
  const s3 = { ...s2, passoFeito: 3, ultimoEnvio: "2026-12-11" };
  assert.equal(devido(s3, sumido, "2026-12-17", 7), null);
  assert.deepEqual(devido(s3, sumido, "2026-12-18", 7), { acao: "encerrar" });
});
test("com atraso, só o próximo passo", () => assert.deepEqual(devido(s0, sumido, "2026-12-30", 7), { acao: "enviar", passo: 1 }));
test("fora da sequência não faz nada", () => assert.equal(devido({ ...s0, estado: "respondeu" }, sumido, "2026-12-30", 7), null));
test("eventos param a sequência", () => {
  assert.equal(aoEvento("na_sequencia", "agendou"), "voltou");
  assert.equal(aoEvento("respondeu", "agendou"), "voltou");
  assert.equal(aoEvento("na_sequencia", "respondeu"), "respondeu");
  assert.equal(aoEvento("na_sequencia", "pediu_parar"), "parou");
  assert.equal(aoEvento("na_sequencia", "pago"), "pago");
  assert.equal(aoEvento("na_sequencia", "cancelou_plano"), "encerrada");
  assert.equal(aoEvento("sem_resposta", "agendou"), "sem_resposta");
});
test("pausa de 60 dias depois de sem resposta", () => {
  const ult = { estado: "sem_resposta" as const, encerradaEm: "2026-12-18" };
  assert.equal(podeIniciar(ult, "2027-02-15", 60, false), false);
  assert.equal(podeIniciar(ult, "2027-02-16", 60, false), true);
  assert.equal(podeIniciar(null, "2026-12-18", 60, true), false);
  assert.equal(podeIniciar({ estado: "na_sequencia", encerradaEm: null }, "2027-06-01", 60, false), false);
  assert.equal(podeIniciar({ estado: "voltou", encerradaEm: "2026-12-05" }, "2026-12-06", 60, false), true);
});
test("lembrete: 1 dia e 2 horas antes, pulando o que passou", () => {
  const passos: PassoLembrete[] = [
    { nome: "1 dia antes", antesHoras: 24, modelo: "" },
    { nome: "2 horas antes", antesHoras: 2, modelo: "" },
  ];
  assert.equal(lembreteDevido(0, "2026-12-15T11:00", "2026-12-14T10:59", passos), null);
  assert.equal(lembreteDevido(0, "2026-12-15T11:00", "2026-12-14T11:00", passos), 1);
  assert.equal(lembreteDevido(1, "2026-12-15T11:00", "2026-12-15T08:59", passos), null);
  assert.equal(lembreteDevido(1, "2026-12-15T11:00", "2026-12-15T09:00", passos), 2);
  assert.equal(lembreteDevido(0, "2026-12-15T11:00", "2026-12-15T09:30", passos), 2);
  assert.equal(lembreteDevido(0, "2026-12-15T11:00", "2026-12-15T11:00", passos), null);
});
```

- [ ] **Step 3: Rodar e ver falhar** — `npm test` — FAIL em `ritmo` e `sequencia`.
- [ ] **Step 4: Implementar `lib/ritmo.ts` e `lib/sequencia.ts`**
- [ ] **Step 5: Rodar e ver passar** — `npm test` — PASS.
- [ ] **Step 6: Commit** — `git add lib && git commit -m "feat: ritmo do cliente e sequência de mensagens"`

### Task 6: Modelos de mensagem, pedido para parar e janela de 24 horas

**Files:**
- Create: `lib/mensagens.ts`, `lib/mensagens.test.ts`, `lib/ics.ts`, `lib/ics.test.ts`

**Interfaces:**
- Consumes: `TipoAutomacao`.
- Produces:
  - `preencher(modelo: string, campos: Record<string, string>): string` — troca `{campo}`; campo desconhecido fica como está.
  - `CAMPOS: Record<TipoAutomacao, string[]>` — lembrete: `nome barbeiro data hora servicos link`; sumido: `nome barbeiro ultimo_servico dias_sem_vir horario_1 horario_2 mimo validade link`; aniversario: `nome barbeiro mimo validade link`; plano_vencido: `nome plano valor vencimento como_pagar link`.
  - `pediuParar(texto: string): boolean` — palavras inteiras `parar`, `pare`, `sair`, `stop`, ou a expressão `não quero mais` / `nao quero mais`, sem diferenciar maiúsculas.
  - `janelaAberta(ultimaDoCliente: string | null, agora: string): boolean` — até 24 horas inclusive.
  - `ics(e: { titulo: string; inicio: string; min: number; local: string }): string` em `lib/ics.ts` — `VCALENDAR` com um `VEVENT`, `DTSTART;TZID=America/Sao_Paulo:20261215T110000` e `DTEND` somando `min`, linhas com `\r\n`.

- [ ] **Step 1: Escrever os testes**

```ts
// lib/mensagens.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { preencher, pediuParar, janelaAberta } from "./mensagens.ts";

test("preenche campos e mantém os desconhecidos", () =>
  assert.equal(
    preencher("E aí, {nome}! O {barbeiro} tem {horario_1}. {xyz}", { nome: "Gustavo", barbeiro: "João", horario_1: "qui 10:00" }),
    "E aí, Gustavo! O João tem qui 10:00. {xyz}",
  ));
test("pedido para parar", () => {
  for (const t of ["PARAR", "pare de mandar", "Sair", "stop", "não quero mais receber"]) assert.equal(pediuParar(t), true, t);
  for (const t of ["Para quando tem horário?", "sábado eu paro aí", "parabéns pra mim"]) assert.equal(pediuParar(t), false, t);
  assert.equal(pediuParar("vou sair do trabalho às 18h e passo aí"), true); // limite conhecido da regra por palavra
});
test("janela de 24 horas", () => {
  assert.equal(janelaAberta("2026-12-13T10:00", "2026-12-14T09:59"), true);
  assert.equal(janelaAberta("2026-12-13T10:00", "2026-12-14T10:01"), false);
  assert.equal(janelaAberta(null, "2026-12-14T10:00"), false);
});
```

O caso "vou sair do trabalho" documenta o limite da regra por palavra: conta como pedido para parar. Na demo isso é aceito; no produto real, a palavra exata vem de um botão do modelo do WhatsApp.

```ts
// lib/ics.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { ics } from "./ics.ts";

test("evento com início e fim no fuso de Brasília", () => {
  const t = ics({ titulo: "Corte com Erivelton", inicio: "2026-12-15T11:00", min: 60, local: "Barbearia Navalha" });
  assert.match(t, /DTSTART;TZID=America\/Sao_Paulo:20261215T110000\r\n/);
  assert.match(t, /DTEND;TZID=America\/Sao_Paulo:20261215T120000\r\n/);
  assert.match(t, /SUMMARY:Corte com Erivelton\r\n/);
});
```

- [ ] **Step 2: Rodar e ver falhar** — `npm test` — FAIL.
- [ ] **Step 3: Implementar `lib/mensagens.ts` e `lib/ics.ts`**
- [ ] **Step 4: Rodar e ver passar** — `npm test` — PASS.
- [ ] **Step 5: Commit** — `git add lib && git commit -m "feat: modelos de mensagem, janela de 24h e arquivo de agenda"`

### Task 7: Resultados das automações e números do mês

**Files:**
- Create: `lib/resultados.ts`, `lib/resultados.test.ts`

**Interfaces:**
- Consumes: `addDias`, `diasEntre`.
- Produces:
  ```ts
  export type Envio = { sequenciaId: string; clienteId: string; passo: number; em: string; editada: boolean; comMimo: boolean };
  export type Ag = { id: string; clienteId: string; criadoEm: string; inicio: string; total: number; status: "marcado" | "cancelado" | "faltou" };
  export type Retorno = { sequenciaId: string; clienteId: string; agendamentoId: string; passo: number; dias: number; valor: number; em: string };
  export function retornos(envios: Envio[], ags: Ag[], prazoDias: number): Retorno[];
  export function funil(envios: Envio[], respondidas: string[], rets: Retorno[], ags: Ag[], agora: string): { enviadas: number; responderam: number; agendaram: number; compareceram: number };
  export function porPasso(envios: Envio[], rets: Retorno[]): { passo: number; de: number; voltaram: number }[];
  export function comparar(envios: Envio[], rets: Retorno[]): { editadas: Taxa; padrao: Taxa; comMimo: Taxa; semMimo: Taxa }; // Taxa = { de: number; voltaram: number }
  export function porMes(rets: Retorno[], meses: string[]): number[];
  export function resumo(envios: Envio[], rets: Retorno[]): { mensagens: number; clientesAgendaram: number; faturamento: number; tempoMedioDias: number | null };
  export function numerosDoMes(ags: Ag[], mes: string, agora: string): { faturamento: number; atendimentos: number; ticketMedio: number; faltas: number };
  ```
  Regras: retorno é o primeiro agendamento não cancelado do cliente com `criadoEm` entre um envio da sequência e `envio + prazoDias`; `passo` é o último envio antes dele; `dias` é a parte inteira dos dias desde esse envio. Funil conta sequências: enviadas = sequências com envio; responderam = respondidas ∪ sequências com retorno; agendaram = com retorno; compareceram = retorno com `inicio < agora` e status `marcado`. `comparar` classifica a sequência inteira: editada se algum envio foi editado; com mimo se algum envio levou mimo. `numerosDoMes` conta atendimentos com `inicio` no mês, antes de `agora`, status `marcado`; faltas são status `faltou` no mês.

- [ ] **Step 1: Escrever os testes**

```ts
// lib/resultados.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { retornos, funil, porPasso, comparar, porMes, resumo, numerosDoMes, type Envio, type Ag } from "./resultados.ts";

const e = (sequenciaId: string, clienteId: string, passo: number, em: string, editada = false, comMimo = false): Envio =>
  ({ sequenciaId, clienteId, passo, em, editada, comMimo });
const envios = [
  e("s1", "c1", 1, "2026-12-01T10:00"), e("s1", "c1", 2, "2026-12-04T10:00"), e("s1", "c1", 3, "2026-12-11T10:00", true, true),
  e("s2", "c2", 1, "2026-12-01T10:00", true),
  e("s3", "c3", 1, "2026-11-20T10:00"),
];
const ags: Ag[] = [
  { id: "g1", clienteId: "c1", criadoEm: "2026-12-05T15:00", inicio: "2026-12-08T10:00", total: 90, status: "marcado" },
  { id: "g0", clienteId: "c2", criadoEm: "2026-12-03T09:00", inicio: "2026-12-04T10:00", total: 50, status: "cancelado" },
  { id: "g2", clienteId: "c2", criadoEm: "2026-12-09T09:00", inicio: "2026-12-10T10:00", total: 50, status: "marcado" },
  { id: "g3", clienteId: "c3", criadoEm: "2026-11-26T12:00", inicio: "2026-11-28T10:00", total: 50, status: "faltou" },
];
const rets = retornos(envios, ags, 7);

test("retorno até 7 dias depois de uma mensagem", () =>
  assert.deepEqual(rets, [
    { sequenciaId: "s1", clienteId: "c1", agendamentoId: "g1", passo: 2, dias: 1, valor: 90, em: "2026-12-05T15:00" },
    { sequenciaId: "s3", clienteId: "c3", agendamentoId: "g3", passo: 1, dias: 6, valor: 50, em: "2026-11-26T12:00" },
  ]));
test("funil", () => assert.deepEqual(funil(envios, ["s2"], rets, ags, "2026-12-14T12:00"), { enviadas: 3, responderam: 3, agendaram: 2, compareceram: 1 }));
test("por passo", () => assert.deepEqual(porPasso(envios, rets), [
  { passo: 1, de: 3, voltaram: 1 }, { passo: 2, de: 1, voltaram: 1 }, { passo: 3, de: 1, voltaram: 0 },
]));
test("editadas e mimo", () => assert.deepEqual(comparar(envios, rets), {
  editadas: { de: 2, voltaram: 1 }, padrao: { de: 1, voltaram: 1 }, comMimo: { de: 1, voltaram: 1 }, semMimo: { de: 2, voltaram: 1 },
}));
test("por mês", () => assert.deepEqual(porMes(rets, ["2026-11", "2026-12"]), [50, 90]));
test("resumo", () => assert.deepEqual(resumo(envios, rets), { mensagens: 5, clientesAgendaram: 2, faturamento: 140, tempoMedioDias: 3.5 }));
test("números do mês", () => assert.deepEqual(numerosDoMes(ags, "2026-12", "2026-12-14T12:00"), { faturamento: 140, atendimentos: 2, ticketMedio: 70, faltas: 0 }));
```

- [ ] **Step 2: Rodar e ver falhar** — `npm test` — FAIL.
- [ ] **Step 3: Implementar `lib/resultados.ts`**
- [ ] **Step 4: Rodar e ver passar** — `npm test` — PASS.
- [ ] **Step 5: Commit** — `git add lib && git commit -m "feat: cálculo de retorno, funil e números do mês"`

---

# Etapa 2: banco, acesso e dados de exemplo

### Task 8: Esquema, RLS e a restrição de horário

**Files:**
- Create: `supabase/config.toml` (por `npx supabase init`), `supabase/migrations/20261214000000_inicial.sql`, `tests/db/ajuda.ts`, `tests/db/concorrencia.test.ts`, `tests/db/rls.test.ts`

**Interfaces:**
- Produces: as tabelas abaixo (nomes de coluna em `snake_case`; o código converte para os tipos de `lib/tipos.ts` em `lib/servidor/carregar.ts`, Tarefa 9). Em `tests/db/ajuda.ts`:
  - `local(): { url: string; secret: string; publishable: string }` — lê `npx supabase status -o json` (aceita `SECRET_KEY` ou `SERVICE_ROLE_KEY`, `PUBLISHABLE_KEY` ou `ANON_KEY`); se o Supabase local não estiver de pé, lança `Rode "npx supabase start" antes de "npm run test:db"`.
  - `admin(): SupabaseClient` (chave secreta local)
  - `criarBarbeariaTeste(db: SupabaseClient, o?: { donoId?: string }): Promise<{ barbeariaId: string; slug: string; barbeiroIds: [string, string]; servicoIds: Record<"corte" | "barba" | "combo", string>; limpar(): Promise<void> }>` — aberta todos os dias das 08:00 às 20:00, slug aleatório, `limpar` apaga a barbearia (cascata).

- [ ] **Step 1: Iniciar o Supabase local**

```bash
npx supabase init
npx supabase start
```
Expected: o CLI imprime as URLs locais. Se o Docker não estiver aberto, pedir ao usuário para abrir o Docker Desktop.

- [ ] **Step 2: Escrever os testes de banco**

```ts
// tests/db/concorrencia.test.ts (trecho com as decisões; o resto segue o padrão)
test("dois clientes no mesmo horário: um entra, o outro recebe 23P01", async () => {
  const t = await criarBarbeariaTeste(db);
  const [c1, c2] = await criarClientes(db, t.barbeariaId, ["33911110001", "33911110002"]);
  const linha = (clienteId: string) => ({
    barbearia_id: t.barbeariaId, barbeiro_id: t.barbeiroIds[0], cliente_id: clienteId,
    inicio: "2030-01-07T10:00:00-03:00", fim: "2030-01-07T10:30:00-03:00",
    servico_ids: [t.servicoIds.corte], total: 50, origem: "cliente", criado_em: "2030-01-01T10:00:00-03:00",
  });
  const r = await Promise.all([db.from("agendamentos").insert(linha(c1)), db.from("agendamentos").insert(linha(c2))]);
  const erros = r.map((x) => x.error).filter(Boolean);
  assert.equal(erros.length, 1);
  assert.equal(erros[0]!.code, "23P01");
  await t.limpar();
});
// mais três casos: sobreposição parcial (10:15–10:45) é recusada; outro barbeiro no mesmo horário entra;
// depois de marcar o primeiro como "cancelado", o mesmo horário entra.
```

```ts
// tests/db/rls.test.ts — decisões
// Cria dois usuários (auth.admin.createUser, email_confirm: true) e duas barbearias com dono_id.
// Entra como A com a chave publicável (signInWithPassword).
// 1. select em agendamentos e clientes devolve só linhas de A.
// 2. insert em clientes com barbearia_id de B devolve erro (code "42501").
// 3. cliente anônimo (sem login): select em barbearias, servicos e clientes devolve [] sem erro.
// 4. A consegue update em barbearias.deslocamento_dias da própria barbearia; em B não altera nenhuma linha.
```

`criarClientes` fica em `tests/db/ajuda.ts`.

- [ ] **Step 3: Rodar e ver falhar**

Run: `npm run test:db`
Expected: FAIL (tabelas não existem).

- [ ] **Step 4: Escrever a migração**

```sql
-- supabase/migrations/20261214000000_inicial.sql
create extension if not exists btree_gist;

create table barbearias (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$' and slug not in ('painel','login','api')),
  nome text not null, cidade text not null default '', endereco text not null default '',
  cor text not null, logo_svg text not null default '',
  nota numeric(2,1) not null default 5.0, avaliacoes int not null default 0,
  expediente jsonb not null,                 -- {"0": null, "1": [540, 1140], ...}
  links jsonb not null default '[]',         -- [{"rotulo": "Instagram", "url": "..."}]
  deslocamento_dias int not null default 0,
  retorno_dias int not null default 7,
  agente jsonb not null default '{}',        -- Etapa 9
  dono_id uuid references auth.users on delete set null
);

create table barbeiros (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references barbearias on delete cascade,
  nome text not null, cor text not null, ordem int not null default 0, ativo boolean not null default true
);

create table servicos (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references barbearias on delete cascade,
  nome text not null, tipo text not null, preco numeric(8,2) not null check (preco >= 0),
  min int not null check (min > 0), itens uuid[],           -- não nulo: combo
  ordem int not null default 0, ativo boolean not null default true
);

create table clientes (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references barbearias on delete cascade,
  nome text not null, whatsapp text not null check (whatsapp ~ '^[0-9]{10,11}$'),
  nascimento date, lembretes boolean not null default true,
  nao_chamar text[] not null default '{}',                  -- tipos de automação que o cliente pediu para parar
  criado_em timestamptz not null,
  unique (barbearia_id, whatsapp)
);

create table planos (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references barbearias on delete cascade,
  nome text not null, preco numeric(8,2) not null,
  tipo text not null check (tipo in ('cortes','livre')),
  cortes_mes int check ((tipo = 'cortes') = (cortes_mes is not null)),
  servico_ids uuid[] not null, ativo boolean not null default true
);

create table assinaturas (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references barbearias on delete cascade,
  cliente_id uuid not null references clientes on delete cascade,
  plano_id uuid not null references planos,
  inicio date not null, vence_em date not null,
  situacao text not null default 'ativa' check (situacao in ('ativa','cancelada'))
);
create unique index uma_assinatura_ativa on assinaturas (cliente_id) where situacao = 'ativa';

create table agendamentos (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references barbearias on delete cascade,
  barbeiro_id uuid not null references barbeiros,
  cliente_id uuid not null references clientes on delete cascade,
  inicio timestamptz not null, fim timestamptz not null check (fim > inicio),
  servico_ids uuid[] not null, total numeric(8,2) not null,
  usou_plano boolean not null default false,
  status text not null default 'marcado' check (status in ('marcado','cancelado','faltou')),
  origem text not null check (origem in ('cliente','encaixe','agente','painel')),
  criado_em timestamptz not null,
  constraint sem_sobreposicao exclude using gist (
    barbeiro_id with =, tstzrange(inicio, fim) with &&
  ) where (status <> 'cancelado')
);
create index on agendamentos (barbearia_id, inicio);

create table bloqueios (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references barbearias on delete cascade,
  barbeiro_id uuid references barbeiros on delete cascade,  -- nulo: todos
  inicio timestamptz not null, fim timestamptz not null check (fim > inicio),
  motivo text not null default ''
);

create table automacoes (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references barbearias on delete cascade,
  tipo text not null check (tipo in ('lembrete','sumido','aniversario','plano_vencido')),
  ligada boolean not null default true,
  modo text not null default 'automatico' check (modo in ('automatico','semi','manual')),
  passos jsonb not null,   -- Passo[] (lembrete: PassoLembrete[])
  config jsonb not null default '{}',
  unique (barbearia_id, tipo)
);

create table sequencias (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references barbearias on delete cascade,
  automacao_id uuid not null references automacoes on delete cascade,
  cliente_id uuid not null references clientes on delete cascade,
  referencia_id uuid,      -- lembrete: agendamento; plano_vencido: assinatura
  estado text not null default 'na_sequencia'
    check (estado in ('na_sequencia','respondeu','voltou','sem_resposta','parou','pago','encerrada')),
  passo_feito int not null default 0,
  iniciada_em date not null, ultimo_envio date, encerrada_em date,
  agendamento_id uuid references agendamentos on delete set null,
  rascunho jsonb           -- {passo, texto, mimo, editada, programadoPara|null}
);
create unique index uma_sequencia_ativa on sequencias (automacao_id, cliente_id, coalesce(referencia_id, '00000000-0000-0000-0000-000000000000'))
  where estado = 'na_sequencia';

create table conversas (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references barbearias on delete cascade,
  cliente_id uuid references clientes on delete set null,
  whatsapp text not null,
  estado text not null default 'agente' check (estado in ('agente','precisa_voce','dono','fechada')),
  motivo text, ultima_do_cliente timestamptz,
  unique (barbearia_id, whatsapp)
);

create table mensagens (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references barbearias on delete cascade,
  conversa_id uuid not null references conversas on delete cascade,
  autor text not null check (autor in ('cliente','barbearia','agente','automacao')),
  texto text not null, em timestamptz not null,
  sequencia_id uuid references sequencias on delete set null, passo int,
  editada boolean not null default false, mimo text
);
create unique index um_envio_por_passo on mensagens (sequencia_id, passo) where sequencia_id is not null;

-- acesso: o dono vê só a própria barbearia; o anônimo não tem política nenhuma
create function minha_barbearia() returns uuid language sql stable security definer set search_path = public
  as $$ select id from barbearias where dono_id = auth.uid() $$;

alter table barbearias enable row level security;
create policy dono_le on barbearias for select to authenticated using (dono_id = auth.uid());
create policy dono_altera on barbearias for update to authenticated using (dono_id = auth.uid()) with check (dono_id = auth.uid());

-- repetir para barbeiros, servicos, clientes, planos, assinaturas, agendamentos, bloqueios,
-- automacoes, sequencias, conversas e mensagens:
alter table barbeiros enable row level security;
create policy dono on barbeiros for all to authenticated
  using (barbearia_id = minha_barbearia()) with check (barbearia_id = minha_barbearia());

alter publication supabase_realtime add table agendamentos, conversas, mensagens;
```

- [ ] **Step 5: Aplicar e rodar**

```bash
npx supabase db reset
npm run test:db
```
Expected: PASS em `concorrencia` e `rls`.

- [ ] **Step 6: Commit**

```bash
git add supabase tests
git commit -m "feat: esquema do banco, RLS por barbearia e restrição de horário sobreposto"
```

### Task 9: Clientes Supabase, login, proxy e agendar

**Files:**
- Create: `lib/supabase/servidor.ts`, `lib/supabase/navegador.ts`, `lib/supabase/admin.ts`, `proxy.ts`, `app/login/page.tsx`, `app/login/acoes.ts`, `lib/servidor/carregar.ts`, `lib/servidor/agendar.ts`, `tests/db/agendar.test.ts`
- Modify: `tests/db/concorrencia.test.ts` (acrescentar o teste por `agendar`)

**Interfaces:**
- Consumes: tudo de `lib/` das Tarefas 2 a 5.
- Produces:
  - `criarClienteServidor(): Promise<SupabaseClient>` (sessão por cookies, `@supabase/ssr`, chave publicável), `criarClienteNavegador(): SupabaseClient`, `criarAdmin(): SupabaseClient` (chave secreta; arquivo começa com `import "server-only"`).
  - `proxy.ts`: renova a sessão com `getClaims()` em `/painel/:path*` e redireciona para `/login` sem usuário (modelo do Supabase; ler `node_modules/next/dist/docs/app/getting-started/proxy.md` para o nome da exportação).
  - `app/login/acoes.ts`: `entrar(form: FormData)` (e-mail e senha, `signInWithPassword`, redireciona para `/painel`) e `sair()`.
  - Em `lib/servidor/carregar.ts`:
    - `type BarbeariaDados = { id: string; slug: string; nome: string; cidade: string; endereco: string; cor: string; logoSvg: string; nota: number; avaliacoes: number; expediente: Expediente; links: { rotulo: string; url: string }[]; deslocamentoDias: number; retornoDias: number }`
    - `carregarBarbearia(db, filtro: { slug: string } | { id: string }): Promise<BarbeariaDados | null>`
    - `carregarCatalogo(db, barbeariaId): Promise<{ barbeiros: Barbeiro[]; servicos: Servico[]; planos: Plano[] }>` (só ativos, na `ordem`)
    - `carregarOcupacao(db, barbeariaId, de: string, ate: string, ignorarId?: string): Promise<Ocupado[]>` (agendamentos não cancelados mais bloqueios; bloqueio sem barbeiro vira um `Ocupado` por barbeiro ativo)
    - `acharCliente(db, barbeariaId, whatsapp: string): Promise<{ id: string; nome: string; nascimento: string | null } | null>`
    - `planoDoCliente(db, barbeariaId, clienteId, hoje): Promise<{ plano: Plano | null; assinatura: Assinatura | null; usadosNoCiclo: number }>`
  - Em `lib/servidor/agendar.ts`:
    ```ts
    export type PedidoAgendamento = {
      barbeariaId: string;
      barbeiroId: string | "qualquer";
      inicio: string;                         // local "YYYY-MM-DDTHH:mm"
      servicoIds: string[];
      cliente: { whatsapp: string; nome?: string; nascimento?: string; lembretes?: boolean } | { id: string };
      origem: "cliente" | "encaixe" | "agente" | "painel";
      foraDaGrade?: boolean;                  // só encaixe do dono
    };
    export type Resultado =
      | { ok: true; agendamento: { id: string; barbeiroId: string; inicio: string; min: number; total: number; aviso: string | null; uso: string | null } }
      | { ok: false; erro: "ocupado" | "invalido"; mensagem: string };
    export async function agendar(db: SupabaseClient, p: PedidoAgendamento): Promise<Resultado>;
    export async function remarcar(db: SupabaseClient, p: { barbeariaId: string; agendamentoId: string; whatsapp?: string; inicio: string; barbeiroId?: string }): Promise<Resultado>;
    export async function cancelar(db: SupabaseClient, p: { barbeariaId: string; agendamentoId: string; whatsapp?: string }): Promise<{ ok: boolean; mensagem?: string }>;
    ```
    `agendar`, na ordem: carrega barbearia, catálogo e ocupação do dia; `agora = agoraDemo(deslocamento)`; valida (`pedidoValido`, dia entre hoje e hoje + 60, `inicio > agora`, WhatsApp por `limparWhatsapp`, nome com 2 a 60 caracteres para cliente novo, nascimento válido e no passado quando vier); sem `foraDaGrade`, a hora tem de estar em `horariosLivres(..., somar(...).min, agora)`; com `"qualquer"`, usa o primeiro barbeiro de `livresQualquerUm`; cria ou atualiza o cliente pelo WhatsApp; aplica `aplicarPlano`; insere com `criado_em = paraBanco(agora)`. Erro `23P01` vira `{ erro: "ocupado", mensagem: "Esse horário acabou de ser ocupado. Escolha outro." }`. Depois de inserir, toda sequência `na_sequencia` ou `respondeu` do cliente passa por `aoEvento(..., "agendou")` e guarda `agendamento_id`. `remarcar` e `cancelar` com `whatsapp` exigem que o agendamento seja desse cliente; senão, `Agendamento não encontrado.`

- [ ] **Step 1: Escrever os testes de `agendar`**

```ts
// tests/db/agendar.test.ts — casos e valores esperados (montar com criarBarbeariaTeste; dia = próximo dia útil daqui a 7 dias)
// 1. "+55 (33) 99812-4471" e depois "33998124471": um cliente só (count = 1), dois agendamentos em horários diferentes.
// 2. servicoIds com id de outra barbearia: { ok: false, erro: "invalido" }, nenhum agendamento gravado.
// 3. [combo, corte]: erro "invalido".
// 4. hora 08:15 com origem "cliente": "invalido"; a mesma com origem "encaixe" e foraDaGrade: ok.
// 5. dia de ontem: "invalido"; hoje + 61: "invalido".
// 6. bloqueio do barbeiro 10:00–11:00 e pedido às 10:30: { ok: false, erro: "ocupado" }.
// 7. "qualquer" com o barbeiro 1 ocupado às 10:00: ok, barbeiroId = barbeiro 2.
// 8. assinante (plano de cortes 4 com corte, 1 usado no ciclo) pedindo combo: total 45, uso "2 de 4", usou_plano true.
// 9. cliente com sequência "na_sequencia": depois de agendar, a sequência fica "voltou" com agendamento_id preenchido.
// 10. cancelar com outro WhatsApp: { ok: false, mensagem: "Agendamento não encontrado." }; com o certo, status "cancelado".
// 11. remarcar para um horário tomado: erro "ocupado"; para um livre: inicio novo, mesmo id.
```

E em `tests/db/concorrencia.test.ts`:

```ts
test("agendar(): dois clientes no mesmo horário", async () => {
  const t = await criarBarbeariaTeste(db);
  const pedido = (w: string) => agendar(db, {
    barbeariaId: t.barbeariaId, barbeiroId: t.barbeiroIds[0], inicio: `${diaTeste()}T10:00`,
    servicoIds: [t.servicoIds.corte], cliente: { whatsapp: w, nome: "Cliente teste" }, origem: "cliente",
  });
  const r = await Promise.all([pedido("33911110001"), pedido("33911110002")]);
  assert.equal(r.filter((x) => x.ok).length, 1);
  assert.deepEqual(r.find((x) => !x.ok), { ok: false, erro: "ocupado", mensagem: "Esse horário acabou de ser ocupado. Escolha outro." });
  await t.limpar();
});
```

Este teste só passa se a verificação de horário livre e o `insert` correrem ao mesmo tempo nos dois pedidos: o segundo tem de ser barrado pelo banco, não pela leitura.

- [ ] **Step 2: Rodar e ver falhar** — `npm run test:db` — FAIL (`agendar` não existe).
- [ ] **Step 3: Implementar os clientes Supabase, `proxy.ts`, login, `carregar.ts` e `agendar.ts`**

Tela de login: tema claro, logo do Olimpo Club, e-mail, senha, botão "Entrar", erro "E-mail ou senha incorretos". A tela lista as duas contas da demo (`navalha@demo.olimpo.club`, `porto@demo.olimpo.club`) sem a senha.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm run test:db && npx tsc --noEmit && npm run build`
Expected: PASS e build sem erro.

- [ ] **Step 5: Commit** — `git add . && git status --short && git commit -m "feat: login, proxy e agendamento com validação no servidor"` (conferir no `status` que `.env` não está na lista)

### Task 10: Dados de exemplo e banco na nuvem

**Files:**
- Create: `lib/demo/barbearias.ts`, `lib/demo/gerar.ts`, `lib/demo/gerar.test.ts`, `lib/servidor/demo.ts`, `scripts/seed.ts`, `scripts/supabase-remoto.mjs`

**Interfaces:**
- Consumes: `ritmo`, `ehSumido`, `addDias`, `paraBanco`, os tipos.
- Produces:
  - `DEMO: DefBarbearia[]` em `lib/demo/barbearias.ts`. **Barbearia Navalha** (`navalha`, Centro · Gov. Valadares, cor `#e3b04b`, nota 5,0, 103 avaliações, barbeiros Erivelton, João e Roberty com cores `#f3a44b`, `#5b7ff0`, `#2fb57d`; serviços do rascunho `cliente-fluxo.html`: Corte 30 min R$ 50, Pezinho 15 min R$ 20, Barba 30 min R$ 45, Barboterapia 45 min R$ 60, combo Corte + Barba 60 min R$ 90; planos "Mensal 4 cortes" R$ 120 com Corte e "Clube à vontade" R$ 180 com Corte e Barba; expediente ter a sáb 09:00–19:00, dom e seg fechado). **Barbearia do Porto** (`porto`, cor `#5fb3c9`, 2 barbeiros, 4 serviços e 1 combo, **sem plano**, seg a sáb 08:00–18:00). Logos SVG com as iniciais. Os 4 modelos de automação com os passos e textos de `painel-v5-abas.html` (E1) e do desenho (aniversário: no dia e 5 dias antes do mimo vencer, validade 15 dias; plano vencido: 0, +3, +7; lembrete: 24 h e 2 h). Sumido no modo `semi`, os outros `automatico`; `config` do sumido `{ padraoDias: 30, usarRitmo: true, naoChamarAssinantes: true, pausaDias: 60, horarioEnvio: "10:00" }`.
  - `gerarDemo(def: DefBarbearia, hoje: string, semente: number): LinhasDemo` — devolve linhas prontas para `insert` (ids gerados aqui), com ~40 clientes, 6 meses de visitas, agenda dos próximos 7 dias com 50 a 70% de ocupação, bloqueio de almoço 12:00–13:00 de todos, e histórico de sequências e mensagens para os Resultados não abrirem vazios.
  - `resetarBarbearia(db: SupabaseClient, barbeariaId: string, real?: Date): Promise<void>` em `lib/servidor/demo.ts` — apaga os filhos da barbearia, zera `deslocamento_dias` e insere `gerarDemo` a partir de `hojeDemo(0, real)`.
  - `scripts/seed.ts` (`node --env-file=.env scripts/seed.ts`): exige `DEMO_SENHA` (senão para com `Acrescente DEMO_SENHA ao .env`), cria ou atualiza os usuários `navalha@demo.olimpo.club` e `porto@demo.olimpo.club`, cria as barbearias se faltarem e chama `resetarBarbearia` em cada uma.
  - `scripts/supabase-remoto.mjs`: roda `npx supabase <argumentos>` herdando o ambiente; em `link`, acrescenta `--project-ref` tirado do subdomínio de `NEXT_PUBLIC_SUPABASE_URL`. O CLI lê a senha de `SUPABASE_DB_PASSWORD`.

- [ ] **Step 1: Escrever os testes do gerador**

```ts
// lib/demo/gerar.test.ts — afirmações sobre gerarDemo(DEMO[0], "2026-12-14", 1) e gerarDemo(DEMO[1], "2026-12-14", 1)
// 1. nenhum par de agendamentos não cancelados do mesmo barbeiro se sobrepõe.
// 2. todo agendamento futuro cai dentro do expediente e fora do almoço.
// 3. pelo menos 3 clientes já sumidos hoje (ritmo + ehSumido) e pelo menos 1 que vira sumido amanhã.
// 4. pelo menos 1 cliente com ritmo próprio de 14 a 21 dias, 1 de 28 a 35 dias e 1 com menos de 3 visitas.
// 5. pelo menos 2 aniversariantes nos próximos 7 dias e 1 hoje.
// 6. Navalha: pelo menos 4 assinaturas ativas, 1 vencida (vence_em < hoje) e 1 com os cortes do ciclo esgotados.
// 7. Porto: nenhuma linha em planos nem em assinaturas.
// 8. há sequências passadas nos estados voltou, sem_resposta e respondeu, com mensagens, e pelo menos 1 retorno por retornos(..., 7).
// 9. mesma semente, mesma saída (deepEqual de duas chamadas).
// 10. nenhum cliente com nome de pessoa famosa; WhatsApps no formato 33 9xxxx-xxxx começando por "3390000".
```

- [ ] **Step 2: Rodar e ver falhar** — `npm test` — FAIL.
- [ ] **Step 3: Implementar `barbearias.ts`, `gerar.ts` e `lib/servidor/demo.ts`**

Usar um gerador pseudoaleatório com semente (mulberry32, 6 linhas) para a saída ser repetível.

- [ ] **Step 4: Rodar e ver passar** — `npm test` — PASS.
- [ ] **Step 5: Semear o banco local e conferir**

Pedir ao usuário para acrescentar `DEMO_SENHA=<senha da demo>` ao `.env`. Conferir só o nome:

```bash
grep -oE '^[A-Z_]+=' .env
```
Expected: a lista inclui `DEMO_SENHA=`.

Para o banco local, pôr no ambiente do processo `NEXT_PUBLIC_SUPABASE_URL` e `SUPABASE_SECRET_KEY` locais (de `npx supabase status -o env`, sem gravar em arquivo) e rodar `node --env-file=.env scripts/seed.ts`: no Node, o ambiente tem precedência sobre o arquivo, então só `DEMO_SENHA` vem do `.env`. Expected: termina sem erro e `select count(*) from clientes` no Studio local mostra perto de 80.

- [ ] **Step 6: Levar a migração e os dados para o Supabase na nuvem**

Pedir ao usuário para rodar `npx supabase login` uma vez (interativo). Depois:

```bash
node --env-file=.env scripts/supabase-remoto.mjs link
node --env-file=.env scripts/supabase-remoto.mjs db push
node --env-file=.env scripts/seed.ts
```
Expected: `db push` aplica `20261214000000_inicial.sql`; o seed imprime as duas barbearias criadas.

- [ ] **Step 7: Commit** — `git add lib scripts && git commit -m "feat: dados de exemplo, reinício da demo e seed"`

---

# Etapa 3: área do cliente (celular, fundo escuro)

### Task 11: Biolink da barbearia

**Files:**
- Create: `app/[slug]/layout.tsx`, `app/[slug]/page.tsx`

**Interfaces:**
- Consumes: `criarAdmin`, `carregarBarbearia`, `agoraDemo`.
- Produces: layout com fundo `ink`, largura máxima 440 px centralizada e `style={{ "--accent": barbearia.cor }}`; `notFound()` para slug desconhecido.

- [ ] **Step 1: Implementar a tela 1 de `cliente-fluxo.html`:** logo, nome, cidade, "Garanta sua cadeira", nota e avaliações, "Aberto hoje até 19h" (do expediente e do dia da demo; "Fechado hoje · abre ter às 09h" quando fechado), botão grande "Agendar horário" (`/[slug]/agendar`), "Meus horários" (`/[slug]/meus-horarios`) e os links.
- [ ] **Step 2: Conferir** — `npm run build` — sem erro.
- [ ] **Step 3: Commit** — `git add app && git commit -m "feat: biolink da barbearia"`

### Task 12: Fluxo de agendamento: barbeiro, dia, horário e serviços

**Files:**
- Create: `app/[slug]/agendar/page.tsx`, `app/[slug]/agendar/Fluxo.tsx`, `app/[slug]/agendar/EscolherBarbeiro.tsx`, `app/[slug]/agendar/Calendario.tsx`, `app/[slug]/agendar/Horarios.tsx`, `app/[slug]/agendar/Servicos.tsx`

**Interfaces:**
- Consumes: `carregarCatalogo`, `carregarOcupacao` (de hoje a hoje + 60), `proximoLivre`, `livresQualquerUm`, `horariosLivres`, `fracaoLivre`, `folgaApos`, `alternar`, `somar`, `naoCabe`, `brl`.
- Produces: `Fluxo({ barbearia, barbeiros, servicos, ocupacao, agora, remarcar? }: { ...; remarcar?: { agendamentoId: string; whatsapp: string; servicoIds: string[]; barbeiroId: string } })` — componente de cliente; estado `{ passo, barbeiroId | "qualquer", dia, hora, selecionados }`. A página é componente de servidor que carrega os dados com `criarAdmin()` e passa só o necessário (nada de cliente nem de WhatsApp de outros).

- [ ] **Step 1: Tela 2, barbeiro:** cartões com iniciais na cor do barbeiro, nome sem subtítulo e o próximo horário livre ("hoje 15:30", "amanhã 09:00", "qui 18/12 10:00"); primeiro cartão "Qualquer um · o primeiro livre".
- [ ] **Step 2: Tela 3, calendário do mês:** domingo primeiro; dias passados riscados, fechados apagados, marca "Hoje", barrinha com `fracaoLivre` (cheia = muito livre; "lotado" quando 0 em dia aberto), setas de mês até hoje + 60.
- [ ] **Step 3: Tela 4, horários:** Manhã (antes das 12:00) e Tarde, com `PASSO` de 30 min; "Outro dia" volta ao calendário; com "Qualquer um", a união de `livresQualquerUm`.
- [ ] **Step 4: Tela 5, serviços:** caixinhas por `tipo`, combo em destaque com o preço dos itens riscado (`somar(itens)`); serviço que não cabe fica bloqueado com "não cabe às 11h" (`naoCabe` com `folgaApos`; em "Qualquer um", a maior folga entre os barbeiros livres naquela hora); barra fixa embaixo: "Ter 15/12 às 11:00 · Erivelton", "2 serviços · 1h", "Total R$ 95", botão "Continuar".
- [ ] **Step 5: Conferir** — `npx tsc --noEmit && npm run build` — sem erro.
- [ ] **Step 6: Commit** — `git add app && git commit -m "feat: fluxo de escolha de barbeiro, dia, horário e serviços"`

### Task 13: Cadastro rápido, confirmação e rotas públicas

**Files:**
- Create: `app/api/[slug]/cliente/route.ts`, `app/api/[slug]/agendamentos/route.ts`, `app/[slug]/agendar/Cadastro.tsx`, `app/[slug]/agendar/Confirmado.tsx`
- Modify: `app/[slug]/agendar/Fluxo.tsx`

**Interfaces:**
- Consumes: `agendar`, `acharCliente`, `planoDoCliente`, `aplicarPlano`, `limparWhatsapp`, `ics`.
- Produces:
  - `GET /api/[slug]/cliente?w=` → `{ conhecido: false }` ou `{ conhecido: true; nome: string; temNascimento: boolean; plano: Plano | null; assinatura: Assinatura | null; usadosNoCiclo: number }`. WhatsApp inválido: 400 `{ mensagem: "WhatsApp inválido" }`.
  - `POST /api/[slug]/agendamentos` com `{ barbeiroId, inicio, servicoIds, whatsapp, nome?, nascimento?, lembretes }` → 201 `{ agendamento }`, 409 `{ erro: "ocupado", mensagem }`, 400 `{ erro: "invalido", mensagem }`. Corpo que não é JSON ou com campo de tipo errado: 400 antes de chamar `agendar`. Força `origem: "cliente"` e nunca aceita `foraDaGrade`.

- [ ] **Step 1: Tela 6, cadastro:** WhatsApp primeiro (máscara `(33) 9 9812-4471`); ao completar, consulta a rota; conhecido mostra "Bem-vindo de volta, Lucas" e preenche o resto; novo pede nome e data de nascimento; assinante mostra o aviso verde com `aplicarPlano` ("Plano Mensal ativo · Corte incluso (2 de 4 usados). Você paga só a barba.") ou o aviso de plano vencido/esgotado; caixinha "Quero lembretes no WhatsApp" marcada; o botão diz o que falta ("Falta telefone e nome") até ficar "Confirmar · R$ 45".
- [ ] **Step 2: Resposta 409:** volta para a tela de horários com a mensagem `Esse horário acabou de ser ocupado. Escolha outro.` e chama `router.refresh()` para recarregar a ocupação.
- [ ] **Step 3: Tela 7, confirmado:** "Cadeira garantida", quando, barbeiro, serviços, "A pagar", aviso do plano se houver; "Salvar na agenda do celular" baixa o `.ics` por `Blob`; "Remarcar ou cancelar" leva a `/[slug]/meus-horarios?w=<whatsapp>`.
- [ ] **Step 4: Conferir** — `npx tsc --noEmit && npm run build && npm run test:db` — sem erro.
- [ ] **Step 5: Commit** — `git add app && git commit -m "feat: cadastro rápido e confirmação do agendamento"`

### Task 14: Meus horários

**Files:**
- Create: `app/api/[slug]/agendamentos/[id]/route.ts`, `app/[slug]/meus-horarios/page.tsx`, `app/[slug]/meus-horarios/MeusHorarios.tsx`
- Modify: `app/api/[slug]/agendamentos/route.ts` (GET), `app/[slug]/agendar/page.tsx` (modo remarcar)

**Interfaces:**
- Consumes: `remarcar`, `cancelar`.
- Produces: `GET /api/[slug]/agendamentos?w=` → próximos agendamentos `marcado` do cliente (`{ id, inicio, barbeiro, servicos, total }[]`); `PATCH /api/[slug]/agendamentos/[id]` com `{ w, acao: "cancelar" }` ou `{ w, acao: "remarcar", inicio, barbeiroId? }`. `/[slug]/agendar?remarcar=<id>&w=<whatsapp>` abre o `Fluxo` com barbeiro e serviços do agendamento e, ao confirmar, chama o `PATCH`.

- [ ] **Step 1: Implementar:** campo de WhatsApp (ou vindo de `?w=`), lista com "Remarcar" e "Cancelar" (cancelar pede confirmação na própria tela); lista vazia mostra "Nenhum horário marcado" e "Agendar horário".
- [ ] **Step 2: Conferir** — `npx tsc --noEmit && npm run build` — sem erro.
- [ ] **Step 3: Commit** — `git add app && git commit -m "feat: meus horários com remarcar e cancelar"`

**Conferir na tela (usuário, Etapa 3):** abrir `/navalha` no celular (ou DevTools 390 px), agendar como cliente novo, voltar como o mesmo WhatsApp e ver "Bem-vindo de volta"; agendar como assinante e ver o desconto; remarcar e cancelar.

---

# Etapa 4: painel e agenda

### Task 15: Estrutura do painel e relógio da demo

**Files:**
- Create: `app/painel/layout.tsx`, `app/painel/Menu.tsx`, `app/painel/BarraDemo.tsx`, `app/painel/acoes-demo.ts`, `lib/servidor/painel.ts`

**Interfaces:**
- Consumes: `criarClienteServidor`, `carregarBarbearia`, `resetarBarbearia`, `agoraDemo`.
- Produces:
  - `barbeariaDoDono(): Promise<{ db: SupabaseClient; barbearia: BarbeariaDados; agora: string; temPlano: boolean }>` em `lib/servidor/painel.ts` — redireciona para `/login` sem sessão. Todas as páginas do painel começam por ela.
  - `simularProximoDia(db: SupabaseClient, barbeariaId: string): Promise<void>` em `lib/servidor/demo.ts` — soma 1 em `deslocamento_dias` (a Tarefa 19 acrescenta a chamada às automações).
  - Ações `acaoSimularDia()` e `acaoReiniciar()` em `app/painel/acoes-demo.ts`.

- [ ] **Step 1: Layout:** menu de ícones à esquerda (Agenda, Clientes, Conversas, Simulador, Assinantes só com `temPlano`, Números, Ajustes, Sair) com o rótulo em `title` e `aria-label`; topo com logo e nome da barbearia; `BarraDemo` com "Hoje na demo: seg 14/12" (e "+2 dias" quando houver deslocamento), "Simular próximo dia" e "Reiniciar demonstração" (pede confirmação na própria barra). Abaixo de 1280 px, o conteúdo some e aparece "Abra o painel no computador. Ele foi feito para telas a partir de 1280 px."
- [ ] **Step 2: Conferir** — `npx tsc --noEmit && npm run build` — sem erro.
- [ ] **Step 3: Commit** — `git add app lib && git commit -m "feat: estrutura do painel e relógio da demo"`

### Task 16: Agenda: semana, dia, lista e tempo real

**Files:**
- Create: `app/painel/page.tsx`, `app/painel/agenda/Semana.tsx`, `app/painel/agenda/Dia.tsx`, `app/painel/agenda/Lista.tsx`, `app/painel/agenda/Lateral.tsx`, `app/painel/agenda/Cartao.tsx`, `components/AoVivo.tsx`

**Interfaces:**
- Consumes: `barbeariaDoDono`, `carregarCatalogo`, `doBanco`, `addDias`, `diaSemana`.
- Produces:
  - URL: `/painel?visao=semana|dia|lista&dia=YYYY-MM-DD&b=<ids separados por vírgula>` (padrão: semana, hoje da demo, todos).
  - `AoVivo({ barbeariaId, tabelas }: { barbeariaId: string; tabelas: ("agendamentos" | "conversas" | "mensagens")[] })` — componente de cliente que assina `postgres_changes` (`event: "*"`, `filter: "barbearia_id=eq.<id>"`) e chama `router.refresh()`; remove o canal ao desmontar.

- [ ] **Step 1: Semana (rascunho A de `painel-v3.html`):** domingo a sábado; dia fechado listrado (`repeating-linear-gradient`); grade de horas do menor abrir ao maior fechar; cada dia dividido em faixas, uma por barbeiro filtrado, na cor dele; cartão com nome, hora e serviço; etiquetas "Encaixe" (`origem = encaixe`), "Plano" (`usou_plano`), "Agente" (`origem = agente`); bloqueios em cinza com o motivo; linha vermelha de "agora" no dia de hoje; topo com "Hoje", setas, intervalo de datas e o seletor **Dia · Semana · Lista** (sem Mês).
- [ ] **Step 2: Dia (A2):** uma coluna por barbeiro.
- [ ] **Step 3: Lista (A2):** horários em ordem, filtros por barbeiro, origem e situação.
- [ ] **Step 4: Lateral:** mini calendário do mês (clicar leva à semana do dia), resumo da semana por barbeiro (contagem), filtro de barbeiros por caixinha (atualiza `b` na URL).
- [ ] **Step 5: Tempo real:** `<AoVivo barbeariaId tabelas={["agendamentos"]} />` na página.
- [ ] **Step 6: Conferir** — `npx tsc --noEmit && npm run build` — sem erro.
- [ ] **Step 7: Commit** — `git add app components && git commit -m "feat: agenda do painel com semana, dia, lista e tempo real"`

### Task 17: Bloquear, encaixar, cancelar e marcar falta

**Files:**
- Create: `app/painel/agenda/acoes.ts`, `app/painel/agenda/Bloquear.tsx`, `app/painel/agenda/Encaixar.tsx`
- Modify: `app/painel/agenda/Cartao.tsx`

**Interfaces:**
- Consumes: `agendar`, `cancelar`, `paraBanco`.
- Produces (ações de servidor, com o cliente da sessão):
  - `bloquear(f: { barbeiroId: string | null; dia: string; de: string; ate: string; motivo: string }): Promise<{ ok: boolean; mensagem?: string }>` (`ate > de`)
  - `buscarClientes(q: string): Promise<{ id: string; nome: string; whatsapp: string }[]>` (nome com `ilike`, ou dígitos no WhatsApp; até 8)
  - `encaixar(f: { clienteId?: string; novo?: { nome: string; whatsapp: string }; barbeiroId: string; inicio: string; servicoIds: string[] }): Promise<Resultado>` → `agendar(..., origem: "encaixe", foraDaGrade: true)`
  - `cancelarNoPainel(id: string)`, `marcarFalta(id: string)` (`status = 'faltou'`, só para horário que já passou)

- [ ] **Step 1: Implementar os dois diálogos e as ações do cartão** (clicar no cartão abre detalhe com cliente, WhatsApp, serviços, total, "Cancelar" e "Marcar falta"). O encaixe aceita qualquer minuto (`<input type="time" step="60">`). Horário tomado mostra `Esse horário acabou de ser ocupado. Escolha outro.`
- [ ] **Step 2: Conferir** — `npx tsc --noEmit && npm run build && npm run test:db` — sem erro.
- [ ] **Step 3: Commit** — `git add app && git commit -m "feat: bloquear horário e encaixar cliente"`

**Conferir na tela (usuário, Etapa 4):** painel aberto no computador como `navalha@demo.olimpo.club`; agendar pelo celular em `/navalha`; o cartão aparece na semana em poucos segundos, sem recarregar. Bloquear 15:00–16:00 de um barbeiro e ver o horário sumir do celular. "Simular próximo dia" muda a data e a linha de agora.

---

# Etapa 5: assinantes

### Task 18: Planos e assinantes

**Files:**
- Create: `app/painel/assinantes/page.tsx`, `app/painel/assinantes/acoes.ts`

**Interfaces:**
- Consumes: `barbeariaDoDono`, `cicloInicio`, `addMeses`, `aoEvento`.
- Produces: ações `salvarPlano(p: Omit<Plano, "id"> & { id?: string })`, `novaAssinatura(f: { clienteId: string; planoId: string; inicio: string })` (`vence_em = addMeses(inicio, 1)`), `marcarPago(assinaturaId: string)` (`vence_em = addMeses(vence_em, 1)` e sequência de plano vencido da assinatura passa por `aoEvento(..., "pago")`), `cancelarAssinatura(assinaturaId: string)` (`situacao = cancelada` e sequência passa por `aoEvento(..., "cancelou_plano")`).

- [ ] **Step 1: Implementar a página** (segue `painel-v3.html` → Assinantes da v2, mesma linguagem visual). Sem plano, redireciona para `/painel`. Planos: nome, preço por mês, tipo (número de cortes ou à vontade), cortes por mês, serviços incluídos. Lista: cliente, plano, uso no mês ("2 de 4" ou "à vontade"), pagamento ("vence 20/12"), situação **Em dia / Vencido / Cancelado**, "Marcar como pago" e "Cancelar". Botão "Nova assinatura" com busca de cliente (`buscarClientes`).
- [ ] **Step 2: Conferir** — `npx tsc --noEmit && npm run build` — sem erro.
- [ ] **Step 3: Commit** — `git add app && git commit -m "feat: planos e assinantes"`

---

# Etapa 6: automações

### Task 19: Motor das automações

**Files:**
- Create: `lib/servidor/automacoes.ts`, `tests/db/automacoes.test.ts`
- Modify: `lib/servidor/demo.ts` (`simularProximoDia` chama `rodarAutomacoes`)

**Interfaces:**
- Consumes: `ritmo`, `ehSumido`, `devido`, `podeIniciar`, `lembreteDevido`, `preencher`, `proximoLivre`, `carregarOcupacao`, `agoraDemo`, `paraBanco`.
- Produces:
  - `rodarAutomacoes(db: SupabaseClient, barbeariaId: string): Promise<{ enviadas: number; paraRevisar: number; encerradas: number }>`
  - `enviarModelo(db: SupabaseClient, p: { barbeariaId: string; sequenciaId: string; clienteId: string; passo: number; texto: string; mimo: string | null; editada: boolean; em: string }): Promise<void>` — acha ou cria a conversa pelo WhatsApp do cliente, insere a mensagem `autor = 'automacao'` e avança `passo_feito` e `ultimo_envio`. O índice `um_envio_por_passo` impede envio repetido: erro `23505` é ignorado.
  - `camposDoCliente(db, barbearia, clienteId, agora): Promise<Record<string, string>>` — `nome` (primeiro nome), `barbeiro` (o mais frequente), `ultimo_servico`, `dias_sem_vir`, `horario_1` e `horario_2` (dois próximos livres desse barbeiro, "qui 10:00"), `link` (`<origem>/<slug>`), e os campos de plano e de agendamento conforme o tipo.

Regras por automação ligada:
- **sumido:** para cada cliente sem sequência ativa: `ehSumido(ritmo(visitas, config), temFuturo, hoje)`, `podeIniciar(última, hoje, pausaDias, nao_chamar inclui "sumido")`, e não é assinante ativo quando `naoChamarAssinantes`. Cria a sequência com `iniciada_em = hoje`.
- **aniversario:** `nascimento` com mês e dia de hoje e `podeIniciar` (pausa 300 dias, para não repetir no ano).
- **plano_vencido:** assinatura ativa com `vence_em <= hoje` e sem sequência ativa com essa `referencia_id`.
- **lembrete:** agendamento `marcado` de cliente com `lembretes`, nas próximas 24 h; uma sequência por agendamento (`referencia_id`); passo por `lembreteDevido`.
- Para cada sequência ativa, `devido(...)` (espera final = `retorno_dias`): `encerrar` vira `sem_resposta` com `encerrada_em = hoje`; `enviar` segue o modo: **automatico** chama `enviarModelo`; **semi** grava `rascunho = { passo, texto, mimo, editada: false, programadoPara: null }` se ainda não houver; **manual** não grava nada.
- Rascunho com `programadoPara <= agora` é enviado.
- `em` das mensagens: `paraBanco(\`${hoje}T${horarioEnvio}\`)` (padrão `"10:00"`).

- [ ] **Step 1: Escrever o teste de ponta a ponta**

```ts
// tests/db/automacoes.test.ts — decisões
// Barbearia de teste com a automação "sumido" em modo automatico, passos 0/+3/+7, e um cliente com 4 visitas
// a cada 21 dias, a última 40 dias antes de hojeDemo(0), sem horário futuro.
// 1. rodarAutomacoes: 1 sequência na_sequencia, 1 mensagem autor "automacao", passo 1.
// 2. simularProximoDia 2 vezes: nada novo. Na 3ª: passo 2, e o texto contém dois horários "dd/mm hh:mm" ou "dia hh:mm".
// 3. mais 7 vezes: passo 3, com o mimo "pezinho grátis" no texto.
// 4. rodar de novo no mesmo dia: continua com 3 mensagens (sem repetição).
// 5. mais 7 vezes: sequência sem_resposta; mais 59 dias: nenhuma sequência nova; no 60º: uma nova começa.
// 6. Modo semi: a sequência nova fica com rascunho e nenhuma mensagem é criada.
// 7. Cliente assinante ativo com naoChamarAssinantes: nunca entra.
// 8. Lembrete: agendamento daqui a 23 h de cliente com lembretes = true gera mensagem do passo 1; com lembretes = false, nada.
```

- [ ] **Step 2: Rodar e ver falhar** — `npm run test:db` — FAIL.
- [ ] **Step 3: Implementar `lib/servidor/automacoes.ts` e ligar em `simularProximoDia`**
- [ ] **Step 4: Rodar e ver passar** — `npm run test:db && npm test` — PASS.
- [ ] **Step 5: Commit** — `git add lib tests && git commit -m "feat: motor das automações com sequência e lembrete"`

### Task 20: Conversas, simulador e a interface do agente

**Files:**
- Create: `lib/agente/tipos.ts`, `lib/agente/manual.ts`, `lib/agente/index.ts`, `lib/servidor/conversas.ts`, `tests/db/conversas.test.ts`, `app/painel/conversas/page.tsx`, `app/painel/conversas/Caixa.tsx`, `app/painel/conversas/Conversa.tsx`, `app/painel/conversas/acoes.ts`, `app/painel/simulador/page.tsx`, `app/painel/simulador/Simulador.tsx`

**Interfaces:**
- Consumes: `pediuParar`, `janelaAberta`, `aoEvento`, `agoraDemo`, `AoVivo`.
- Produces:
  - Em `lib/agente/tipos.ts`:
    ```ts
    export type EntradaAgente = { db: SupabaseClient; barbeariaId: string; conversaId: string; agora: string };
    export interface Agente { responder(e: EntradaAgente): Promise<void> }  // grava a própria resposta ou muda o estado da conversa
    ```
  - `agenteManual: Agente` em `lib/agente/manual.ts` — muda a conversa para `precisa_voce`, `motivo = "Sem agente: responda pelo painel"`. Não grava mensagem.
  - `escolherAgente(): Agente` em `lib/agente/index.ts` — lê `AGENTE_PROVEDOR` (padrão `manual`); valor desconhecido lança erro com o nome recebido. É o único ponto que o resto do sistema importa.
  - Em `lib/servidor/conversas.ts`:
    - `receberMensagem(db, p: { barbeariaId: string; whatsapp: string; texto: string }, agente?: Agente): Promise<{ conversaId: string }>` — acha ou cria a conversa (liga ao cliente pelo WhatsApp, se existir), grava a mensagem `cliente` com `em = agora`, atualiza `ultima_do_cliente`. Sequências ativas do cliente: com `pediuParar`, viram `parou` e o tipo entra em `clientes.nao_chamar`; senão, `respondeu`. Conversa em `dono`, `precisa_voce` ou `fechada` (reabre como `precisa_voce`): não chama o agente. Em `agente`: chama `agente.responder`.
    - `enviarDaBarbearia(db, p: { conversaId: string; texto: string; autor: "barbearia" | "agente" }): Promise<{ ok: true } | { ok: false; mensagem: string }>` — com a janela fechada: `{ ok: false, mensagem: "Fora da janela de 24 horas. No WhatsApp oficial, só dá para mandar um modelo aprovado." }`.
    - `mudarEstado(db, conversaId, estado: "agente" | "precisa_voce" | "dono" | "fechada", motivo?: string)`.

- [ ] **Step 1: Escrever os testes**

```ts
// tests/db/conversas.test.ts — decisões (com agenteManual)
// 1. receberMensagem de número novo cria conversa sem cliente; estado precisa_voce, motivo "Sem agente: responda pelo painel".
// 2. Cliente com sequência de sumido na_sequencia responde "Para quando tem horário?": sequência respondeu, nao_chamar vazio.
// 3. Outro cliente responde "PARAR": sequência parou e nao_chamar = ["sumido"]; rodarAutomacoes depois não cria sequência de sumido para ele.
// 4. enviarDaBarbearia logo depois da mensagem do cliente: ok; a mensagem fica com autor "barbearia".
// 5. Avança 2 dias (simularProximoDia) e enviarDaBarbearia de novo: { ok: false, mensagem: "Fora da janela de 24 horas. No WhatsApp oficial, só dá para mandar um modelo aprovado." }.
// 6. Conversa em "dono": nova mensagem do cliente fica gravada e o estado continua "dono".
```

- [ ] **Step 2: Rodar e ver falhar** — `npm run test:db` — FAIL.
- [ ] **Step 3: Implementar `lib/agente/*` (tipos, manual, index) e `lib/servidor/conversas.ts`**
- [ ] **Step 4: Rodar e ver passar** — `npm run test:db` — PASS.
- [ ] **Step 5: Tela Conversas:** caixa com abas **Conversando** (`agente` e `dono`), **Precisa de você** (`precisa_voce`, com contador vermelho também no menu) e **Fechadas**; conversa com as mensagens (modelo das automações marcado "modelo"), botões "Assumir conversa", "Devolver ao agente" e "Fechar"; campo de resposta desligado com a frase da janela quando ela está fechada. `AoVivo` com `conversas` e `mensagens`.
- [ ] **Step 6: Tela Simulador:** à esquerda, lista de clientes com busca e campo "Número novo"; à direita, um celular no estilo do WhatsApp (sem logo nem marca do WhatsApp) com as mensagens da conversa daquele número: as da barbearia, das automações e do agente à esquerda, as do cliente à direita. Quem apresenta digita como cliente (`receberMensagem` com `escolherAgente()`). `AoVivo` com `mensagens`.
- [ ] **Step 7: Conferir** — `npx tsc --noEmit && npm run build` — sem erro.
- [ ] **Step 8: Commit** — `git add lib app tests && git commit -m "feat: conversas, simulador de WhatsApp e interface do agente"`

### Task 21: Clientes: configurações e lista de cada automação

**Files:**
- Create: `app/painel/clientes/[tipo]/page.tsx`, `app/painel/clientes/Abas.tsx`, `app/painel/clientes/Configuracoes.tsx`, `app/painel/clientes/ListaClientes.tsx`, `app/painel/clientes/Lateral.tsx`, `app/painel/clientes/acoes.ts`

**Interfaces:**
- Consumes: `ritmo`, `textoRitmo`, `preencher`, `CAMPOS`, `enviarModelo`, `camposDoCliente`, `rodarAutomacoes`.
- Produces:
  - URL: `/painel/clientes/[tipo]?aba=clientes|resultados|configuracoes&lista=revisar|sequencia|responderam|voltaram|sem_resposta|pararam&c=<clienteId>&periodo=7d|mes|3m`. `plano_vencido` sem plano: `notFound()`.
  - Ações: `salvarAutomacao(tipo: TipoAutomacao, a: { ligada: boolean; modo: Modo; passos: Passo[] | PassoLembrete[]; config: Record<string, unknown> })`, `salvarRetornoDias(n: number)` (1 a 30), `editarRascunho(sequenciaId: string, r: { texto: string; mimo: string | null })` (marca `editada`), `voltarAoPadrao(sequenciaId: string)`, `enviarAgora(sequenciaId: string)`, `agendarEnvio(sequenciaId: string, quando: string)`, `pular(sequenciaId: string)` (avança `passo_feito` sem mensagem), `rodarAgora()`.

- [ ] **Step 1: Abas** (rascunho C e E1): Visão geral, Lembrete, Chamar sumido, Aniversário e Plano vencido (só com plano); em cada automação, interruptor liga/desliga e as subabas **Clientes · Resultados · Configurações**.
- [ ] **Step 2: Configurações (C e E1):** modo em três cartões com a explicação do rascunho C; passos editáveis (nome, dias depois do anterior, texto com os campos de `CAMPOS[tipo]` como botões que inserem `{campo}`, mimo: nenhum, pezinho grátis, 10% off, outro), "Adicionar passo" e remover; "A sequência para quando" (os três casos de E1); regras do sumido (padrão em dias, usar o ritmo de cada cliente, pausa sem resposta, não chamar assinantes, horário de envio); prazo de retorno da barbearia ("vale para todas as automações"); prévia com um cliente de exemplo; quadro **Como funciona o ritmo**:

  > O ritmo é o intervalo médio entre as visitas do cliente. Ele vira sumido quando passa 1,5 vez esse intervalo sem vir e sem horário marcado, com mínimo de 21 dias.
  > Exemplos: quem vem a cada 14 dias vira sumido no dia 21. Quem vem a cada 21 dias, no dia 32. Quem vem a cada 30 dias, no dia 45.
  > Com menos de 3 visitas, vale o padrão da barbearia (30 dias).

- [ ] **Step 3: Clientes (E2 e B):** abas Para revisar, Na sequência, Responderam, Voltaram, Sem resposta, Pediram para parar, com contagem; colunas Cliente (barbeiro · visitas), Último corte (há N dias), Ritmo (só no sumido, texto curto "a cada 21 dias · faltam 6"), Passo ("2 de 3"), Próximo envio, Mensagem (editada por você / padrão), "Abrir". No modo manual, "Para revisar" vira **Devidos hoje** (calculado, sem ações de envio). Lateral (B): histórico (cliente desde, último corte, ritmo pela `textoRitmo`, barbeiro, gasto total) e a mensagem daquele cliente com mimo, "Voltar ao padrão", "Pular", "Agendar envio" e "Enviar agora"; resposta do cliente com link "Abrir conversa".
- [ ] **Step 4: Conferir** — `npx tsc --noEmit && npm run build` — sem erro.
- [ ] **Step 5: Commit** — `git add app && git commit -m "feat: configurações e lista de clientes das automações"`

### Task 22: Clientes: resultados e visão geral

**Files:**
- Create: `app/painel/clientes/page.tsx`, `app/painel/clientes/Resultados.tsx`, `app/painel/clientes/Grafico.tsx`, `lib/servidor/resultados.ts`

**Interfaces:**
- Consumes: `retornos`, `funil`, `porPasso`, `comparar`, `porMes`, `resumo`, `numerosDoMes`.
- Produces: `dadosResultados(db, barbearia, tipo: TipoAutomacao | null, periodo: "7d" | "mes" | "3m", agora: string): Promise<{ envios: Envio[]; ags: Ag[]; respondidas: string[] }>` (com `tipo = null`, todas as automações).

- [ ] **Step 1: Resultados de cada automação (D2 e E3):** cartões (mensagens ou clientes chamados, voltaram, faturamento que voltou e por cliente, tempo até agendar), funil Enviadas → Responderam → Agendaram → Compareceram com porcentagens, "Voltaram depois de qual mensagem" em barras na mesma escala, editadas × padrão e com × sem mimo, lista de quem voltou. Lembrete troca o foco por faltas no mês e comparecimento. Plano vencido mostra planos recuperados (sequências `pago`) e valor recuperado (preço do plano). Nota fixa: "Agendou = marcou horário até {retorno_dias} dias depois da mensagem."
- [ ] **Step 2: Visão geral (D1):** os mesmos números somando todas, "Faturamento que voltou, por mês" (6 meses, barras em CSS com o valor no `title`), faltas no mês, tabela Automação · Modo · Enviadas · Responderam · Agendaram · Resultado · Faturamento · "Ver". Seletor de período 7 dias · Este mês · 3 meses.
- [ ] **Step 3: Conferir** — `npx tsc --noEmit && npm run build` — sem erro.
- [ ] **Step 4: Commit** — `git add app lib && git commit -m "feat: resultados das automações e visão geral"`

**Conferir na tela (usuário, Etapa 6):** em Clientes › Chamar sumido, ver os sumidos em "Para revisar"; editar a mensagem de um e enviar; passar o sumido para automático e clicar "Simular próximo dia" até o cliente receber as 3 mensagens no Simulador; responder como cliente e ver a conversa em "Precisa de você"; responder pelo painel e ver a resposta no Simulador; marcar um horário para ele e ver "Voltaram" e o faturamento nos Resultados.

---

# Etapa 7: números e ajustes

### Task 23: Números do mês e Ajustes

**Files:**
- Create: `app/painel/numeros/page.tsx`, `app/painel/ajustes/page.tsx`, `app/painel/ajustes/acoes.ts`

**Interfaces:**
- Consumes: `numerosDoMes`, `brl`.
- Produces: ações `salvarServico(s: Omit<Servico, "id"> & { id?: string })` (combo precisa de 2 ou mais itens avulsos), `arquivarServico(id)`, `salvarBarbeiro(b: { id?: string; nome: string; cor: string; ativo: boolean })`, `salvarExpediente(exp: Expediente)` (abrir < fechar, em múltiplos de 30 min).

- [ ] **Step 1: Números:** faturamento, ticket médio e atendimentos do mês da demo, com seletor de mês e uma linha por barbeiro.
- [ ] **Step 2: Ajustes:** serviços e combos (combo mostra a economia em relação aos itens), barbeiros, expediente por dia da semana (aberto/fechado, abre, fecha), link de agendamento (`<origem>/<slug>` com botão "Copiar").
- [ ] **Step 3: Conferir** — `npx tsc --noEmit && npm run build` — sem erro.
- [ ] **Step 4: Commit** — `git add app && git commit -m "feat: números do mês e ajustes da barbearia"`

---

# Etapa 8: o agente (por último, provedor trocável)

O provedor ainda não está decidido. As Tarefas 24 e 25 não dependem dele e podem ser feitas antes da decisão. A Tarefa 26 só começa com o provedor escolhido e a chave no `.env`. Trocar de provedor depois muda só `lib/agente/modelos/<provedor>.ts` e uma linha de `lib/agente/index.ts`.

### Task 24: Ciclo do agente e ferramentas, sem provedor

**Files:**
- Create: `lib/agente/modelo.ts`, `lib/agente/rodar.ts`, `lib/agente/rodar.test.ts`, `lib/agente/ferramentas.ts`, `lib/agente/instrucoes.ts`, `lib/agente/instrucoes.test.ts`, `lib/agente/conversar.ts`, `tests/db/agente.test.ts`

**Interfaces:**
- Consumes: `Agente`, `EntradaAgente`; `agendar`, `remarcar`, `cancelar`; `carregarOcupacao`, `horariosLivres`, `livresQualquerUm`; `ritmo`, `textoRitmo`; `planoDoCliente`; `enviarDaBarbearia`, `mudarEstado`.
- Produces:
  - Em `lib/agente/modelo.ts` (o contrato com qualquer provedor):
    ```ts
    export type DefFerramenta = { nome: string; descricao: string; parametros: Record<string, unknown> }; // JSON Schema de objeto
    export type Chamada = { id: string; nome: string; args: unknown };
    export type MsgModelo =
      | { papel: "cliente"; texto: string }
      | { papel: "agente"; texto: string; chamadas: Chamada[] }
      | { papel: "ferramenta"; id: string; resultado: string };
    export interface Modelo {
      gerar(p: { sistema: string; mensagens: MsgModelo[]; ferramentas: DefFerramenta[] }): Promise<{ texto: string; chamadas: Chamada[] }>;
    }
    ```
  - `type Ferramenta = DefFerramenta & { executar(args: unknown): Promise<string> }`
  - `rodarAgente(modelo: Modelo, sistema: string, historico: MsgModelo[], ferramentas: Ferramenta[], maxVoltas?: number): Promise<{ texto: string; passou: boolean; motivo?: string }>` — padrão 5 voltas; executa as chamadas e devolve os resultados ao modelo até vir só texto. Ferramenta desconhecida ou argumento inválido volta ao modelo como resultado `Erro: ...`. Passar das voltas, erro do modelo ou chamada a `passar_para_barbeiro` devolve `passou: true`.
  - `ferramentas(ctx: { db: SupabaseClient; barbeariaId: string; conversaId: string; clienteId: string | null; whatsapp: string; agora: string }): Ferramenta[]` — `buscar_horarios { dia?: string; barbeiro?: string; servicos?: string[] }` (até 3 horários reais, de hoje até 14 dias), `marcar { barbeiroId: string; inicio: string; servicoIds: string[]; nome?: string }` (`agendar` com `origem: "agente"`; aplica o plano), `remarcar { agendamentoId: string; inicio: string }`, `cancelar { agendamentoId: string }`, `passar_para_barbeiro { motivo: string }`. Os resultados são texto curto em português (ex.: `Marcado: qui 18/12 10:00 com João, Corte + Barba, R$ 45 (plano: 2 de 4).`).
  - `instrucoes(b: BarbeariaDados, cfg: ConfigAgente, cliente: ContextoCliente | null, catalogo): { fixo: string; variavel: string }` — `fixo` (jeito de falar, regras, serviços e preços, o que pode responder) vem primeiro, para cache; `variavel` traz o agora e o cliente (nome, barbeiro de costume, último serviço, `textoRitmo`, plano e uso).
  - `type ConfigAgente = { jeito: string; mimoMaximo: string; podeResponder: { precos: boolean; endereco: boolean; pagamento: boolean }; horario: { de: string; ate: string } }` (em `barbearias.agente`; padrão `{ jeito: "Descontraído e direto, como um barbeiro de bairro", mimoMaximo: "pezinho grátis", podeResponder: { precos: true, endereco: true, pagamento: true }, horario: { de: "08:00", ate: "21:00" } }`).
  - `criarAgente(modelo: Modelo): Agente` em `lib/agente/conversar.ts` — fora do horário configurado, `precisa_voce` com motivo `Fora do horário do agente`; senão monta instruções e histórico (últimas 30 mensagens), chama `rodarAgente`, grava o texto com `enviarDaBarbearia(..., autor: "agente")` e, se `passou`, avisa o cliente ("Vou chamar alguém da barbearia para te responder, só um instante.") e muda para `precisa_voce` com o motivo.

As instruções mandam: objetivo é vender um horário; oferecer 2 ou 3 horários reais vindos de `buscar_horarios`, nunca inventados; marcar direto quando o cliente aceitar; contornar objeção com outro horário, outro barbeiro ou o mimo até `mimoMaximo`; passar para o barbeiro em reclamação, desconto acima do limite, pergunta que não sabe ou pedido de falar com uma pessoa.

- [ ] **Step 1: Escrever os testes com um modelo de mentira**

```ts
// lib/agente/rodar.test.ts — modelo falso que devolve respostas roteirizadas
// 1. Roteiro: chama buscar_horarios → recebe resultado → chama marcar → recebe resultado → responde "Fechado!".
//    Espera: marcar executado 1 vez com os argumentos do roteiro; { texto: "Fechado!", passou: false }.
// 2. Modelo que sempre chama buscar_horarios: para em 5 voltas com { passou: true, motivo: "O agente não chegou a uma resposta" }.
// 3. Modelo que lança erro: { passou: true, motivo: "Erro do modelo" }.
// 4. Chamada a ferramenta inexistente: o modelo recebe "Erro: ferramenta desconhecida xyz" e o ciclo continua.
// 5. Chamada a passar_para_barbeiro { motivo: "Reclamação" }: { passou: true, motivo: "Reclamação" }.
```

```ts
// lib/agente/instrucoes.test.ts
// 1. fixo não contém o nome do cliente nem a data (cache estável entre conversas).
// 2. variavel contém "Ritmo: a cada 21 dias" e "Plano Mensal: 2 de 4" para o assinante de exemplo.
// 3. com podeResponder.precos = false, fixo não lista preços e manda passar a pergunta de preço para o barbeiro.
```

```ts
// tests/db/agente.test.ts — criarAgente(modeloFalso) com o roteiro buscar → marcar
// Cliente sumido com sequência; receberMensagem("tem horário amanhã?") com esse agente:
// agendamento novo com origem "agente"; sequência "voltou"; mensagem com autor "agente"; conversa continua "agente".
```

- [ ] **Step 2: Rodar e ver falhar** — `npm test && npm run test:db` — FAIL.
- [ ] **Step 3: Implementar `modelo.ts`, `rodar.ts`, `ferramentas.ts`, `instrucoes.ts` e `conversar.ts`**
- [ ] **Step 4: Rodar e ver passar** — `npm test && npm run test:db` — PASS.
- [ ] **Step 5: Commit** — `git add lib tests && git commit -m "feat: ciclo do agente e ferramentas, independentes do provedor"`

### Task 25: Configurações e resultados do agente no painel

**Files:**
- Create: `app/painel/agente/page.tsx`, `app/painel/agente/acoes.ts`
- Modify: `app/painel/Menu.tsx`, `app/painel/conversas/page.tsx`

**Interfaces:**
- Consumes: `ConfigAgente`, `resumo`.
- Produces: ação `salvarAgente(cfg: ConfigAgente)`.

- [ ] **Step 1: Implementar:** em Conversas, um link "Configurar agente" leva a `/painel/agente`, com jeito de falar, mimo máximo, o que pode responder (preços, endereço, pagamento) e horário em que atende, mais **Resultados**: horários fechados pelo agente (`origem = agente`) e faturamento no período. Com `AGENTE_PROVEDOR` ausente ou `manual`, aviso no topo: "Agente desligado: as conversas vão para Precisa de você."
- [ ] **Step 2: Conferir** — `npx tsc --noEmit && npm run build` — sem erro.
- [ ] **Step 3: Commit** — `git add app && git commit -m "feat: configurações e resultados do agente"`

### Task 26: Adaptador do provedor escolhido

**Pré-requisito:** o usuário decidiu o provedor e pôs a chave no `.env`. Conferir só os nomes (`grep -oE '^[A-Z_]+=' .env`).

**Files:**
- Create: `lib/agente/modelos/<provedor>.ts`, `lib/agente/modelos/<provedor>.test.ts`
- Modify: `lib/agente/index.ts` (um `case` novo em `escolherAgente`)

**Interfaces:**
- Consumes: `Modelo`, `MsgModelo`, `DefFerramenta`, `criarAgente`.
- Produces: `criarModelo<Provedor>(): Modelo`, que traduz `MsgModelo` e `DefFerramenta` para o formato do provedor e devolve `{ texto, chamadas }`.

Referência, se o provedor for a Anthropic (o que o desenho previa): `npm install @anthropic-ai/sdk`, modelo `claude-sonnet-5-5`, `instrucoes().fixo` como bloco de sistema com `cache_control: { type: "ephemeral" }` e `variavel` como segundo bloco sem cache, `AGENTE_PROVEDOR=claude`. Antes de escrever, carregar a skill `claude-api` para conferir a forma atual das ferramentas e do cache. Com outro provedor, consultar a documentação dele pelo Context7.

- [ ] **Step 1: Teste de tradução, sem rede:** dado um histórico com cliente, agente com 1 chamada e resultado de ferramenta, a função de tradução gera as mensagens no formato do provedor (comparar com um objeto esperado escrito à mão), e uma resposta do provedor com texto e uma chamada vira `{ texto, chamadas: [{ id, nome, args }] }`.
- [ ] **Step 2: Rodar e ver falhar** — `npm test` — FAIL.
- [ ] **Step 3: Implementar o adaptador e o `case` em `escolherAgente`**
- [ ] **Step 4: Rodar e ver passar** — `npm test` — PASS.
- [ ] **Step 5: Teste de fumaça com a chave real (pedir autorização ao usuário, porque cobra por uso):** `node --env-file=.env` num script de uma vez que chama `criarModelo<Provedor>().gerar` com "Oi, tem horário amanhã?" e as definições de ferramenta. Expected: a resposta traz uma chamada a `buscar_horarios`.
- [ ] **Step 6: Commit** — `git add lib package.json package-lock.json && git commit -m "feat: adaptador do provedor do agente"`

### Task 27: Verificação final ("Pronta quando")

**Files:** nenhum novo; corrigir o que falhar na tarefa dona do código.

- [ ] **Step 1: Testes automáticos**

Run: `npm test && npm run test:db && npx tsc --noEmit && npm run lint && npm run build`
Expected: tudo passa. As regras de horários livres, combo, ritmo, sequência e uso do plano estão em `lib/*.test.ts`; os dois clientes no mesmo horário, em `tests/db/concorrencia.test.ts`.

- [ ] **Step 2: Segredos**

```bash
git ls-files | grep -E '(^|/)\.env' ; git log --all --oneline -- .env
grep -rn "SUPABASE_SECRET_KEY\|SUPABASE_DB_PASSWORD\|ANTHROPIC_API_KEY" app components --include=*.tsx
```
Expected: as três buscas não encontram nada (só `lib/supabase/admin.ts`, `lib/agente/modelos/` e `scripts/` usam essas variáveis).

- [ ] **Step 3: Roteiro com o usuário, no banco da nuvem**
  1. Celular em `/navalha` e computador no painel: o agendamento aparece em poucos segundos, sem recarregar.
  2. Dois celulares no mesmo horário e barbeiro: um confirma; o outro vê `Esse horário acabou de ser ocupado. Escolha outro.`
  3. "Simular próximo dia" até um sumido receber as 3 mensagens no Simulador; responder como cliente; o agente oferece horários reais e marca um; o horário aparece na agenda com "Agente" e conta em Clientes › Chamar sumido › Resultados.
  4. "Reiniciar demonstração" volta tudo ao estado inicial na data de hoje.

- [ ] **Step 4: Commit final** — `git add -A && git status --short && git commit -m "chore: verificação final da demonstração"` (só se houver correções; conferir que `.env` não aparece)
