-- Presença, pesquisa pós-atendimento, aniversários e avisos no celular.
--
--  1) Presença: a equipe marca "compareceu" ou "faltou" em cada horário que já passou. Fica no
--     agendamento e no registro de 13 meses (para o relatório). Quem faltou não conta como
--     "compareceu" no funil.
--  2) Pós-atendimento: no dia seguinte, a assistente pergunta a nota (1 a 5); nota 4 ou 5 recebe o
--     link de avaliação do Google da clínica, nota baixa chama a equipe.
--  3) Aniversário: parabéns no dia, uma vez por ano, para quem informou a data de nascimento.
--  4) Mensagens prontas novas: pos_atendimento e aniversario.
--  5) push_subscriptions: celulares e computadores que recebem aviso do painel instalado.
--  6) Tarefa diária (09:00 em Brasília) que manda pós-atendimento e aniversários.

-- 1) -------------------------------------------------------------------
alter table public.appointments
  add column attendance text check (attendance in ('compareceu', 'faltou')),
  add column attendance_marked_at timestamptz,
  add column feedback_requested_at timestamptz,
  add column feedback_score smallint check (feedback_score between 1 and 5);

alter table public.appointment_log
  add column attendance text check (attendance in ('compareceu', 'faltou')),
  add column feedback_score smallint check (feedback_score between 1 and 5);

-- Quem faltou não passa para a etapa "Compareceu" do funil quando o horário vira concluído.
create or replace function public.stage_on_appointment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.contact_id is null then
    return null;
  end if;
  if new.status = 'concluido'
     and (tg_op = 'INSERT' or old.status is distinct from 'concluido')
     and new.attendance is distinct from 'faltou' then
    perform public.apply_stage_rule(new.contact_id, 'compareceu');
  elsif new.status = 'agendado' and tg_op = 'INSERT' then
    perform public.apply_stage_rule(new.contact_id, 'agendou');
  end if;
  return null;
end;
$$;
revoke execute on function public.stage_on_appointment() from public, anon, authenticated;

-- 2) e 3) ---------------------------------------------------------------
alter table public.clinics
  add column feedback_enabled boolean not null default false,
  add column google_review_url text not null default ''
    check (google_review_url = '' or google_review_url ~ '^https://'),
  add column birthday_enabled boolean not null default false,
  add column birthday_message text not null default ''
    check (char_length(birthday_message) <= 300);

alter table public.contacts
  add column birthday_sent_year smallint;

-- 4) -------------------------------------------------------------------
alter table public.message_templates drop constraint if exists message_templates_purpose_check;
alter table public.message_templates add constraint message_templates_purpose_check
  check (purpose in ('retomada_pedido', 'retomada_sem_resposta', 'lembrete', 'aviso_equipe',
                     'reabrir', 'pos_atendimento', 'aniversario', 'outro'));

-- 5) -------------------------------------------------------------------
create table public.push_subscriptions (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  clinic_id   uuid not null references public.clinics (id) on delete cascade,
  endpoint    text not null unique check (endpoint ~ '^https://'),
  p256dh      text not null,
  auth        text not null,
  created_at  timestamptz not null default now()
);
create index push_subscriptions_clinic_idx on public.push_subscriptions (clinic_id);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant select on public.push_subscriptions to authenticated;
-- Cada pessoa vê os próprios aparelhos; quem grava e apaga é o servidor.
create policy "cada pessoa vê os próprios aparelhos" on public.push_subscriptions
  for select to authenticated using (user_id = (select auth.uid()));

-- 6) -------------------------------------------------------------------
-- pg_cron roda em UTC: 12:00 UTC = 09:00 em Brasília.
select cron.schedule('lumenzia-relacionamento', '0 12 * * *',
  $$select public.invoke_cron_route('/api/cron/relacionamento')$$);
