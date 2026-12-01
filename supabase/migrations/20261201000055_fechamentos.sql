-- =====================================================================
-- LumenzIA — dias e períodos em que a clínica fecha (recesso, férias, um dia pontual)
--
-- A clínica cadastra quantos fechamentos quiser, de um dia só ou de vários. Neles a assistente
-- não oferece nem marca horário, e o painel avisa dos agendamentos que já caíam ali (precisam
-- ser remarcados). As datas valem só para aquele fechamento: a clínica atualiza a cada ano.
-- Quem mexe é quem tem a área Horários. Pode rodar de novo sem problema (inclusive depois da
-- primeira versão desta migração, que guardava um recesso só em colunas de clinics).
-- =====================================================================

create table if not exists public.clinic_closures (
  id         uuid primary key default gen_random_uuid(),
  clinic_id  uuid not null references public.clinics (id) on delete cascade,
  starts_on  date not null,
  ends_on    date not null,
  note       text not null default '' check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  constraint clinic_closures_order check (ends_on >= starts_on and ends_on - starts_on <= 366)
);

create index if not exists clinic_closures_clinic_idx on public.clinic_closures (clinic_id, ends_on);

alter table public.clinic_closures enable row level security;
grant select, insert, update, delete on public.clinic_closures to authenticated;

drop policy if exists "membros veem os fechamentos" on public.clinic_closures;
create policy "membros veem os fechamentos" on public.clinic_closures
  for select to authenticated
  using (public.is_clinic_member(clinic_id));
drop policy if exists "Horários cria fechamentos" on public.clinic_closures;
create policy "Horários cria fechamentos" on public.clinic_closures
  for insert to authenticated
  with check (public.member_can(clinic_id, 'horarios'));
drop policy if exists "Horários altera fechamentos" on public.clinic_closures;
create policy "Horários altera fechamentos" on public.clinic_closures
  for update to authenticated
  using (public.member_can(clinic_id, 'horarios'))
  with check (public.member_can(clinic_id, 'horarios'));
drop policy if exists "Horários apaga fechamentos" on public.clinic_closures;
create policy "Horários apaga fechamentos" on public.clinic_closures
  for delete to authenticated
  using (public.member_can(clinic_id, 'horarios'));

-- Primeira versão desta migração (recesso único em clinics): leva o recesso para a tabela nova
-- e tira as colunas.
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'clinics' and column_name = 'recess_start') then
    execute $q$
      insert into public.clinic_closures (clinic_id, starts_on, ends_on, note)
      select id, recess_start, recess_end, coalesce(recess_note, '')
      from public.clinics where recess_start is not null and recess_end is not null
    $q$;
  end if;
end $$;

-- A trava por área de clinics volta a ser a da 0033 (sem as colunas do recesso).
create or replace function public.clinic_update_by_area()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Só quem entra pelo painel com o próprio login é conferido.
  if current_user <> 'authenticated' then
    return new;
  end if;

  if new.name is distinct from old.name
     and not public.is_clinic_owner(old.id) then
    raise exception 'só a dona da conta muda o nome da clínica' using errcode = '42501';
  end if;

  if (new.assistant_name, new.tone, new.business_info, new.behavior_rules,
      new.conversation_timeout_hours)
     is distinct from
     (old.assistant_name, old.tone, old.business_info, old.behavior_rules,
      old.conversation_timeout_hours)
     and not public.member_can(old.id, 'assistente') then
    raise exception 'sem acesso a Personalidade' using errcode = '42501';
  end if;

  if new.past_conversations is distinct from old.past_conversations
     and not public.member_can(old.id, 'conhecimento') then
    raise exception 'sem acesso a Conhecimento' using errcode = '42501';
  end if;

  if (new.is_active, new.whatsapp_ai_active, new.instagram_ai_active)
     is distinct from
     (old.is_active, old.whatsapp_ai_active, old.instagram_ai_active)
     and not (public.member_can(old.id, 'assistente') or public.member_can(old.id, 'whatsapp')) then
    raise exception 'sem acesso para ligar ou desligar a assistente' using errcode = '42501';
  end if;

  if (new.work_days, new.work_hours_start, new.work_hours_end, new.works_on_holidays,
      new.extra_closed_dates)
     is distinct from
     (old.work_days, old.work_hours_start, old.work_hours_end, old.works_on_holidays,
      old.extra_closed_dates)
     and not public.member_can(old.id, 'horarios') then
    raise exception 'sem acesso a Horários' using errcode = '42501';
  end if;

  if (new.require_evaluation, new.evaluation_validity_days)
     is distinct from (old.require_evaluation, old.evaluation_validity_days)
     and not public.member_can(old.id, 'procedimentos') then
    raise exception 'sem acesso a Procedimentos' using errcode = '42501';
  end if;

  if new.booking_fields is distinct from old.booking_fields
     and not public.member_can(old.id, 'roteiro') then
    raise exception 'sem acesso a Roteiro de atendimento' using errcode = '42501';
  end if;

  if (new.followup_abandoned_days, new.followup_concluded_days, new.followup_max_attempts)
     is distinct from
     (old.followup_abandoned_days, old.followup_concluded_days, old.followup_max_attempts)
     and not (public.member_can(old.id, 'retomadas') or public.member_can(old.id, 'funil')) then
    raise exception 'sem acesso a Retomadas' using errcode = '42501';
  end if;

  if (new.staff_phone_numbers, new.staff_alert_channels, new.staff_alert_email,
      new.reminder_by_email)
     is distinct from
     (old.staff_phone_numbers, old.staff_alert_channels, old.staff_alert_email,
      old.reminder_by_email)
     and not public.member_can(old.id, 'avisos') then
    raise exception 'sem acesso a Lembretes e avisos' using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke execute on function public.clinic_update_by_area() from public, anon, authenticated;

alter table public.clinics drop constraint if exists clinics_recess_check;
alter table public.clinics
  drop column if exists recess_start,
  drop column if exists recess_end,
  drop column if exists recess_note;
