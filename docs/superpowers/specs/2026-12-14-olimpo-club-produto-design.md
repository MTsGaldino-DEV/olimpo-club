# Olimpo Club: desenho do produto

Data: 14/12/2026. Situação: decisão de venda tomada pelo dono do projeto (opção A); demais decisões são do construtor e podem ser trocadas.

Complementa `2026-12-14-olimpo-club-design.md`, que continua valendo para a demonstração.

## Intenção

Vender o Olimpo Club como CRM pronto: uma barbearia real entra, cadastra o que é dela e usa no dia a dia. O dono do projeto pediu também uma página inicial e uma tela de login mais elaborada.

## Abordagens consideradas

- **A. O operador vende e cria a conta (escolhida):** o botão da página inicial é "Falar com a gente", o operador cria a barbearia numa tela só dele e cobra por Pix, por fora. É a mais rápida de colocar para vender.
- **B. O dono se cadastra sozinho, com cobrança por fora:** exige cadastro, passo a passo inicial e proteção contra conta falsa.
- **C. Cadastro e pagamento no sistema:** exige meio de pagamento.

A escolha de A não impede B ou C depois.

## Objetivos

- Página inicial de venda e login caprichado, no tema claro.
- Tela do operador (`/admin`): criar barbearia, listar, suspender e reativar, gerar nova senha.
- Barbearia real começa vazia e o dono configura tudo pelas telas.
- Cadastro de clientes: busca, ficha, novo, editar, excluir e importar planilha CSV.
- Mensagens de retorno úteis sem a API da Meta: o sistema prepara, o dono envia pelo próprio WhatsApp com um clique.
- Área pública segura o bastante para dados de gente real.

## Fora

- API oficial do WhatsApp, envio automático e caixa de entrada de respostas.
- Agente com inteligência artificial para barbearias reais (continua só na demonstração).
- Cadastro pelo próprio dono, cobrança automática, painel no celular.
- Recuperação de senha por e-mail: quem esquece pede uma senha nova ao operador.
- Publicação na internet (precisa de conta de hospedagem; passos no relatório final).

## O que não pode acontecer

- Barbearia real ver relógio simulado, avisos de demonstração ou botões que apagam dados.
- Sistema marcar como enviada, sozinho, uma mensagem que ninguém enviou.
- Uma barbearia ver dados de outra, ou o dono mudar o próprio bloqueio, endereço `/<nome>` ou marca de demonstração.
- Alguém que só sabe o número de um cliente ver ou cancelar o horário dele.
- A página inicial prometer o que o produto não faz (envio automático, agente).

## Decisões do construtor

- `barbearias.demo` separa demonstração de real. Navalha e Porto continuam como demonstração.
- Suspender bloqueia o painel (no banco) e o agendamento público. Nada é apagado.
- O operador é uma conta do Supabase Auth com `app_metadata.papel = "admin"`, criada por script a partir de `ADMIN_EMAIL` e `ADMIN_SENHA`.
- O botão "Falar com a gente" usa `WHATSAPP_VENDAS`. Sem a variável, o botão não aparece.
- Senha provisória aparece uma única vez para o operador; o dono troca em Ajustes.
- Em barbearia real, "Conversas", "Simulador" e agente ficam escondidos, e o modo "automático" fica desligado.
- Menu novo: "Clientes" passa a ser o cadastro; as automações passam a se chamar "Retorno"; "Enviar hoje" junta tudo que há para enviar.
- Sem tarefa agendada: as mensagens do dia são calculadas quando o dono abre "Enviar hoje".
- "Meus horários", em barbearia real, mostra só os horários marcados no mesmo aparelho. Cada número pode ter até 3 horários futuros pela área pública.
- O logo é gerado com as iniciais e a cor; envio de imagem fica para depois.

## Pronta quando

- O operador cria uma barbearia, o dono entra com a senha provisória, cadastra barbeiro e serviço, e um cliente agenda pelo link.
- O dono importa uma planilha de clientes e abre a ficha de um deles.
- "Enviar hoje" lista o lembrete de um horário de amanhã; o botão abre o WhatsApp com o texto e a mensagem passa a contar como enviada.
- A demonstração continua funcionando como antes.
- Os testes provam o isolamento entre barbearias e os bloqueios acima.
