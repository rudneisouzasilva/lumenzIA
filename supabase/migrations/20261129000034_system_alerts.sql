-- Avisos por e-mail para a equipe LumenzIA quando algo grave falha (IA, entrega no WhatsApp ou no
-- Instagram, webhooks, tarefas automáticas). Esta tabela só segura a repetição: o mesmo problema
-- manda no máximo um e-mail por janela de tempo, com a contagem do que aconteceu nesse meio-tempo.

create table public.system_alerts (
  key            text primary key,
  last_sent_at   timestamptz not null default now(),
  -- ocorrências desde o último e-mail (vai no próximo, para mostrar que continuou acontecendo)
  suppressed     integer not null default 0
);

alter table public.system_alerts enable row level security;
-- Sem políticas: só o servidor (service_role) lê e grava.
revoke all on public.system_alerts from anon, authenticated;

-- Pode mandar agora? Verdadeiro na primeira vez e depois de passada a janela; nas outras vezes só
-- soma na contagem. Atômico: dois avisos ao mesmo tempo não mandam dois e-mails.
create function public.claim_system_alert(p_key text, p_window_minutes integer)
returns table (should_send boolean, repeats integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.system_alerts;
begin
  insert into public.system_alerts (key) values (p_key)
  on conflict (key) do nothing;
  if found then
    return query select true, 0; -- primeira vez deste problema
    return;
  end if;

  select * into v_old from public.system_alerts where key = p_key for update;
  if v_old.last_sent_at < now() - make_interval(mins => p_window_minutes) then
    update public.system_alerts set last_sent_at = now(), suppressed = 0 where key = p_key;
    -- manda, contando quantas vezes aconteceu desde o último e-mail
    return query select true, v_old.suppressed;
  else
    update public.system_alerts set suppressed = public.system_alerts.suppressed + 1 where key = p_key;
    return query select false, v_old.suppressed + 1;
  end if;
end;
$$;

revoke execute on function public.claim_system_alert(text, integer) from public, anon, authenticated;
grant execute on function public.claim_system_alert(text, integer) to service_role;

-- E-mails de quem é da equipe LumenzIA (profiles.is_admin): para onde vão os avisos.
create function public.admin_alert_emails()
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select u.email::text
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.is_admin and u.email is not null;
$$;

revoke execute on function public.admin_alert_emails() from public, anon, authenticated;
grant execute on function public.admin_alert_emails() to service_role;
