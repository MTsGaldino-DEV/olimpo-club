-- Esquema inicial do Olimpo Club (demo). Nomes de coluna em snake_case.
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
  dono_id uuid unique references auth.users on delete set null   -- um dono, uma barbearia
);

-- As referências entre tabelas de barbearia são compostas (barbearia_id, x_id): as FKs ignoram
-- a RLS, então só assim o banco impede apontar para linha de outra barbearia.

create table barbeiros (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references barbearias on delete cascade,
  nome text not null, cor text not null, ordem int not null default 0, ativo boolean not null default true,
  unique (barbearia_id, id)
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
  unique (barbearia_id, whatsapp),
  unique (barbearia_id, id)
);

create table planos (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references barbearias on delete cascade,
  nome text not null, preco numeric(8,2) not null,
  tipo text not null check (tipo in ('cortes','livre')),
  cortes_mes int check ((tipo = 'cortes') = (cortes_mes is not null)),
  servico_ids uuid[] not null, ativo boolean not null default true,
  unique (barbearia_id, id)
);

create table assinaturas (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references barbearias on delete cascade,
  cliente_id uuid not null,
  plano_id uuid not null,
  inicio date not null, vence_em date not null,
  situacao text not null default 'ativa' check (situacao in ('ativa','cancelada')),
  foreign key (barbearia_id, cliente_id) references clientes (barbearia_id, id) on delete cascade,
  foreign key (barbearia_id, plano_id) references planos (barbearia_id, id)
);
create unique index uma_assinatura_ativa on assinaturas (barbearia_id, cliente_id) where situacao = 'ativa';

create table agendamentos (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references barbearias on delete cascade,
  barbeiro_id uuid not null,
  cliente_id uuid not null,
  inicio timestamptz not null, fim timestamptz not null check (fim > inicio),
  servico_ids uuid[] not null, total numeric(8,2) not null,
  usou_plano boolean not null default false,
  status text not null default 'marcado' check (status in ('marcado','cancelado','faltou')),
  origem text not null check (origem in ('cliente','encaixe','agente','painel')),
  criado_em timestamptz not null,
  constraint sem_sobreposicao exclude using gist (
    barbearia_id with =, barbeiro_id with =, tstzrange(inicio, fim) with &&
  ) where (status <> 'cancelado'),
  unique (barbearia_id, id),
  foreign key (barbearia_id, barbeiro_id) references barbeiros (barbearia_id, id),
  foreign key (barbearia_id, cliente_id) references clientes (barbearia_id, id) on delete cascade
);
create index on agendamentos (barbearia_id, inicio);

create table bloqueios (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references barbearias on delete cascade,
  barbeiro_id uuid,                                         -- nulo: todos
  inicio timestamptz not null, fim timestamptz not null check (fim > inicio),
  motivo text not null default '',
  foreign key (barbearia_id, barbeiro_id) references barbeiros (barbearia_id, id) on delete cascade
);

create table automacoes (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references barbearias on delete cascade,
  tipo text not null check (tipo in ('lembrete','sumido','aniversario','plano_vencido')),
  ligada boolean not null default true,
  modo text not null default 'automatico' check (modo in ('automatico','semi','manual')),
  passos jsonb not null,   -- Passo[] (lembrete: PassoLembrete[])
  config jsonb not null default '{}',
  unique (barbearia_id, tipo),
  unique (barbearia_id, id)
);

