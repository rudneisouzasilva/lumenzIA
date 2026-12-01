-- =====================================================================
-- 0053: cupom de desconto só conta como usado quando a assinatura é concluída
--
-- Antes, digitar um cupom de desconto já gastava um uso (coupons.uses) e marcava a clínica como
-- quem usou, mesmo que ela desistisse antes de cadastrar o cartão. Agora:
--  - cupom de acesso (dias liberados) continua contando na hora, porque o acesso entra na hora;
--  - cupom de desconto fica "aplicado" (coupon_redemptions.used_at vazio) e só conta quando a
--    primeira cobrança é aprovada ou, no cupom de 100%, quando o cartão é cadastrado
--    (confirm_coupon_use, chamada pelo servidor);
--  - trocar de cupom de desconto antes de concluir descarta o anterior, que não foi usado;
--  - o cupom aplicado vale só por pouco tempo (clinics.pending_coupon_at; o servidor confere 1
--    hora) e sai ao sair da conta: quem desistir e voltar depois digita o cupom de novo.
--
-- Pode rodar mais de uma vez.
-- =====================================================================

alter table public.coupon_redemptions add column if not exists used_at timestamptz;
alter table public.clinics add column if not exists pending_coupon_at timestamptz;

-- Já existentes: acesso conta; desconto só conta se não está mais pendente na clínica (foi
-- consumido por uma assinatura).
update public.coupon_redemptions r
   set used_at = r.created_at
  from public.coupons c
 where c.id = r.coupon_id and r.used_at is null
   and (c.kind = 'acesso'
        or not exists (select 1 from public.clinics k
                        where k.id = r.clinic_id and k.pending_coupon_id = r.coupon_id));

update public.coupons c
   set uses = (select count(*) from public.coupon_redemptions r
                where r.coupon_id = c.id and r.used_at is not null);

