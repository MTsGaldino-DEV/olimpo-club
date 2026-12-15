# Como publicar a versão nova

## Por que a ordem importa

- Código novo antes das migrações: todas as páginas quebram, porque pedem colunas que o banco ainda não tem.
- Migrações com o código antigo no ar: o "Reiniciar demonstração" antigo apaga os dados da demonstração e depois falha.

Por isso, faça tudo de uma vez, num horário sem movimento.

## Variáveis

Preencha só os valores. Nunca mande o arquivo `.env` para ninguém nem para o repositório.

No `.env` do computador que vai rodar os comandos:

| Nome | Para quê |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | endereço do projeto na nuvem |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | chave pública do projeto |
| `SUPABASE_SECRET_KEY` | chave secreta do projeto |
| `SUPABASE_DB_PASSWORD` | senha do banco, usada nas migrações |
| `ADMIN_EMAIL` | seu e-mail de operador, que não pode ser o de um dono de barbearia |
| `ADMIN_SENHA` | 12 caracteres ou mais, diferente da `DEMO_SENHA` |

Onde o sistema está hospedado:

| Nome | Para quê |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | endereço do projeto na nuvem |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | chave pública do projeto |
| `SUPABASE_SECRET_KEY` | chave secreta do projeto |
| `SITE_URL` | endereço do site, com `https://`; é o link que os clientes recebem |
| `WHATSAPP_VENDAS` | seu WhatsApp, com DDD; sem ele o botão de contato não aparece |

As duas variáveis que começam com `NEXT_PUBLIC_` entram no código na hora de compilar: se mudarem, compile de novo.

## Passos

Rode os comandos na pasta do projeto, com o Node 24.

1. Pare o servidor antigo. Se não der para parar, não use "Reiniciar demonstração" até o código novo estar no ar.

2. Aplique as duas migrações novas na nuvem (`20261215000000_produto.sql` e `20261216000000_limite_de_horarios.sql`):

   ```
   node --env-file=.env scripts/supabase-remoto.mjs link
   node --env-file=.env scripts/supabase-remoto.mjs db push
   ```

   O `link` só é necessário na primeira vez. Se pedir login, rode `npx supabase login` e repita.

3. Compile e suba o código novo (ou publique pela sua hospedagem):

   ```
   npm ci
   npm run build
   npm start
   ```

4. Crie a sua conta de operador:

   ```
   node --env-file=.env scripts/criar-admin.ts --remoto
   ```

   Confira o "Banco de destino" que aparece na tela.

5. Defina `SITE_URL` e `WHATSAPP_VENDAS` na hospedagem e reinicie o sistema.

## Conferência

- Abra `/navalha`: a demonstração aparece e dá para chegar até a escolha do horário.
- Entre com a sua conta de operador e abra `/admin`: a lista de barbearias aparece.
- Numa barbearia real, abra os ajustes e confira se o link de agendamento começa com o endereço do site.
