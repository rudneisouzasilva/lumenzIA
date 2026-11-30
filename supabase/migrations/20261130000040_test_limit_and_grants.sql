-- =====================================================================
-- 0040: limite mensal do Testar assistente e limpeza de permissões antigas
--
--  1) test_usage: quantas mensagens cada clínica mandou no Testar assistente em cada mês
--     (horário de Brasília). consume_test_message conta uma e diz se ainda cabia no limite.
--  2) Permissões que não tinham efeito (o RLS já bloqueava), retiradas por arrumação:
--     anon em clinic_invites e a função do gatilho appointment_patient_data_to_contact.
--
-- Pode rodar mais de uma vez.
-- =====================================================================

create table if not exists public.test_usage (
  clinic_id  uuid not null references public.clinics (id) on delete cascade,
  month      date not null, -- primeiro dia do mês
  messages   integer not null default 0 check (messages >= 0),
  primary key (clinic_id, month)
);

alter table public.test_usage enable row level security;
-- Sem políticas: só o servidor (service_role) lê e grava.
revoke all on public.test_usage from anon, authenticated;

-- Conta uma mensagem do Testar e devolve quantas a clínica já usou no mês, ou null se o limite
-- já tinha sido atingido (nesse caso nada é contado). Atômico: duas abas ao mesmo tempo não
-- passam do limite.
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

-- Arrumação: o RLS já barrava, mas a permissão não precisava existir.
revoke all on public.clinic_invites from anon;
revoke execute on function public.appointment_patient_data_to_contact() from public, anon, authenticated;
