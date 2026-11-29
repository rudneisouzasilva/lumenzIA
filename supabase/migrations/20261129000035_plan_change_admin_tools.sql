-- Troca de plano, aviso de 80% da cota, resumo semanal e ferramentas do admin.
-- Pode ser rodada mais de uma vez (tudo com "if not exists" / "or replace").
--
--  1) Subir de plano é uma assinatura nova, paga na hora; a cota maior só vale depois do
--     pagamento aprovado. Os dias que sobravam no plano antigo viram dias a mais no novo,
--     proporcionais ao preço. replaced_by liga a assinatura antiga à nova (o servidor cancela a
--     cobrança antiga no Mercado Pago). next_plan_id: plano menor marcado para a renovação.
--     quota_warning_sent_at: aviso de 80% da cota já mandado neste ciclo.
--  2) apply_subscription_payment: na primeira cobrança de uma assinatura nova, encerra a paga
--     anterior e soma o crédito; na renovação aplica o plano menor marcado e zera o aviso de 80%.
--  3) clinic_members.weekly_summary: a dona recebe (ou não) o resumo semanal por e-mail.
--  4) clinic_admin_notes: anotação interna da equipe LumenzIA sobre cada clínica (a clínica não vê).
--  5) system_alert_log: histórico dos avisos de erro (também os que não viraram e-mail).
--  6) Tarefas: resumo semanal (segunda, 08:00 em Brasília) e limpeza do histórico de avisos.

-- 1) -------------------------------------------------------------------
alter table public.subscriptions
  -- sem chave estrangeira: uma segunda ligação com plans deixaria ambíguo o "plans(...)" das consultas
  add column if not exists next_plan_id bigint,
  add column if not exists replaced_by uuid references public.subscriptions (id) on delete set null,
  add column if not exists quota_warning_sent_at timestamptz;

-- 2) -------------------------------------------------------------------
create or replace function public.apply_subscription_payment(
  p_subscription_id     uuid,
  p_provider_payment_id text,
  p_amount_cents        integer,
  p_approved            boolean
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_inserted   integer;
  v_clinic_id  uuid;
  v_first      boolean;
  v_new_price  integer;
  v_grant_end  timestamptz;
  v_old        record;
  v_credit     interval := interval '0';
begin
  -- Idempotente: a mesma cobrança reenviada pelo webhook bate no índice único e não faz nada.
  insert into public.payments (subscription_id, provider_payment_id, amount_cents, status)
  values (
    p_subscription_id,
    p_provider_payment_id,
    coalesce(p_amount_cents, 0),
    case when p_approved then 'approved' else 'rejected' end::public.payment_status
  )
  on conflict (provider_payment_id) do nothing;

  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then
    return false;
  end if;

  if p_approved then
    select s.clinic_id, s.current_period_end is null, p.price_cents
      into v_clinic_id, v_first, v_new_price
      from public.subscriptions s
      join public.plans p on p.id = s.plan_id
     where s.id = p_subscription_id and not s.is_grant;

    if v_clinic_id is not null then
      select max(g.current_period_end) into v_grant_end
        from public.subscriptions g
       where g.clinic_id = v_clinic_id and g.is_grant and g.current_period_end > now();
      if v_grant_end is not null then
        update public.subscriptions g set current_period_end = now()
         where g.clinic_id = v_clinic_id and g.is_grant and g.current_period_end > now();
      end if;

      -- Troca para um plano maior: a assinatura paga anterior termina agora e os dias que
      -- sobravam viram crédito no plano novo, na proporção dos preços.
      if v_first then
        for v_old in
          select s.id, s.current_period_end, p.price_cents
            from public.subscriptions s
            join public.plans p on p.id = s.plan_id
           where s.clinic_id = v_clinic_id
             and not s.is_grant
             and s.id <> p_subscription_id
             and s.current_period_end > now()
        loop
          v_credit := v_credit + (v_old.current_period_end - now())
                      * (v_old.price_cents::float8 / greatest(v_new_price, 1));
          update public.subscriptions set
            current_period_end = now(),
            grace_until        = null,
            status             = 'cancelled',
            next_plan_id       = null,
            replaced_by        = p_subscription_id
          where id = v_old.id;
        end loop;
      end if;
    end if;

    -- O novo período começa de onde o atual termina (ou agora, se já venceu): uma cobrança que
    -- chega um pouco atrasada não faz perder dias já pagos. Um plano menor marcado para a
    -- renovação passa a valer agora.
    update public.subscriptions set
      status                    = 'authorized',
      current_period_start      = coalesce(current_period_start, now()),
      current_period_end        = greatest(coalesce(current_period_end, now()), now(),
                                           coalesce(v_grant_end, now()))
                                  + interval '30 days' + v_credit,
      grace_until               = null,
      messages_used_this_period = 0,
      quota_alert_sent_at       = null,
      quota_warning_sent_at     = null,
      plan_id                   = coalesce(next_plan_id, plan_id),
      next_plan_id              = null
    where id = p_subscription_id;
  else
    -- Só a primeira recusa do ciclo abre a tolerância: as novas tentativas do Mercado Pago não
    -- empurram o prazo de bloqueio para mais longe. E só para quem já teve um mês pago: a
    -- recusa da primeira cobrança não libera o painel.
    update public.subscriptions set
      grace_until = coalesce(grace_until, now() + interval '3 days')
    where id = p_subscription_id
      and current_period_end is not null;
  end if;

  return true;
end;
$$;

-- 3) -------------------------------------------------------------------
alter table public.clinic_members
  add column if not exists weekly_summary boolean not null default true;

