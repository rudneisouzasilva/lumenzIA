-- Uma cobrança aprovada numa assinatura que já foi substituída por um plano maior (o Mercado Pago
-- cobrou o plano antigo antes de o cancelamento chegar) fica registrada, mas não reativa o plano
-- antigo: senão a clínica ficaria com duas assinaturas ativas. Pode ser rodada de novo sem problema.
-- O webhook devolve esse pagamento sozinho e o marca como 'refunded' (fora do faturamento).

alter type public.payment_status add value if not exists 'refunded';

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

  -- Plano antigo já substituído: só o registro do pagamento, sem mexer na assinatura.
  if exists (
    select 1 from public.subscriptions
     where id = p_subscription_id and replaced_by is not null
  ) then
    return true;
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
