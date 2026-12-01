-- =====================================================================
-- 0050: cupons, descontos e margem do vendedor
--
-- 1) Margem do vendedor: limites que o dono principal define para cada pessoa da equipe
--    (desconto máximo, por quantos meses, dias de acesso liberado, cupons ativos). O dono não tem
--    limite. Pedido acima do limite não é bloqueado: vira um pedido de aprovação para o dono.
-- 2) Cupons: código (e link /cadastro?cupom=CÓDIGO) que dá acesso liberado por alguns dias ou
--    desconto em % por alguns meses (ou enquanto assinar). Validade, limite de usos e planos.
-- 3) Descontos para quem já assina (ou mais dias para quem ainda não paga), pedidos na aba
--    Vendas. O servidor aplica no Mercado Pago e volta ao preço cheio sozinho depois dos meses.
--
-- Tudo passa por funções que conferem a aba Vendas e os limites aqui no banco: o navegador não
-- lê nem grava estas tabelas direto.
--
-- Pode rodar mais de uma vez.
-- =====================================================================

-- 1) Margem do vendedor ------------------------------------------------
create table if not exists public.seller_limits (
  user_id            uuid primary key references public.profiles (id) on delete cascade,
  max_percent        integer not null default 10 check (max_percent between 0 and 100),
  max_months         integer not null default 3 check (max_months between 0 and 36),
  max_grant_days     integer not null default 14 check (max_grant_days between 0 and 365),
  max_active_coupons integer not null default 5 check (max_active_coupons between 0 and 100),
  updated_at         timestamptz not null default now(),
  updated_by         uuid references public.profiles (id) on delete set null
);

alter table public.seller_limits enable row level security;
revoke all on public.seller_limits from anon, authenticated;
grant all on public.seller_limits to service_role;

-- 2) Cupons ------------------------------------------------------------
create table if not exists public.coupons (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique check (code ~ '^[A-Z0-9-]{3,30}$'),
  kind          text not null check (kind in ('acesso', 'desconto')),
  -- acesso liberado
  grant_days    integer check (grant_days between 1 and 365),
  grant_plan_id bigint references public.plans (id),
  -- desconto (months null = enquanto assinar)
  percent_off   integer check (percent_off between 1 and 100),
  months        integer check (months between 1 and 36),
  plan_codes    text[], -- null = todos os planos
  expires_at    timestamptz,
  max_uses      integer check (max_uses >= 1),
  uses          integer not null default 0,
  status        text not null default 'ativo' check (status in ('ativo', 'pendente', 'recusado', 'pausado')),
  note          text not null default '' check (char_length(note) <= 500),
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  decided_by    uuid references public.profiles (id) on delete set null,
  decided_at    timestamptz,
  constraint coupons_kind_fields check (
    (kind = 'acesso' and grant_days is not null and grant_plan_id is not null and percent_off is null)
    or (kind = 'desconto' and percent_off is not null and grant_days is null)
  )
);

create table if not exists public.coupon_redemptions (
  id         uuid primary key default gen_random_uuid(),
  coupon_id  uuid not null references public.coupons (id) on delete cascade,
  clinic_id  uuid not null references public.clinics (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (coupon_id, clinic_id)
);

alter table public.coupons enable row level security;
alter table public.coupon_redemptions enable row level security;
revoke all on public.coupons from anon, authenticated;
revoke all on public.coupon_redemptions from anon, authenticated;
grant all on public.coupons to service_role;
grant all on public.coupon_redemptions to service_role;

-- Cupom de desconto aplicado pela clínica, esperando a assinatura (o navegador só lê).
alter table public.clinics
  add column if not exists pending_coupon_id uuid references public.coupons (id) on delete set null;

-- 3) Descontos pedidos para uma clínica --------------------------------
create table if not exists public.discounts (
  id           uuid primary key default gen_random_uuid(),
  clinic_id    uuid not null references public.clinics (id) on delete cascade,
  kind         text not null check (kind in ('desconto', 'dias')),
  percent      integer check (percent between 1 and 100),
  months       integer check (months between 1 and 36), -- null = enquanto assinar
  days         integer check (days between 1 and 365),
  plan_id      bigint references public.plans (id),
  note         text not null default '' check (char_length(note) <= 500),
  status       text not null default 'pendente'
                 check (status in ('pendente', 'aprovado', 'aplicado', 'recusado', 'erro')),
  error        text,
  requested_by uuid references public.profiles (id) on delete set null,
  decided_by   uuid references public.profiles (id) on delete set null,
  decided_at   timestamptz,
  applied_at   timestamptz,
  created_at   timestamptz not null default now(),
  constraint discounts_kind_fields check (
    (kind = 'desconto' and percent is not null and days is null)
    or (kind = 'dias' and days is not null and percent is null)
  )
);