create or replace function public.redeem_coupon(p_code text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_clinic  uuid;
  v_coupon  public.coupons;
  v_paid    public.subscriptions;
  v_grant   uuid;
  v_pending uuid;
  v_code    text := upper(trim(coalesce(p_code, '')));
begin
  select m.clinic_id into v_clinic from public.clinic_members m
   where m.user_id = (select auth.uid()) and m.role = 'owner'
   order by m.created_at limit 1;
  if v_clinic is null then
    raise exception 'só a dona da conta usa cupons' using errcode = '42501';
  end if;
  if exists (select 1 from public.clinics where id = v_clinic and is_internal) then
    raise exception 'cupom inválido' using errcode = 'P0002';
  end if;

  select * into v_coupon from public.coupons where code = v_code for update;
  if v_coupon.id is null or v_coupon.status <> 'ativo' then
    raise exception 'cupom inválido ou pausado' using errcode = 'P0002';
  end if;
  if v_coupon.expires_at is not null and v_coupon.expires_at <= now() then
    raise exception 'este cupom venceu' using errcode = '22023';
  end if;
  if v_coupon.max_uses is not null and v_coupon.uses >= v_coupon.max_uses then
    raise exception 'este cupom já foi usado o número máximo de vezes' using errcode = '22023';
  end if;
  if exists (select 1 from public.coupon_redemptions
              where coupon_id = v_coupon.id and clinic_id = v_clinic and used_at is not null) then
    raise exception 'sua clínica já usou este cupom' using errcode = '22023';
  end if;

  select * into v_paid from public.subscriptions s
   where s.clinic_id = v_clinic and not s.is_grant and s.status <> 'pending'
     and greatest(coalesce(s.current_period_end, '-infinity'), coalesce(s.grace_until, '-infinity')) > now()
   order by s.current_period_end desc nulls last limit 1;

  if v_coupon.kind = 'acesso' then
    if v_paid.id is not null then
      raise exception 'sua clínica já tem uma assinatura paga' using errcode = '22023';
    end if;
    select s.id into v_grant from public.subscriptions s
     where s.clinic_id = v_clinic and s.is_grant and s.current_period_end > now()
     order by s.current_period_end desc limit 1;
    if v_grant is null then
      insert into public.subscriptions (clinic_id, plan_id, status, is_grant, current_period_start,
                                        current_period_end, grant_note, granted_by)
      values (v_clinic, v_coupon.grant_plan_id, 'authorized', true, now(),
              now() + make_interval(days => v_coupon.grant_days), 'Cupom ' || v_coupon.code, v_coupon.created_by);
    else
      update public.subscriptions
         set plan_id = v_coupon.grant_plan_id,
             current_period_end = greatest(current_period_end, now() + make_interval(days => v_coupon.grant_days)),
             grant_note = 'Cupom ' || v_coupon.code
       where id = v_grant;
    end if;
    -- O acesso entra na hora: o uso conta na hora.
    insert into public.coupon_redemptions (coupon_id, clinic_id, used_at)
    values (v_coupon.id, v_clinic, now())
    on conflict (coupon_id, clinic_id) do update set used_at = now();
    update public.coupons set uses = uses + 1 where id = v_coupon.id;
  else
    if v_paid.id is not null and v_paid.status <> 'cancelled' then
      raise exception 'este cupom vale para uma assinatura nova; para quem já assina, fale com a LumenzIA'
        using errcode = '22023';
    end if;
    -- Troca de cupom antes de concluir: o anterior não foi usado.
    select pending_coupon_id into v_pending from public.clinics where id = v_clinic;
    if v_pending is not null and v_pending <> v_coupon.id then
      delete from public.coupon_redemptions
       where coupon_id = v_pending and clinic_id = v_clinic and used_at is null;
    end if;
    update public.clinics set pending_coupon_id = v_coupon.id, pending_coupon_at = now()
     where id = v_clinic;
    -- Só aplicado: conta como usado quando a assinatura é concluída (confirm_coupon_use).
    insert into public.coupon_redemptions (coupon_id, clinic_id)
    values (v_coupon.id, v_clinic)
    on conflict (coupon_id, clinic_id) do nothing;
  end if;

  -- O vendedor que criou o cupom passa a cuidar da clínica na aba Vendas.
  if v_coupon.created_by is not null then
    insert into public.sales_followups (clinic_id, assigned_to, updated_at, updated_by)
    values (v_clinic, v_coupon.created_by, now(), v_coupon.created_by)
    on conflict (clinic_id) do update
      set assigned_to = coalesce(public.sales_followups.assigned_to, excluded.assigned_to);
  end if;

  insert into public.admin_audit_log (admin_id, clinic_id, action, details)
  values (null, v_clinic, case when v_coupon.kind = 'acesso' then 'cupom.usado' else 'cupom.aplicado' end,
          v_coupon.code);
  return v_coupon.kind;
end;
$$;

-- Assinatura concluída com um cupom de desconto: agora sim conta como usado (uma vez só).
-- Só o servidor chama (depois da primeira cobrança aprovada ou do cartão cadastrado no cupom
-- de 100%).
create or replace function public.confirm_coupon_use(p_clinic_id uuid, p_coupon_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_done boolean;
begin
  insert into public.coupon_redemptions (coupon_id, clinic_id, used_at)
  values (p_coupon_id, p_clinic_id, now())
  on conflict (coupon_id, clinic_id) do update set used_at = now()
   where public.coupon_redemptions.used_at is null
  returning true into v_done;
  if v_done then
    update public.coupons set uses = uses + 1 where id = p_coupon_id;
    insert into public.admin_audit_log (admin_id, clinic_id, action, details)
    select null, p_clinic_id, 'cupom.usado', c.code from public.coupons c where c.id = p_coupon_id;
  end if;
  return coalesce(v_done, false);
end;
$$;

revoke execute on function public.confirm_coupon_use(uuid, uuid) from public, anon, authenticated;
grant execute on function public.confirm_coupon_use(uuid, uuid) to service_role;
