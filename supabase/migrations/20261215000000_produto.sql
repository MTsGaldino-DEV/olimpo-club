-- Produto: separa a barbearia real da demonstração e permite suspender.
alter table barbearias
  add column demo boolean not null default false,
  add column ativa boolean not null default true,
  add column criado_em timestamptz not null default now();
update barbearias set demo = true where slug in ('navalha', 'porto');

-- só a demonstração anda no tempo
alter table barbearias add constraint so_demo_tem_deslocamento check (demo or deslocamento_dias = 0);
alter table barbearias drop constraint barbearias_slug_check;
alter table barbearias add constraint barbearias_slug_check
  check (slug ~ '^[a-z0-9-]+$' and slug not in ('painel','login','api','admin','suspensa'));

-- o dono não muda o próprio bloqueio, endereço, marca de demonstração nem a posse
revoke update on barbearias from authenticated;
grant update (nome, cidade, endereco, cor, logo_svg, links, expediente, agente, retorno_dias, deslocamento_dias)
  on barbearias to authenticated;

-- suspensa: o dono só consegue ler a própria linha de `barbearias` (para saber que está suspensa)
create or replace function minha_barbearia() returns uuid language sql stable security definer set search_path = public, pg_temp
  as $$ select id from barbearias where dono_id = auth.uid() and ativa $$;
alter policy dono_altera on barbearias
  using (dono_id = auth.uid() and ativa) with check (dono_id = auth.uid() and ativa);