alter table public.discounts enable row level security;
revoke all on public.discounts from anon, authenticated;
grant all on public.discounts to service_role;

-- Desconto em vigor numa assinatura. Conta as cobranças aprovadas desde discount_started_at; ao
-- chegar em discount_months, o servidor volta o valor ao preço cheio.
alter table public.subscriptions
  add column if not exists discount_percent    integer check (discount_percent between 1 and 100),
  add column if not exists discount_months     integer,
  add column if not exists discount_started_at timestamptz,
  add column if not exists discount_coupon_id  uuid references public.coupons (id) on delete set null,
  add column if not exists discount_id         uuid references public.discounts (id) on delete set null;

-- 4) Funções -----------------------------------------------------------
-- Limites de quem está logado. O dono principal não tem limite.
create or replace function public.admin_seller_limits_get()
returns table (
  unlimited          boolean,
  max_percent        integer,
  max_months         integer,
  max_grant_days     integer,
  max_active_coupons integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.admin_can('vendas') then
    raise exception 'acesso restrito à aba Vendas' using errcode = '42501';
  end if;
  if public.is_admin_owner() then
    return query select true, 100, 36, 365, 100;
    return;
  end if;
  return query
  select false, coalesce(l.max_percent, 10), coalesce(l.max_months, 3),
         coalesce(l.max_grant_days, 14), coalesce(l.max_active_coupons, 5)
    from (select 1) one
    left join public.seller_limits l on l.user_id = (select auth.uid());
end;
$$;

-- Limites de toda a equipe (tela Quem acessa, só o dono).
create or replace function public.admin_seller_limits_all()
returns table (
  user_id            uuid,
  max_percent        integer,
  max_months         integer,
  max_grant_days     integer,
  max_active_coupons integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin_owner() then
    raise exception 'só o dono principal vê a margem da equipe' using errcode = '42501';
  end if;
  return query
  select p.id, coalesce(l.max_percent, 10), coalesce(l.max_months, 3),
         coalesce(l.max_grant_days, 14), coalesce(l.max_active_coupons, 5)
    from public.profiles p
    left join public.seller_limits l on l.user_id = p.id
   where p.is_admin and p.admin_areas is not null;
end;
$$;

create or replace function public.admin_seller_limits_set(
  p_user_id uuid, p_max_percent integer, p_max_months integer,
  p_max_grant_days integer, p_max_active_coupons integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  if not public.is_admin_owner() then
    raise exception 'só o dono principal muda a margem da equipe' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id and is_admin and admin_areas is not null) then
    raise exception 'pessoa não encontrada na equipe' using errcode = 'P0002';
  end if;

  insert into public.seller_limits as l (user_id, max_percent, max_months, max_grant_days, max_active_coupons, updated_at, updated_by)
  values (p_user_id, p_max_percent, p_max_months, p_max_grant_days, p_max_active_coupons, now(), (select auth.uid()))
  on conflict (user_id) do update set
    max_percent = excluded.max_percent, max_months = excluded.max_months,
    max_grant_days = excluded.max_grant_days, max_active_coupons = excluded.max_active_coupons,
    updated_at = now(), updated_by = excluded.updated_by;

  select u.email::text into v_email from auth.users u where u.id = p_user_id;
  insert into public.admin_audit_log (admin_id, clinic_id, action, details)
  values ((select auth.uid()), null, 'margem.alterada',
          coalesce(v_email, p_user_id::text) || ': até ' || p_max_percent || '% por ' || p_max_months
          || ' meses, ' || p_max_grant_days || ' dias liberados, ' || p_max_active_coupons || ' cupons ativos');
end;
$$;

-- Cria um cupom. Dentro da margem de quem cria, já fica ativo; acima, fica pendente até o dono
-- aprovar. Desconto sem prazo (enquanto assinar) sempre precisa do dono. Devolve o status.
create or replace function public.admin_coupon_create(
  p_code text, p_kind text, p_percent integer, p_months integer,
  p_grant_days integer, p_grant_plan_code text, p_plan_codes text[],
  p_expires_at timestamptz, p_max_uses integer, p_note text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lim    record;
  v_code   text := upper(trim(p_code));
  v_plan   bigint;
  v_active integer;
  v_status text := 'ativo';
begin
  if not public.admin_can('vendas') then
    raise exception 'acesso restrito à aba Vendas' using errcode = '42501';
  end if;
  select * into v_lim from public.admin_seller_limits_get();

  if v_code !~ '^[A-Z0-9-]{3,30}$' then
    raise exception 'código inválido: use de 3 a 30 letras, números ou hífen' using errcode = '22023';
  end if;
  if exists (select 1 from public.coupons where code = v_code) then
    raise exception 'já existe um cupom com esse código' using errcode = '23505';
  end if;
  if p_plan_codes is not null and exists (
    select 1 from unnest(p_plan_codes) c
     where not exists (select 1 from public.plans pl where pl.code = c and pl.active)
  ) then
    raise exception 'plano desconhecido' using errcode = '22023';
  end if;

  if p_kind = 'acesso' then
    select id into v_plan from public.plans where code = p_grant_plan_code and active;
    if v_plan is null then
      raise exception 'escolha o plano do acesso liberado' using errcode = '22023';
    end if;
    if p_grant_days is null or p_grant_days < 1 then
      raise exception 'informe os dias de acesso' using errcode = '22023';
    end if;
    if p_grant_days > v_lim.max_grant_days then v_status := 'pendente'; end if;
  elsif p_kind = 'desconto' then
    if p_percent is null or p_percent < 1 or p_percent > 100 then
      raise exception 'informe o desconto em %%' using errcode = '22023';
    end if;
    if p_percent > v_lim.max_percent then v_status := 'pendente'; end if;
    if p_months is null then
      if not v_lim.unlimited then v_status := 'pendente'; end if;
    elsif p_months > v_lim.max_months then
      v_status := 'pendente';
    end if;
  else
    raise exception 'tipo de cupom inválido' using errcode = '22023';
  end if;

  select count(*) into v_active from public.coupons
   where created_by = (select auth.uid()) and status in ('ativo', 'pendente')
     and (expires_at is null or expires_at > now())
     and (max_uses is null or uses < max_uses);
  if v_active >= v_lim.max_active_coupons then v_status := 'pendente'; end if;

  insert into public.coupons (code, kind, grant_days, grant_plan_id, percent_off, months, plan_codes,
                              expires_at, max_uses, status, note, created_by,
                              decided_by, decided_at)
  values (v_code, p_kind,
          case when p_kind = 'acesso' then p_grant_days end, v_plan,
          case when p_kind = 'desconto' then p_percent end,
          case when p_kind = 'desconto' then p_months end,
          case when p_kind = 'desconto' then p_plan_codes end,
          p_expires_at, p_max_uses, v_status, coalesce(trim(p_note), ''), (select auth.uid()),
          case when v_status = 'ativo' then (select auth.uid()) end,
          case when v_status = 'ativo' then now() end);

  insert into public.admin_audit_log (admin_id, clinic_id, action, details)
  values ((select auth.uid()), null,
          case when v_status = 'ativo' then 'cupom.criado' else 'cupom.pedido' end,
          v_code || case when p_kind = 'acesso' then ': ' || p_grant_days || ' dias liberados'
                         else ': ' || p_percent || '% ' || coalesce('por ' || p_months || ' meses', 'enquanto assinar') end
          || case when v_status = 'pendente' then ' (aguardando aprovação)' else '' end);
  return v_status;
end;
$$;

-- Pausa, reativa, aprova ou recusa um cupom. Quem criou só pausa e reativa o próprio (se já foi
-- aprovado); aprovar e recusar é do dono.
create or replace function public.admin_coupon_set_status(p_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_coupon public.coupons;
  v_owner  boolean := public.is_admin_owner();
begin
  if not public.admin_can('vendas') then
    raise exception 'acesso restrito à aba Vendas' using errcode = '42501';
  end if;
  select * into v_coupon from public.coupons where id = p_id for update;
  if v_coupon.id is null then
    raise exception 'cupom não encontrado' using errcode = 'P0002';
  end if;
  if p_status not in ('ativo', 'pausado', 'recusado') then
    raise exception 'situação inválida' using errcode = '22023';
  end if;

  if not v_owner then
    if v_coupon.created_by is distinct from (select auth.uid())
       or not ((v_coupon.status = 'ativo' and p_status = 'pausado')
               or (v_coupon.status = 'pausado' and p_status = 'ativo')) then
      raise exception 'só o dono aprova ou muda cupons de outras pessoas' using errcode = '42501';
    end if;
  end if;

  update public.coupons
     set status = p_status,
         decided_by = case when v_coupon.status = 'pendente' then (select auth.uid()) else decided_by end,
         decided_at = case when v_coupon.status = 'pendente' then now() else decided_at end
   where id = p_id;

  insert into public.admin_audit_log (admin_id, clinic_id, action, details)
  values ((select auth.uid()), null,
          case when v_coupon.status = 'pendente' and p_status = 'ativo' then 'cupom.aprovado'
               when p_status = 'recusado' then 'cupom.recusado'
               when p_status = 'pausado' then 'cupom.pausado' else 'cupom.reativado' end,
          v_coupon.code);
end;
$$;

-- Cupons com quem criou, usos e quantas clínicas viraram pagantes.
create or replace function public.admin_coupons()
returns table (
  id              uuid,
  code            text,
  kind            text,
  grant_days      integer,
  grant_plan_name text,
  percent_off     integer,
  months          integer,
  plan_codes      text[],
  expires_at      timestamptz,
  max_uses        integer,
  uses            integer,
  status          text,
  note            text,
  created_by      uuid,
  created_by_name text,
  created_at      timestamptz,
  paying          bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.admin_can('vendas') then
    raise exception 'acesso restrito à aba Vendas' using errcode = '42501';
  end if;
  return query
  select c.id, c.code, c.kind, c.grant_days, gp.name, c.percent_off, c.months, c.plan_codes,
         c.expires_at, c.max_uses, c.uses, c.status, c.note, c.created_by, p.full_name, c.created_at,
         (select count(*) from public.coupon_redemptions r
           where r.coupon_id = c.id and exists (
             select 1 from public.subscriptions s
              where s.clinic_id = r.clinic_id and not s.is_grant and s.status <> 'pending'
                and greatest(coalesce(s.current_period_end, '-infinity'), coalesce(s.grace_until, '-infinity')) > now()))
    from public.coupons c
    left join public.plans gp on gp.id = c.grant_plan_id
    left join public.profiles p on p.id = c.created_by
   order by (c.status = 'pendente') desc, c.created_at desc;
end;
$$;

-- A dona da clínica usa um cupom (link do cadastro ou código digitado na assinatura).
create or replace function public.redeem_coupon(p_code text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_clinic uuid;
  v_coupon public.coupons;
  v_paid   public.subscriptions;
  v_grant  uuid;
  v_code   text := upper(trim(coalesce(p_code, '')));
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
  if exists (select 1 from public.coupon_redemptions where coupon_id = v_coupon.id and clinic_id = v_clinic) then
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
  else
    if v_paid.id is not null and v_paid.status <> 'cancelled' then
      raise exception 'este cupom vale para uma assinatura nova; para quem já assina, fale com a LumenzIA'
        using errcode = '22023';
    end if;
    update public.clinics set pending_coupon_id = v_coupon.id where id = v_clinic;
  end if;

  insert into public.coupon_redemptions (coupon_id, clinic_id) values (v_coupon.id, v_clinic);
  update public.coupons set uses = uses + 1 where id = v_coupon.id;

  -- O vendedor que criou o cupom passa a cuidar da clínica na aba Vendas.
  if v_coupon.created_by is not null then
    insert into public.sales_followups (clinic_id, assigned_to, updated_at, updated_by)
    values (v_clinic, v_coupon.created_by, now(), v_coupon.created_by)
    on conflict (clinic_id) do update
      set assigned_to = coalesce(public.sales_followups.assigned_to, excluded.assigned_to);
  end if;

  insert into public.admin_audit_log (admin_id, clinic_id, action, details)
  values (null, v_clinic, 'cupom.usado', v_coupon.code);
  return v_coupon.kind;
end;
$$;

-- Pede um desconto (ou mais dias) para uma clínica. Dentro da margem já sai aprovado (o servidor
-- aplica em seguida); acima, fica pendente para o dono. Devolve id e status.
create or replace function public.admin_discount_request(
  p_clinic_id uuid, p_kind text, p_percent integer, p_months integer, p_days integer, p_note text
)
returns table (id uuid, status text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lim    record;
  v_status text := 'aprovado';
  v_paid   public.subscriptions;
  v_plan   bigint;
  v_id     uuid;
  v_name   text;
begin
  if not public.admin_can('vendas') then
    raise exception 'acesso restrito à aba Vendas' using errcode = '42501';
  end if;
  select * into v_lim from public.admin_seller_limits_get();
  select c.name into v_name from public.clinics c where c.id = p_clinic_id and not c.is_internal;
  if v_name is null then
    raise exception 'clínica não encontrada' using errcode = 'P0002';
  end if;

  select * into v_paid from public.subscriptions s
   where s.clinic_id = p_clinic_id and not s.is_grant and s.status <> 'pending'
     and greatest(coalesce(s.current_period_end, '-infinity'), coalesce(s.grace_until, '-infinity')) > now()
   order by s.current_period_end desc nulls last limit 1;

  if p_kind = 'desconto' then
    if v_paid.id is null or v_paid.status <> 'authorized' then
      raise exception 'a clínica precisa ter uma assinatura paga com renovação ativa' using errcode = '22023';
    end if;
    if p_percent is null or p_percent < 1 or p_percent > 100 then
      raise exception 'informe o desconto em %%' using errcode = '22023';
    end if;
    if p_percent > v_lim.max_percent then v_status := 'pendente'; end if;
    if p_months is null then
      if not v_lim.unlimited then v_status := 'pendente'; end if;
    elsif p_months < 1 then
      raise exception 'informe por quantos meses' using errcode = '22023';
    elsif p_months > v_lim.max_months then
      v_status := 'pendente';
    end if;
  elsif p_kind = 'dias' then
    if v_paid.id is not null then
      raise exception 'a clínica já paga; use desconto' using errcode = '22023';
    end if;
    if p_days is null or p_days < 1 then
      raise exception 'informe os dias' using errcode = '22023';
    end if;
    if p_days > v_lim.max_grant_days then v_status := 'pendente'; end if;
    -- O plano da cortesia em vigor, senão o mais barato à venda.
    select s.plan_id into v_plan from public.subscriptions s
     where s.clinic_id = p_clinic_id and s.is_grant and s.current_period_end > now()
     order by s.current_period_end desc limit 1;
    if v_plan is null then
      select pl.id into v_plan from public.plans pl where pl.active order by pl.price_cents limit 1;
    end if;
  else
    raise exception 'tipo inválido' using errcode = '22023';
  end if;

  insert into public.discounts as d (clinic_id, kind, percent, months, days, plan_id, note, status,
                              requested_by, decided_by, decided_at)
  values (p_clinic_id, p_kind,
          case when p_kind = 'desconto' then p_percent end,
          case when p_kind = 'desconto' then p_months end,
          case when p_kind = 'dias' then p_days end,
          v_plan, coalesce(trim(p_note), ''), v_status, (select auth.uid()),
          case when v_status = 'aprovado' then (select auth.uid()) end,
          case when v_status = 'aprovado' then now() end)
  returning d.id into v_id;

  insert into public.admin_audit_log (admin_id, clinic_id, action, details)
  values ((select auth.uid()), p_clinic_id,
          case when v_status = 'aprovado' then 'desconto.liberado' else 'desconto.pedido' end,
          case when p_kind = 'desconto' then p_percent || '% ' || coalesce('por ' || p_months || ' meses', 'enquanto assinar')
               else p_days || ' dias de acesso' end
          || case when v_status = 'pendente' then ' (aguardando aprovação)' else '' end);
  return query select v_id, v_status;
end;
$$;

-- O dono aprova ou recusa um pedido pendente.
create or replace function public.admin_discount_decide(p_id uuid, p_approve boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_d public.discounts;
begin
  if not public.is_admin_owner() then
    raise exception 'só o dono aprova descontos' using errcode = '42501';
  end if;
  select * into v_d from public.discounts where id = p_id for update;
  if v_d.id is null or v_d.status <> 'pendente' then
    raise exception 'pedido não encontrado ou já decidido' using errcode = 'P0002';
  end if;
  update public.discounts
     set status = case when p_approve then 'aprovado' else 'recusado' end,
         decided_by = (select auth.uid()), decided_at = now()
   where id = p_id;
  insert into public.admin_audit_log (admin_id, clinic_id, action, details)
  values ((select auth.uid()), v_d.clinic_id,
          case when p_approve then 'desconto.aprovado' else 'desconto.recusado' end,
          case when v_d.kind = 'desconto' then v_d.percent || '%' else v_d.days || ' dias' end);
end;
$$;

-- Pedidos de desconto recentes (aba Vendas e aprovações).
create or replace function public.admin_discounts()
returns table (
  id                uuid,
  clinic_id         uuid,
  clinic_name       text,
  kind              text,
  percent           integer,
  months            integer,
  days              integer,
  note              text,
  status            text,
  error             text,
  requested_by      uuid,
  requested_by_name text,
  created_at        timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.admin_can('vendas') then
    raise exception 'acesso restrito à aba Vendas' using errcode = '42501';
  end if;
  return query
  select d.id, d.clinic_id, c.name, d.kind, d.percent, d.months, d.days, d.note, d.status, d.error,
         d.requested_by, p.full_name, d.created_at
    from public.discounts d
    join public.clinics c on c.id = d.clinic_id
    left join public.profiles p on p.id = d.requested_by
   where d.status in ('pendente', 'aprovado', 'erro') or d.created_at > now() - interval '60 days'
   order by (d.status = 'pendente') desc, d.created_at desc
   limit 200;
end;
$$;

revoke execute on function public.admin_seller_limits_get() from public, anon;
revoke execute on function public.admin_seller_limits_all() from public, anon;
revoke execute on function public.admin_seller_limits_set(uuid, integer, integer, integer, integer) from public, anon;
revoke execute on function public.admin_coupon_create(text, text, integer, integer, integer, text, text[], timestamptz, integer, text) from public, anon;
revoke execute on function public.admin_coupon_set_status(uuid, text) from public, anon;
revoke execute on function public.admin_coupons() from public, anon;
revoke execute on function public.redeem_coupon(text) from public, anon;
revoke execute on function public.admin_discount_request(uuid, text, integer, integer, integer, text) from public, anon;
revoke execute on function public.admin_discount_decide(uuid, boolean) from public, anon;
revoke execute on function public.admin_discounts() from public, anon;
grant execute on function public.admin_seller_limits_get() to authenticated, service_role;
grant execute on function public.admin_seller_limits_all() to authenticated, service_role;
grant execute on function public.admin_seller_limits_set(uuid, integer, integer, integer, integer) to authenticated, service_role;
grant execute on function public.admin_coupon_create(text, text, integer, integer, integer, text, text[], timestamptz, integer, text) to authenticated, service_role;
grant execute on function public.admin_coupon_set_status(uuid, text) to authenticated, service_role;
grant execute on function public.admin_coupons() to authenticated, service_role;
grant execute on function public.redeem_coupon(text) to authenticated, service_role;
grant execute on function public.admin_discount_request(uuid, text, integer, integer, integer, text) to authenticated, service_role;
grant execute on function public.admin_discount_decide(uuid, boolean) to authenticated, service_role;
grant execute on function public.admin_discounts() to authenticated, service_role;
