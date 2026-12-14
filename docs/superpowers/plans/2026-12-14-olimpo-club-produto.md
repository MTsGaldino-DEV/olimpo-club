# Olimpo Club: plano do produto

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** transformar a demonstração num CRM que barbearias reais usam.

**Architecture:** a coluna `barbearias.demo` separa os dois mundos; tudo que é de demonstração passa a depender dela. O operador age pelo servidor com a chave secreta depois de conferir o papel de admin; o dono continua agindo com a própria sessão, sob RLS.

**Tech Stack:** Next.js 16.5.1 (App Router), React 19, Tailwind 4, lucide-react, Supabase (`@supabase/ssr`), `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-14-olimpo-club-produto-design.md`

## Global Constraints

- Nunca ler, imprimir ou gravar o `.env`. Testes usam só o Supabase local (`tests/db/ajuda.ts`).
- Nunca editar `supabase/migrations/20261214000000_inicial.sql`. Mudança de banco vai em migração nova; aplicar no local com `npx supabase migration up`.
- Não rodar `npm run dev`, `npm start` nem `npm run build` (há um servidor do usuário servindo `.next`). Não acessar o banco da nuvem. Não criar subagentes.
- Ler o guia relevante em `node_modules/next/dist/docs/` antes de usar recurso do Next.
- Nenhuma dependência nova.
- Imports em `lib/` são relativos e com `.ts`.
- Textos de tela em português do Brasil, sem maiúscula no começo de cada palavra. Painel, admin, login e página inicial no tema claro, com foco visível (`--foco`).
- Toda ação de servidor e rota confere quem chama. Entrada do navegador é validada no servidor. Consulta com a chave secreta filtra por barbearia.
- Reaproveitar as classes e padrões das telas existentes.
- Conferência de cada tarefa: `npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run test:db`. Só o aviso antigo de lint em `lib/resultados.ts` é aceito.
- Commit termina com `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

- Sessão de dono chamando ação de admin ou alterando `demo`, `ativa`, `slug`, `dono_id` direto pela API do Supabase: recusado pelo banco ou pelo servidor (tarefas 1 e 2).
- E-mail ou endereço já usado ao criar barbearia: mensagem clara e nenhuma conta órfã (tarefa 2).
- Planilha salva pelo Excel em português (`;`, windows-1252, `(33) 99999-0000`, `05/03/1990`): importa; linha ruim é listada, não derruba o resto (tarefa 5).
- Abrir "Enviar hoje" duas vezes ou clicar duas vezes em enviar: uma sequência, uma mensagem (tarefa 6).
- Cookie de aparelho adulterado ou horário de outra pessoa: recusado (tarefa 7).

---

### Task 1: Separar demonstração de barbearia real

**Files:**
- Create: `supabase/migrations/20261215000000_produto.sql`, `app/suspensa/page.tsx`, `tests/db/produto.test.ts`
- Modify: `lib/servidor/{carregar,painel,demo,automacoes}.ts`, `lib/demo/barbearias.ts`, `lib/tipos.ts`, `app/layout.tsx`, `app/painel/{layout,Menu,acoes-demo}.ts*`, páginas e ações de `app/painel/{conversas,agente,simulador}`, `app/[slug]/{layout,page}.tsx`, `app/api/[slug]/**`, `components/AvisoDemo.tsx`

**Interfaces:**
- Consumes: `barbeariaDoDono()`, `carregarBarbearia()`.
- Produces: a barbearia carregada ganha `demo: boolean` e `ativa: boolean`. Banco: `barbearias.demo`, `ativa`, `criado_em`.

**Regras:**
- Migração: colunas `demo boolean not null default false`, `ativa boolean not null default true`, `criado_em timestamptz not null default now()`; `demo = true` para `navalha` e `porto`; `check (demo or deslocamento_dias = 0)`; o check de `slug` passa a proibir também `admin` e `suspensa`; `revoke update on barbearias from authenticated` e `grant update` só em `nome, cidade, endereco, cor, logo_svg, links, expediente, agente, retorno_dias, deslocamento_dias`; `minha_barbearia()` e a política `dono_altera` exigem `ativa`.
- `DefBarbearia.barbearia.demo = true`. O reinício não regrava `slug`, `nota`, `avaliacoes` nem `demo`.
- `barbeariaDoDono`: sem sessão vai para `/login`; claim `app_metadata.papel === "admin"` vai para `/admin`; sem barbearia vai para `/login?erro=sem-barbearia`; inativa vai para `/suspensa` (texto "Seu acesso está suspenso. Fale com a gente.", botão sair).
- Só com `demo`: aviso de demonstração (sai do layout raiz), `BarraDemo`, itens "Conversas" e "Simulador". Sem `demo`: `/painel/conversas`, `/painel/agente`, `/painel/simulador` redirecionam para `/painel` e as ações deles e de demo recusam no servidor.
- Sem `demo`, sem sobra de 1,5rem onde ficava o aviso.
- Link nas mensagens: com `demo`, como hoje; sem `demo`, `${SITE_URL ?? "http://localhost:3000"}/<slug>`.
- Barbearia inativa: área pública mostra "Agendamento indisponível no momento." e as rotas respondem 404.
- Título do layout raiz: "Olimpo Club".

- [ ] **Step 1: Testes que falham** em `tests/db/produto.test.ts`: dono não altera `demo`, `ativa`, `slug`, `dono_id` (erro e valor intacto); dono altera `nome`; dono inativo não lê `clientes` nem `agendamentos` (lista vazia); barbearia real não aceita `deslocamento_dias = 1`; rotas públicas de barbearia inativa respondem 404.
- [ ] **Step 2: Migração e código.**
- [ ] **Step 3: Conferência completa** (os testes da demonstração continuam passando).
- [ ] **Step 4: Commit** `feat: separa barbearia real da demonstração`

### Task 2: Tela do operador

**Files:**
- Create: `lib/nova-barbearia.ts`, `lib/nova-barbearia.test.ts`, `lib/servidor/admin.ts`, `tests/db/admin.test.ts`, `app/admin/{page.tsx,acoes.ts}` (e componentes), `scripts/criar-admin.ts`
- Modify: `proxy.ts` (matcher inclui `/admin/:path*`)

**Interfaces:**
- Consumes: colunas da tarefa 1; `AUTOMACOES` de `lib/demo/barbearias.ts`.
- Produces:
  - `lib/nova-barbearia.ts`: `slugDe(nome: string): string`, `logoDe(nome: string, cor: string): string`, `senhaProvisoria(): string` (12 caracteres, `node:crypto`), `EXPEDIENTE_PADRAO` (terça a sábado, 9h às 19h), `automacoesPadrao()` (os quatro tipos; modo `semi` onde era `automatico`; sem `comoPagar` de exemplo).
  - `lib/servidor/admin.ts` (cliente com chave secreta): `criarBarbearia(db, {nome, slug, email, cidade}): Promise<{ok:true, senha:string} | {ok:false, mensagem:string}>`, `listarBarbearias(db)`, `definirAtiva(db, id, ativa)`, `novaSenha(db, id)`.
  - `exigirAdmin()`: sem claim de admin, `redirect("/login")`.

**Regras:**
- Criar: conta com `email_confirm: true`, barbearia com `demo: false`, expediente padrão, logo gerado e as automações padrão. Se qualquer gravação falhar, apagar o que foi criado (inclusive a conta).
- Recusar: nome vazio; `slug` fora de `^[a-z0-9-]{3,40}$` ou reservado ou em uso; e-mail inválido ou em uso.
- A senha aparece uma vez na tela, com botão copiar; não vai para URL nem log.
- Lista: nome, endereço `/slug`, e-mail do dono, data, situação; ações suspender/reativar (com confirmação) e nova senha (com confirmação). Demonstrações aparecem marcadas e sem essas ações.
- `scripts/criar-admin.ts` segue `scripts/seed.ts` (guarda `--remoto`), exige `ADMIN_EMAIL` e `ADMIN_SENHA` (12+), grava `app_metadata.papel = "admin"` e recusa e-mail que já é dono de barbearia.

- [ ] **Step 1: Testes que falham:** `slugDe("Barbearia São João") === "barbearia-sao-joao"`; `logoDe` contém as iniciais e nunca `<script`; senha com 12 caracteres e diferente a cada chamada; `automacoesPadrao` sem modo `automatico`; criação completa; endereço repetido não deixa conta órfã; e-mail repetido recusado; conta de dono sem papel de admin é barrada por `exigirAdmin`.
- [ ] **Step 2: Implementar.**
- [ ] **Step 3: Conferência completa.**
- [ ] **Step 4: Commit** `feat: tela do operador para criar e suspender barbearias`

### Task 3: Página inicial e login

**Files:**
- Create: `lib/vendas.ts`, `lib/vendas.test.ts`, `app/icon.svg`
- Modify: `app/page.tsx`, `app/login/{page.tsx,acoes.ts}` (componentes novos ao lado)

**Interfaces:**
- Consumes: claim de admin (tarefa 2), `erro=sem-barbearia` (tarefa 1).
- Produces: `linkVendas(numero: string | undefined, texto: string): string | null` (`https://wa.me/55<dígitos>?text=...`; `null` sem número com 10 ou 11 dígitos).

**Regras:**
- Usar a skill `frontend-design` antes de desenhar. Tema claro, marca `--color-brand`, fontes já carregadas, ícones lucide, sem imagem externa. Bonita no celular e no computador; animação respeita `prefers-reduced-motion`.
- Página inicial: chamada principal, o que o sistema faz (agenda online para o cliente, painel da agenda, retorno de cliente sumido com envio pelo próprio WhatsApp, assinantes, números do mês), como começar (fale com a gente, criamos sua conta, divulgue o link), "Ver um exemplo" (`/navalha`), "Entrar" e "Falar com a gente". Sem preço, depoimento, número inventado, envio automático nem agente.
- Login: duas colunas no computador, mostrar/ocultar senha, botão com estado "Entrando…", "Esqueci a senha" (via `linkVendas`, some sem número), sem lista de contas de demonstração.
- Erros: `?erro=1` "E-mail ou senha incorretos"; `?erro=sem-barbearia` "Sua conta ainda não tem barbearia. Fale com a gente." com botão sair.
- `entrar` manda admin para `/admin` e os demais para `/painel`.

- [ ] **Step 1: Teste que falha:** `linkVendas("33999990000","Olá")` começa com `https://wa.me/5533999990000?text=`; `linkVendas(undefined,"x") === null`; `linkVendas("123","x") === null`.
- [ ] **Step 2: Implementar.**
- [ ] **Step 3: Conferência completa.**
- [ ] **Step 4: Commit** `feat: página inicial e login novos`

### Task 4: Barbearia vazia vira barbearia configurada

**Files:**
- Create: componentes em `app/painel/ajustes/` (dados e senha), `app/painel/PrimeirosPassos.tsx`
- Modify: `lib/servidor/painel-ajustes.ts`, `app/painel/ajustes/{page.tsx,acoes.ts}`, `app/painel/page.tsx`, `app/[slug]/page.tsx`, `app/[slug]/agendar/page.tsx`, `tests/db/painel-ajustes.test.ts`

**Interfaces:**
- Consumes: `logoDe` (tarefa 2).
- Produces: `gravarDados(db, barbeariaId, {nome, cidade, endereco, cor, instagram, mapa}): Promise<Resposta>` (o tipo de resposta que o arquivo já usa).

**Regras:**
- Dados: nome obrigatório (até 60), cor `^#[0-9a-f]{6}$`, links vazios ou `https://`. Gravar regenera o logo. O endereço `/slug` não é editável. Em demonstração, salvar também vale (o reinício desfaz).
- Trocar senha: senha atual conferida, nova com 8+ e confirmada.
- "Primeiros passos" na Agenda quando a barbearia real não tem barbeiro ativo ou serviço ativo: dados, barbeiros, serviços, expediente, copiar o link.
- Área pública sem barbeiro ou serviço ativo: sem botão "Agendar horário", texto "A agenda online ainda está sendo preparada."; `/agendar` redireciona para a página da barbearia.
- A nota só aparece com `avaliacoes > 0`.

- [ ] **Step 1: Testes que falham:** `gravarDados` recusa cor `red` e link `javascript:alert(1)`; grava e o logo passa a ter a cor nova; não muda o `slug`.
- [ ] **Step 2: Implementar.**
- [ ] **Step 3: Conferência completa.**
- [ ] **Step 4: Commit** `feat: dados da barbearia, troca de senha e primeiros passos`

### Task 5: Cadastro de clientes

**Files:**
- Create: `lib/importar.ts`, `lib/importar.test.ts`, `lib/servidor/painel-cadastro.ts`, `tests/db/painel-cadastro.test.ts`, `app/painel/cadastro/**`
- Modify: `app/painel/Menu.tsx` ("Clientes" aponta para `/painel/cadastro`; `/painel/clientes` passa a se chamar "Retorno")

**Interfaces:**
- Consumes: `barbeariaDoDono`, `ritmo` de `lib/ritmo.ts`.
- Produces:
  - `decodificar(bytes: Uint8Array): string` (UTF-8, senão windows-1252).
  - `lerClientes(texto: string): {validos: {nome:string, whatsapp:string, nascimento:string|null}[], invalidos: {linha:number, motivo:string}[]}`.
  - `listarClientes(db, barbeariaId, {busca, pagina})` (50 por página, busca por nome ou número), `fichaCliente(db, barbearia, id)`, `gravarCliente`, `excluirCliente`, `importarClientes(db, barbeariaId, texto): Promise<{novos:number, jaExistiam:number, invalidos:...}>`.

**Regras:**
- CSV: separador `;` ou `,`; aspas; cabeçalho opcional com as colunas nome, whatsapp (ou telefone/celular), nascimento; aceita `+55` e pontuação; data `dd/mm/aaaa` ou `aaaa-mm-dd`; número repetido no arquivo entra uma vez; até 5000 linhas e 1 MB.
- Número que já existe não é sobrescrito.
- Ficha: dados editáveis, próximo horário, histórico, total gasto, última visita, ritmo, plano, botão "Abrir no WhatsApp", caixinhas "lembretes" e "não chamar" por tipo de automação.
- Excluir pede confirmação dizendo que o histórico vai junto.

- [ ] **Step 1: Testes que falham:** arquivo windows-1252 com `;`, `(33) 99999-0000`, `+55 33 98888-0000` e `05/03/1990`; linha sem número vira inválida com o número da linha; duplicado entra uma vez; importar de novo conta `jaExistiam`; ficha de cliente de outra barbearia devolve vazio.
- [ ] **Step 2: Implementar.**
- [ ] **Step 3: Conferência completa.**
- [ ] **Step 4: Commit** `feat: cadastro de clientes com ficha e importação`

### Task 6: Envio pelo WhatsApp do dono

**Files:**
- Create: `lib/whatsapp.ts`, `lib/whatsapp.test.ts`, `app/painel/enviar/**`, `tests/db/envio.test.ts`
- Modify: `lib/servidor/{automacoes,painel-clientes}.ts`, `app/painel/clientes/{Lateral,Configuracoes}.tsx`, `app/painel/clientes/acoes.ts`, `app/painel/{Menu,layout}.tsx`

**Interfaces:**
- Consumes: `demo` (tarefa 1), `enviarJa`, `pularPasso`, `rodarAutomacoes`.
- Produces: `linkWhatsapp(numero: string, texto?: string): string`; `rodarAutomacoes(db, barbeariaId, {porData?: boolean, enviar?: string})`; `enviarJa` devolve também `link` em barbearia real.

**Regras:**
- Sem `demo`, o motor só grava mensagem da sequência passada em `enviar`; modo `automatico` vale como `semi`; envio programado não sai sozinho.
- Sem `demo`: sem "Agendar envio"; modo automático desabilitado com "Disponível quando o WhatsApp oficial for ligado" e recusado no servidor.
- "Enviar hoje" (`/painel/enviar`, só sem `demo`, com contador no menu): roda o motor ao abrir; lista os passos vencidos de todas as automações, lembretes primeiro e por horário; cada linha mostra cliente, automação, passo, mensagem, "Enviar pelo WhatsApp", "Pular" e "Não chamar mais". Aviso: "Ao abrir o WhatsApp, a mensagem conta como enviada."
- Mensagem com campo sem preencher não abre o WhatsApp e mostra o que falta.
- O clique abre a janela na hora (`window.open("", "_blank")`), depois recebe o link; se a ação recusar, fecha a janela.
- O botão "Enviar agora" da aba de retorno se comporta igual.

- [ ] **Step 1: Testes que falham:** barbearia real com horário amanhã: `rodarAutomacoes` cria a sequência e nenhuma mensagem; `enviarJa` grava uma mensagem e devolve `https://wa.me/55<número>?text=`; segunda chamada não duplica; `programarEnvio` recusado; barbearia de demonstração continua enviando sozinha.
- [ ] **Step 2: Implementar.**
- [ ] **Step 3: Conferência completa.**
- [ ] **Step 4: Commit** `feat: fila de envio pelo WhatsApp para barbearias reais`

### Task 7: Área pública com dados de verdade

**Files:**
- Create: `lib/aparelho.ts`, `lib/aparelho.test.ts`
- Modify: `app/api/[slug]/agendamentos/route.ts`, `app/api/[slug]/agendamentos/[id]/route.ts`, `lib/servidor/agendar.ts`, `app/[slug]/meus-horarios/MeusHorarios.tsx`, `tests/db/rotas.test.ts`

**Interfaces:**
- Produces: `assinar(ids: string[], chave: string): string`, `ler(valor: string | undefined, chave: string): string[]` (HMAC-SHA256, comparação em tempo constante, guarda os 20 mais recentes).

**Regras (só sem `demo`):**
- Marcar grava o id no cookie `oc_<slug>` (`httpOnly`, `sameSite=lax`, `secure` em produção, caminho `/api/<slug>`, 1 ano). A chave vem de `SUPABASE_SECRET_KEY`.
- `GET` devolve só horários cujo id está no cookie. `PATCH` de id fora dele responde 403 "Este horário foi marcado em outro aparelho. Fale com a barbearia." Remarcar mantém o acesso ao horário novo.
- "Meus horários" vazio explica que só aparecem os marcados neste aparelho.
- Origem `cliente`: no máximo 3 horários futuros marcados por número; o quarto responde "Você já tem 3 horários marcados. Cancele um ou fale com a barbearia."

- [ ] **Step 1: Testes que falham:** `ler` de valor adulterado devolve `[]`; sem cookie, `GET` devolve `[]` e `PATCH` 403; com o cookie do agendamento, lista e cancela; quarto horário recusado; demonstração inalterada.
- [ ] **Step 2: Implementar.**
- [ ] **Step 3: Conferência completa.**
- [ ] **Step 4: Commit** `feat: protege os horários dos clientes na área pública`
