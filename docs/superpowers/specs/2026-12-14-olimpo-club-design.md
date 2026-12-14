# Olimpo Club: desenho da demonstração

Data: 14/12/2026. Situação: aguardando aprovação.

## Intenção

Olimpo Club é um CRM de agendamento para barbearias, para vender a várias barbearias e concorrer com o CashBarber. Esta etapa é uma demonstração para mostrar ao vivo a donos de barbearia. Ela já é a base do produto, não um protótipo descartável.

Na apresentação, o dono deve ver três coisas: um cliente agenda pelo celular e o horário aparece na hora no painel do computador; o sistema traz de volta clientes que sumiram; e um agente conversa com o cliente e fecha um horário sozinho.

Projeto novo em `C:\APPWEB\Olimpo-Club`, separado do biolink da Barbearia Peixoto e da demo antiga (`c:\APPWEB\blueflame\agenda-barbearia-demo`). Da demo antiga, aproveitar só a regra de horários livres e o teste dela (`lib/horarios.ts`, `lib/horarios.test.ts`).

## Objetivos

- Área do cliente bonita, mas simples e rápida para agendar, no celular.
- Painel da barbearia como aplicativo web só para computador, no tema claro.
- Agendamento feito no celular aparece no painel aberto em outro aparelho, sem recarregar.
- Automações de lembrete, cliente sumido e aniversário, com acompanhamento e resultados.
- Agente com inteligência artificial que conversa com o cliente tentando vender um horário e marca na agenda.
- Controle de assinantes, para a barbearia que vende plano mensal.

## Fora desta etapa

- Envio real pelo WhatsApp. As mensagens aparecem num simulador de WhatsApp dentro do sistema.
- Cobrança da assinatura do Olimpo Club e cobrança automática dos planos das barbearias.
- Cadastro de barbearia nova pelo próprio dono. As barbearias da demo são criadas pelos dados de exemplo.
- Versão do painel para celular.

## O que não pode acontecer

- Parecer que há dados reais. Toda tela avisa que é demonstração, e as barbearias e clientes são fictícios.
- Prometer o que o produto real não consegue cumprir com a API oficial do WhatsApp (Meta). As mensagens que iniciam conversa usam modelos com campos, e não texto livre. Texto livre só aparece depois que o cliente responde, dentro da janela de 24 horas, que é onde o agente atua.
- Expor segredos. Chave secreta do Supabase, chave da Anthropic e senha do banco ficam só no servidor e fora do git.
- Um cliente marcar horário em cima de outro, mesmo com duas pessoas agendando ao mesmo tempo.

## Restrições

- Next.js 16, React 19, Tailwind 4 e lucide-react, a mesma base dos outros projetos. Ler os guias em `node_modules/next/dist/docs/` antes de escrever código.
- Supabase: banco Postgres, login e Realtime. O projeto já existe e as credenciais estão em `C:\APPWEB\Olimpo-Club\.env`.
- Agente: API da Anthropic (Claude), chamada só pelo servidor. A chave ainda precisa ser adicionada ao `.env`.
- Todas as tabelas têm `barbearia_id` desde o começo, com regras de acesso por barbearia (RLS), porque o produto terá várias barbearias.

## Abordagens consideradas

- **A. Demo sem servidor:** tudo salvo no navegador e o agente com conversas ensaiadas. É rápida e não exige conta, mas o agendamento feito no celular não aparece no computador, o agente trava fora do roteiro e tudo seria refeito depois.
- **B. Demo com servidor (escolhida):** Supabase e agente de verdade, com o WhatsApp simulado. É convincente ao vivo e serve de base do produto. Exige a conta do Supabase e uma chave da Anthropic, que cobra por uso.
- **C. Produto completo:** WhatsApp oficial, cadastro de barbearias e cobrança. São meses de trabalho e dependem da aprovação da Meta antes de qualquer venda. Fica para depois que a demo convencer.

## Área do cliente

Feita para celular, com fundo escuro. Cada barbearia tem o próprio logo e cor de destaque; o visual é limpo, sem grafite. Não exige senha.

