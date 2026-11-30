-- =====================================================================
-- 0041: limite de mensagens do Testar assistente por clínica
--
-- A equipe LumenzIA muda o limite na ficha da clínica no admin. Começa em 200 por mês.
-- A clínica só lê: o navegador não tem permissão de alterar esta coluna (as colunas que a
-- clínica pode alterar são liberadas uma a uma).
--
-- Pode rodar mais de uma vez.
-- =====================================================================

alter table public.clinics
  add column if not exists test_monthly_limit integer not null default 200
  check (test_monthly_limit between 0 and 100000);

comment on column public.clinics.test_monthly_limit is
  'Mensagens do Testar assistente por mês (horário de Brasília). Só a equipe LumenzIA altera.';

-- Com limite 0 a primeira mensagem do mês também é barrada (antes ela entrava pelo insert).
create or replace function public.consume_test_message(p_clinic_id uuid, p_limit integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', now() at time zone 'America/Sao_Paulo')::date;
  v_used  integer;
begin
  if p_limit is null or p_limit <= 0 then
    return null;
  end if;
  insert into public.test_usage as t (clinic_id, month, messages)
  values (p_clinic_id, v_month, 1)
  on conflict (clinic_id, month) do update
    set messages = t.messages + 1
    where t.messages < p_limit
  returning t.messages into v_used;
  return v_used; -- null quando o limite já tinha sido atingido
end;
$$;

revoke execute on function public.consume_test_message(uuid, integer) from public, anon, authenticated;
grant execute on function public.consume_test_message(uuid, integer) to service_role;