-- 4) -------------------------------------------------------------------
create table if not exists public.clinic_admin_notes (
  clinic_id   uuid primary key references public.clinics (id) on delete cascade,
  note        text not null default '' check (char_length(note) <= 5000),
  updated_at  timestamptz not null default now(),
  updated_by  uuid references auth.users (id) on delete set null
);

alter table public.clinic_admin_notes enable row level security;
revoke all on public.clinic_admin_notes from anon, authenticated;
grant select on public.clinic_admin_notes to authenticated;
-- Só a equipe LumenzIA lê; quem grava é o servidor, depois de conferir que é admin.
drop policy if exists "admins veem as notas internas" on public.clinic_admin_notes;
create policy "admins veem as notas internas" on public.clinic_admin_notes
  for select to authenticated using ((select public.is_admin()));

-- 5) -------------------------------------------------------------------
create table if not exists public.system_alert_log (
  id          bigint generated always as identity primary key,
  kind        text not null,
  scope       text not null default '',
  clinic_id   uuid references public.clinics (id) on delete set null,
  detail      text not null,
  -- virou e-mail (true) ou ficou só contado, dentro da janela de repetição (false)
  emailed     boolean not null default false,
  created_at  timestamptz not null default now()
);

create index if not exists system_alert_log_created_at_idx on public.system_alert_log (created_at desc);

alter table public.system_alert_log enable row level security;
revoke all on public.system_alert_log from anon, authenticated;
grant select on public.system_alert_log to authenticated;
drop policy if exists "admins veem o histórico de avisos" on public.system_alert_log;
create policy "admins veem o histórico de avisos" on public.system_alert_log
  for select to authenticated using ((select public.is_admin()));

-- 6) -------------------------------------------------------------------
-- pg_cron roda em UTC: 11:00 UTC = 08:00 em Brasília, toda segunda-feira.
select cron.schedule('lumenzia-resumo-semanal', '0 11 * * 1',
  $$select public.invoke_cron_route('/api/cron/resumo')$$);
select cron.schedule('lumenzia-limpeza-avisos', '50 9 * * *',
  $$delete from public.system_alert_log where created_at < now() - interval '90 days'$$);