1. **Biolink** (`/<barbearia>`): logo, nome, nota, endereço, horário e links. O botão "Agendar horário" abre o fluxo. Há também "Meus horários", para remarcar ou cancelar.
2. **Barbeiro:** cartões com foto, nome e o próximo horário livre de cada um, mais a opção "Qualquer um". Sem subtítulo nos nomes.
3. **Calendário do mês:** dias passados riscados e dias fechados apagados. Uma barrinha mostra quanto horário livre o dia tem, com a marca de "Hoje" e setas para trocar o mês.
4. **Horários do dia:** separados em Manhã e Tarde, com "Outro dia" para voltar.
5. **Serviços:** caixinhas agrupadas por tipo, com preço, duração e o combo em destaque. Serviço que não cabe no horário escolhido aparece como "não cabe às 11h" e fica bloqueado. Uma barra fixa embaixo mostra quando, com quem, quantos serviços, a duração e o total.
   - **Combo e itens avulsos não se misturam.** Marcar o combo desmarca os serviços que ele contém; marcar um desses serviços desmarca o combo.
6. **Cadastro rápido:** WhatsApp primeiro.
   - Se o número já é conhecido, aparece "Bem-vindo de volta, <nome>" e o resto vem preenchido.
   - Se não, pede o nome e a data de nascimento. A data alimenta a automação de aniversário.
   - Caixinha "Quero lembretes no WhatsApp", marcada por padrão.
   - O assinante é reconhecido pelo número. Os serviços do plano aparecem como "incluso" e o total desconta. Plano com número de cortes mostra o uso ("2 de 4").
   - O botão diz o que falta ("Falta telefone e nome").
7. **Confirmado:** resumo, "Salvar na agenda do celular" e "Remarcar ou cancelar".

## Painel da barbearia

Só para computador: abaixo de 1280 px de largura, mostra um aviso para abrir no computador. Tema claro. Menu de ícones à esquerda. Login com e-mail e senha (Supabase Auth); a demo tem uma conta por barbearia.

### Agenda
- Seletor **Dia, Semana e Lista**. Sem visão de mês.
- **Semana:** 7 dias, de domingo a sábado, com dia fechado listrado. Cada barbeiro tem uma cor. "Encaixe", "Plano" e "Agente" são etiquetas no cartão. Uma linha marca "agora".
- **Dia:** uma coluna por barbeiro.
- **Lista:** horários em ordem, com filtros.
- Coluna da esquerda: mini calendário (clicar em um dia pula para a semana dele), resumo da semana por barbeiro e filtro de barbeiros por caixinha.
- **Bloquear horário:** barbeiro, dia, de/até e motivo. O bloqueio some na hora dos horários oferecidos ao cliente.
- **Encaixar cliente:** em qualquer minuto, mesmo fora da grade. Busca o cliente por nome ou WhatsApp; cliente novo é cadastrado ali mesmo.
- Atualiza sozinha quando alguém agenda ou cancela (Realtime).

### Clientes (follow-up e automações)
Uma aba **Visão geral**, mais uma aba por automação: Lembrete, Chamar sumido, Aniversário e Plano vencido. Plano vencido só aparece se a barbearia tem plano. Cada automação tem liga e desliga e três subabas: **Clientes, Resultados e Configurações**. O período pode ser 7 dias, este mês ou 3 meses.

- **Modos, escolhidos por automação:**
  - **automático:** envia sozinho;
  - **semiautomático:** prepara a mensagem de cada cliente, e o dono revisa, troca o modelo, os campos e o mimo daquele cliente, e envia, agenda ou pula;
  - **manual:** só mostra a lista.
- **Lembrete:** 1 dia e 2 horas antes do horário, só para quem aceitou lembretes.
- **Chamar sumido:**
  - Vira sumido quem passa do ritmo dele sem vir e sem horário marcado. O ritmo é o intervalo médio entre as visitas, e o cliente vira sumido em 1,5 vez esse intervalo, com mínimo de 21 dias.
  - Quem tem menos de 3 visitas usa o padrão da barbearia: 30 dias, editável.
  - O dono pode desligar o ritmo e usar só o número fixo.
  - Sequência de 3 mensagens:
    - "Saudade", no dia em que vira sumido;
    - "Horário na mão", 3 dias depois, com dois horários livres do barbeiro dele;
    - "Última chamada", 7 dias depois da segunda, com um mimo com prazo.
  - Sem resposta depois da terceira, o cliente fica 60 dias sem ser chamado.
  - Passos, intervalos, textos e mimo são editáveis, e dá para adicionar passos.
  - Opção "Não chamar assinantes".
