-- =====================================================================
-- 0051: reajuste geral de preços com aviso
--
-- Em vez de trocar o preço do plano na hora, o dono agenda o novo valor e a data em que começa a
-- valer (aumento: pelo menos 30 dias depois do aviso, como dizem os Termos de Uso). Quem assina
-- recebe um e-mail no dia, um lembrete 7 dias antes e vê um aviso no painel. Na data, o servidor
-- muda o preço do plano e o valor de cada assinatura no Mercado Pago: o período já pago não muda,
-- o novo valor sai na próxima cobrança.
--
-- A tarefa diária /api/cron/reajuste faz os envios e a troca. price_change_notices marca o que já
-- foi feito para cada assinatura, então a tarefa pode rodar quantas vezes for preciso.
--
-- Pode rodar mais de uma vez.
-- =====================================================================

create table if not exists public.price_changes (
  id              uuid primary key default gen_random_uuid(),
  plan_id         bigint not null references public.plans (id) on delete cascade,
  old_price_cents integer not null check (old_price_cents >= 0),
  new_price_cents integer not null check (new_price_cents >= 0),
  effective_at    timestamptz not null,
  status          text not null default 'agendado' check (status in ('agendado', 'aplicado', 'cancelado')),
  created_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  applied_at      timestamptz,
  cancelled_at    timestamptz
);

-- Um reajuste agendado por plano de cada vez.
create unique index if not exists price_changes_one_scheduled
  on public.price_changes (plan_id) where status = 'agendado';

alter table public.price_changes enable row level security;
revoke all on public.price_changes from anon, authenticated;
grant all on public.price_changes to service_role;
-- Preço não é segredo: o painel lê o reajuste agendado para mostrar o aviso à clínica.
grant select on public.price_changes to authenticated;
drop policy if exists "reajuste agendado é visível para quem está logado" on public.price_changes;
create policy "reajuste agendado é visível para quem está logado" on public.price_changes
  for select to authenticated using (status = 'agendado');

-- O que já foi feito para cada assinatura: aviso, lembrete, valor trocado no Mercado Pago,
-- aviso de cancelamento.
create table if not exists public.price_change_notices (
  price_change_id uuid not null references public.price_changes (id) on delete cascade,
  subscription_id uuid not null references public.subscriptions (id) on delete cascade,
  stage           text not null check (stage in ('aviso', 'lembrete', 'aplicado', 'cancelado')),
  done_at         timestamptz not null default now(),
  primary key (price_change_id, subscription_id, stage)
);

alter table public.price_change_notices enable row level security;
revoke all on public.price_change_notices from anon, authenticated;
grant all on public.price_change_notices to service_role;

-- Todo dia 10:00, 11:00 e 12:00 em Brasília (UTC-3): avisos, lembretes e troca na data.
select cron.schedule('lumenzia-reajuste', '0 13,14,15 * * *',
  $$select public.invoke_cron_route('/api/cron/reajuste')$$);