create table sequencias (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references barbearias on delete cascade,
  automacao_id uuid not null,
  cliente_id uuid not null,
  referencia_id uuid,      -- lembrete: agendamento; plano_vencido: assinatura
  estado text not null default 'na_sequencia'
    check (estado in ('na_sequencia','respondeu','voltou','sem_resposta','parou','pago','encerrada')),
  passo_feito int not null default 0,
  iniciada_em date not null, ultimo_envio date, encerrada_em date,
  agendamento_id uuid,
  rascunho jsonb,          -- {passo, texto, mimo, editada, programadoPara|null}
  unique (barbearia_id, id),
  foreign key (barbearia_id, automacao_id) references automacoes (barbearia_id, id) on delete cascade,
  foreign key (barbearia_id, cliente_id) references clientes (barbearia_id, id) on delete cascade,
  foreign key (barbearia_id, agendamento_id) references agendamentos (barbearia_id, id) on delete set null (agendamento_id)
);
create unique index uma_sequencia_ativa on sequencias (barbearia_id, automacao_id, cliente_id, coalesce(referencia_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where estado = 'na_sequencia';

create table conversas (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references barbearias on delete cascade,
  cliente_id uuid,
  whatsapp text not null,
  estado text not null default 'agente' check (estado in ('agente','precisa_voce','dono','fechada')),
  motivo text, ultima_do_cliente timestamptz,
  unique (barbearia_id, whatsapp),
  unique (barbearia_id, id),
  foreign key (barbearia_id, cliente_id) references clientes (barbearia_id, id) on delete set null (cliente_id)
);

create table mensagens (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references barbearias on delete cascade,
  conversa_id uuid not null,
  autor text not null check (autor in ('cliente','barbearia','agente','automacao')),
  texto text not null, em timestamptz not null,
  sequencia_id uuid, passo int,
  editada boolean not null default false, mimo text,
  foreign key (barbearia_id, conversa_id) references conversas (barbearia_id, id) on delete cascade,
  foreign key (barbearia_id, sequencia_id) references sequencias (barbearia_id, id) on delete set null (sequencia_id)
);
create unique index um_envio_por_passo on mensagens (barbearia_id, sequencia_id, passo) where sequencia_id is not null;

-- acesso: o dono vê só a própria barbearia; o anônimo não tem política nenhuma
create function minha_barbearia() returns uuid language sql stable security definer set search_path = public, pg_temp
  as $$ select id from barbearias where dono_id = auth.uid() $$;

alter table barbearias enable row level security;
create policy dono_le on barbearias for select to authenticated using (dono_id = auth.uid());
create policy dono_altera on barbearias for update to authenticated using (dono_id = auth.uid()) with check (dono_id = auth.uid());
alter table barbeiros enable row level security;
create policy dono on barbeiros for all to authenticated
  using (barbearia_id = minha_barbearia()) with check (barbearia_id = minha_barbearia());
alter table servicos enable row level security;
create policy dono on servicos for all to authenticated
  using (barbearia_id = minha_barbearia()) with check (barbearia_id = minha_barbearia());
alter table clientes enable row level security;
create policy dono on clientes for all to authenticated
  using (barbearia_id = minha_barbearia()) with check (barbearia_id = minha_barbearia());
alter table planos enable row level security;
create policy dono on planos for all to authenticated
  using (barbearia_id = minha_barbearia()) with check (barbearia_id = minha_barbearia());
alter table assinaturas enable row level security;
create policy dono on assinaturas for all to authenticated
  using (barbearia_id = minha_barbearia()) with check (barbearia_id = minha_barbearia());
alter table agendamentos enable row level security;
create policy dono on agendamentos for all to authenticated
  using (barbearia_id = minha_barbearia()) with check (barbearia_id = minha_barbearia());
alter table bloqueios enable row level security;
create policy dono on bloqueios for all to authenticated
  using (barbearia_id = minha_barbearia()) with check (barbearia_id = minha_barbearia());
alter table automacoes enable row level security;
create policy dono on automacoes for all to authenticated
  using (barbearia_id = minha_barbearia()) with check (barbearia_id = minha_barbearia());
alter table sequencias enable row level security;
create policy dono on sequencias for all to authenticated
  using (barbearia_id = minha_barbearia()) with check (barbearia_id = minha_barbearia());
alter table conversas enable row level security;
create policy dono on conversas for all to authenticated
  using (barbearia_id = minha_barbearia()) with check (barbearia_id = minha_barbearia());
alter table mensagens enable row level security;
create policy dono on mensagens for all to authenticated
  using (barbearia_id = minha_barbearia()) with check (barbearia_id = minha_barbearia());
-- permissões explícitas, sem depender de a nuvem expor tabelas novas sozinha; quem filtra é a RLS
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
revoke execute on function minha_barbearia() from public, anon;
grant execute on function minha_barbearia() to authenticated, service_role;

alter publication supabase_realtime add table agendamentos, bloqueios, conversas, mensagens;