- **Aniversário:** 2 passos, no dia e 5 dias antes do mimo vencer.
- **Plano vencido** (pedido do dono do projeto; os passos são proposta minha): recupera o assinante que não pagou. Sequência de 3 mensagens:
  1. **no dia do vencimento:** aviso amigável, com o valor e como pagar;
  2. **3 dias depois:** lembra o que ele perde ("seus cortes do plano estão parados");
  3. **7 dias depois da segunda:** última chamada, oferecendo falar com a barbearia ou cancelar.

  A sequência para quando o dono marca como pago, quando o plano é cancelado ou quando o cliente responde, e aí o agente assume. Nos Resultados aparecem os planos recuperados e o valor recuperado.
- **A sequência para quando:**
  - o cliente agenda, e conta como "voltou";
  - o cliente responde, e o agente assume;
  - o cliente pede para parar, e nunca mais entra naquela automação.
- **O ritmo é explicado ao dono** em três lugares:
  - um quadro "Como funciona o ritmo" nas Configurações, com exemplos;
  - a ficha do cliente: "Ritmo: a cada 21 dias · vira sumido no dia 32 · faltam 6 dias";
  - uma coluna "Ritmo" na lista.
- **Clientes:**
  - abas Para revisar, Na sequência, Responderam, Voltaram, Sem resposta e Pediram para parar;
  - cada linha mostra o passo ("2 de 3") e o próximo envio;
  - a lateral mostra o histórico do cliente e a mensagem daquele cliente.
- **Resultados:**
  - mensagens enviadas, clientes que agendaram depois, faturamento que voltou e o tempo até agendar;
  - o caminho enviadas, responderam, agendaram e compareceram;
  - depois de qual passo o cliente voltou;
  - mensagens editadas comparadas com as padrão, e com mimo comparadas com sem mimo;
  - a lista de quem voltou.
- **Visão geral:** os mesmos números somando todas as automações, faturamento que voltou mês a mês, faltas no mês e uma tabela comparando as automações.
- **Retorno** é o cliente que marcou horário até 7 dias depois de uma mensagem. O faturamento é o valor desse horário. O prazo é editável.

### Conversas (agente)
- O agente responde quem respondeu uma automação e também quem chama sem ter recebido mensagem, porque é o mesmo número.
- **Objetivo:** vender um horário.
  - Conhece o cliente: nome, barbeiro de costume, último serviço, ritmo e se é assinante.
  - Oferece 2 ou 3 horários reais e **marca direto na agenda**, com a etiqueta "Agente".
  - Contorna objeções: outro horário, outro barbeiro ou o mimo dentro do limite.
- **Passa para o barbeiro:** em reclamação, pedido de desconto acima do limite, pergunta que não sabe responder ou quando o cliente pede uma pessoa. Avisa o cliente, pausa a conversa e destaca no painel.
- **Caixa de entrada:** conversando, fechadas e precisa de você. O dono pode assumir qualquer conversa.
- **Configurações:** jeito de falar, mimo máximo, o que pode responder (preços, endereço, pagamento) e horário em que atende.
- **Resultados:** horários fechados pelo agente e faturamento.

### Assinantes
- Aparece só se a barbearia tem plano.
- **Planos:** nome, preço por mês e o que inclui, por número de cortes ou à vontade. Cada barbearia pode ter os dois tipos.
- **Lista:** plano, uso no mês, pagamento e situação (Em dia, Vencido ou Cancelado).
- O pagamento é marcado à mão ("Marcar como pago").
- **Regras ao agendar** (decididas pelo dono do projeto):
  - **Plano com número de cortes:** a contagem volta a zero no dia da assinatura, todo mês.
  - **Cortes do plano acabaram:** o cliente agenda pagando o preço normal, com o aviso "seu plano já usou 4 de 4".
  - **Pagamento vencido:** o cliente agenda pagando o preço normal, com o aviso "plano vencido, fale com a barbearia". Isso também coloca o cliente na automação "Plano vencido".
  - **O agente aplica o plano**, reconhecendo o assinante pelo número, do mesmo jeito que a área do cliente.

### Números e Ajustes
- **Números do mês:** faturamento, ticket médio e atendimentos.
- **Ajustes:** serviços e combos, barbeiros, expediente e o link de agendamento.

## Simulador de WhatsApp

