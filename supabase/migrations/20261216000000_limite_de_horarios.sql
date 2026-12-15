-- Barbearia real: a área pública deixa cada número com no máximo 3 horários futuros marcados.
-- No banco, com trava por cliente: pedidos simultâneos entram um de cada vez e ocupam só as vagas que sobram.
create function limite_de_horarios() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if exists (select 1 from barbearias where id = new.barbearia_id and demo) then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.cliente_id::text, 0));
  if (select count(*) from agendamentos
      where barbearia_id = new.barbearia_id and cliente_id = new.cliente_id
        and status = 'marcado' and inicio > now()) >= 3 then
    raise exception 'limite de horarios' using errcode = 'OC001';
  end if;
  return new;
end $$;

create trigger limite_de_horarios before insert on agendamentos
  for each row when (new.origem = 'cliente' and new.status = 'marcado')
  execute function limite_de_horarios();