- Uma tela que imita o WhatsApp, onde chegam as mensagens das automações. Nela, quem apresenta faz o papel do cliente e conversa com o agente de verdade.
- O mesmo simulador serve para o cliente mandar a primeira mensagem ("tem horário hoje?").
- **Avançar o tempo:** um botão "Simular próximo dia" roda as automações como se um dia tivesse passado. Assim dá para mostrar a sequência de 3 mensagens em minutos.

## Dados de exemplo

- Duas barbearias fictícias com logo, cor, barbeiros, serviços, combos e planos.
- Clientes com histórico de visitas, gerado a partir da data de hoje para a demo não envelhecer, incluindo clientes com ritmos diferentes, sumidos, aniversariantes e assinantes.
- Um botão "Reiniciar demonstração" volta tudo ao estado inicial.

## Regras de agenda

- Os horários livres saem do expediente, da duração somada dos serviços, dos bloqueios e dos horários já marcados.
- O mesmo barbeiro não pode ter dois atendimentos sobrepostos. O banco garante isso, não só a tela.
- O encaixe feito pelo dono pode sair da grade.

## Decisões minhas (podem ser trocadas)

- O nome da barbearia no endereço: `/<barbearia>` para o cliente e `/painel` para o dono.
- "Qualquer um" na escolha de barbeiro.
- Os assinantes não recebem "chamar sumido" por padrão.
- O agente usa um modelo Claude atual, escolhido no plano.
- Publicação na internet só quando for pedida.
- **Relógio da demo:** cada barbearia guarda um deslocamento de dias no banco, e todo "agora" do sistema lê dele: calendário, linha de agora, horários livres e automações. "Simular próximo dia" soma 1 dia; "Reiniciar demonstração" zera o deslocamento e recria os dados de exemplo a partir da data real de hoje.
- **Simulador:** fica dentro do painel, com login. Quem apresenta escolhe um cliente da lista ou digita um número novo, e as respostas do dono aparecem no simulador como mensagens da barbearia.
- **Acesso público:** agendar e "Meus horários" funcionam só com o número de WhatsApp, o que é aceito na demo. No produto real, "Meus horários" vai pedir um código enviado pelo WhatsApp. As gravações públicas passam por rotas do servidor com a chave secreta; o acesso anônimo ao banco é só de leitura do que é público (serviços, barbeiros, horários livres).
- **Agente:** usa `claude-sonnet-5-5` com respostas em tempo real e cache do texto fixo das instruções. Tem ferramentas para buscar horários livres, marcar, remarcar, cancelar e passar para o barbeiro. Os textos das automações são modelos com campos, sem inteligência artificial, como exige a API oficial do WhatsApp.
- **Conversa pausada:** novas mensagens do cliente ficam guardadas na conversa, sem resposta automática, até o dono assumir pelo painel. O limite de desconto do agente é o mesmo campo "mimo máximo".
- **Tempo real:** o painel assina as mudanças da tabela de agendamentos filtradas pela barbearia (Supabase Realtime).
- **As duas barbearias:** uma vende planos e a outra não, para mostrar que Assinantes só aparece quando há plano.
- **Imagens:** logos em SVG e barbeiros com iniciais até chegarem fotos de verdade.
- **Testes:** o caso de dois clientes no mesmo horário é testado automaticamente contra o banco, que tem uma restrição que impede horários sobrepostos.
- **Banco:** migrações pelo Supabase CLI, versionadas no repositório. A pasta hoje só tem este documento e o `.env`; o projeto Next.js ainda vai ser criado.

## Fica a cargo de quem construir

Organização do código, o esquema do banco, como as automações rodam (tarefa agendada ou disparada pelo botão de avançar o tempo), detalhes visuais seguindo os rascunhos e o conteúdo dos dados de exemplo.

Os rascunhos aprovados estão em `c:\APPWEB\blueflame\agenda-barbearia-demo\.superpowers\brainstorm\285-1797213778\content\`: `cliente-fluxo.html`, `painel-v3.html`, `painel-v4.html` e `painel-v5-abas.html`.

## Pronta quando

- Um horário marcado no celular aparece no painel de outro aparelho em poucos segundos, sem recarregar.
- Dois clientes tentando o mesmo horário: um consegue e o outro recebe "esse horário acabou de ser ocupado".
- "Simular próximo dia" faz um cliente sumido receber as 3 mensagens da sequência. Se ele responder no simulador, o agente oferece horários e marca um, que aparece na agenda e conta nos Resultados.
- As regras de horários livres, combo, ritmo, sequência e uso do plano têm testes que rodam sozinhos.
