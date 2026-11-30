-- =====================================================================
-- 0049: acompanhar se a clínica usa o sistema
--
-- Guarda quando cada pessoa da clínica abriu o painel pela última vez (no máximo uma gravação por
-- hora) e leva isso, junto com agenda e última conversa, para as abas Clientes e Vendas. O
-- "último acesso" junta o último login e a última vez que o painel foi aberto, porque quem deixa
-- o painel instalado no celular quase nunca faz login de novo. Acessos da equipe LumenzIA não
-- contam.
--
-- Pode rodar mais de uma vez.
-- =====================================================================

alter table public.clinic_members
  add column if not exists last_seen_at timestamptz;

comment on column public.clinic_members.last_seen_at is
  'Última vez que a pessoa abriu o painel da clínica (gravado no máximo uma vez por hora).';

-- Chamada pelo painel a cada tela; só grava se a última marca tem mais de uma hora.
create or replace function public.panel_seen()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.clinic_members
     set last_seen_at = now()
   where user_id = (select auth.uid())
     and (last_seen_at is null or last_seen_at < now() - interval '1 hour');
$$;

revoke execute on function public.panel_seen() from public, anon;
grant execute on function public.panel_seen() to authenticated, service_role;

-- Ficha da clínica: "Último acesso" passa a contar também o painel aberto sem novo login.
create or replace function public.admin_clinic_members(p_clinic_id uuid)
returns table (
  user_id    uuid,
  full_name  text,
  email      text,
  phone      text,
  role       public.member_role,
  is_admin   boolean,
  created_at timestamptz,
  last_sign_in_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'acesso restrito à equipe LumenzIA' using errcode = '42501';
  end if;

  return query
  select m.user_id, p.full_name, u.email::text, p.phone, m.role, p.is_admin, m.created_at,
         nullif(greatest(coalesce(u.last_sign_in_at, '-infinity'), coalesce(m.last_seen_at, '-infinity')), '-infinity')
    from public.clinic_members m
    join public.profiles p on p.id = m.user_id
    join auth.users u on u.id = m.user_id
   where m.clinic_id = p_clinic_id
   order by m.role, m.created_at;
end;
$$;

-- Clientes: último acesso ao painel (mudar o retorno exige recriar a função).
drop function if exists public.admin_clinics();
create function public.admin_clinics()
returns table (
  id                     uuid,
  name                   text,
  created_at             timestamptz,
  is_active              boolean,
  whatsapp_phone_number_id text,
  whatsapp_display_phone text,
  owner_name             text,
  owner_email            text,
  owner_phone            text,
  members                bigint,
  plan_name              text,
  subscription_status    public.subscription_status,
  current_period_end     timestamptz,
  grace_until            timestamptz,
  messages_used          integer,
  message_quota          integer,
  last_message_at        timestamptz,
  is_grant               boolean,
  is_internal            boolean,
  last_panel_access      timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.is_admin() or public.admin_can('cortesias')) then
    raise exception 'acesso restrito à equipe LumenzIA' using errcode = '42501';
  end if;

  return query
  select c.id, c.name, c.created_at, c.is_active, c.whatsapp_phone_number_id,
         c.whatsapp_display_phone,
         owner.full_name, owner.email::text, owner.phone,
         (select count(*) from public.clinic_members m where m.clinic_id = c.id),
         sub.plan_name, sub.status, sub.current_period_end, sub.grace_until,
         sub.messages_used_this_period, sub.message_quota,
         (select max(cv.last_message_at) from public.conversations cv where cv.clinic_id = c.id),
         sub.is_grant,
         c.is_internal,
         (select max(greatest(coalesce(m.last_seen_at, '-infinity'), coalesce(u.last_sign_in_at, '-infinity')))
            filter (where m.last_seen_at is not null or u.last_sign_in_at is not null)
            from public.clinic_members m join auth.users u on u.id = m.user_id
           where m.clinic_id = c.id and not exists (select 1 from public.profiles p where p.id = m.user_id and p.is_admin))
    from public.clinics c
    left join lateral (
      select p.full_name, u.email, p.phone
        from public.clinic_members m
        join public.profiles p on p.id = m.user_id
        join auth.users u on u.id = m.user_id
       where m.clinic_id = c.id and m.role = 'owner'
       order by m.created_at
       limit 1
    ) owner on true
    left join lateral (
      select pl.name as plan_name, s.status, s.current_period_end, s.grace_until,
             s.messages_used_this_period, pl.message_quota, s.is_grant
        from public.subscriptions s
        join public.plans pl on pl.id = s.plan_id
       where s.clinic_id = c.id
       order by greatest(coalesce(s.current_period_end, '-infinity'),
                         coalesce(s.grace_until, '-infinity')) desc,
                s.created_at desc
       limit 1
    ) sub on true
   order by c.created_at desc;
end;
$$;

revoke execute on function public.admin_clinics() from public, anon;
grant execute on function public.admin_clinics() to authenticated, service_role;

-- Vendas: agenda, última conversa e último acesso ao painel.
drop function if exists public.admin_sales();
create function public.admin_sales()
returns table (
  id                    uuid,
  name                  text,
  created_at            timestamptz,
  owner_name            text,
  owner_email           text,
  owner_phone           text,
  plan_name             text,
  plan_price_cents      integer,
  subscription_status   public.subscription_status,
  current_period_end    timestamptz,
  grace_until           timestamptz,
  is_grant              boolean,
  whatsapp_connected    boolean,
  instagram_connected   boolean,
  assistant_on          boolean,
  messages_used         integer,
  message_quota         integer,
  assigned_to           uuid,
  next_contact_on       date,
  note                  text,
  sold_by               uuid,
  sold_at               timestamptz,
  agenda_connected      boolean,
  agenda_in_use         boolean,
  last_message_at       timestamptz,
  last_panel_access     timestamptz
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
  select c.id, c.name, c.created_at,
         owner.full_name, owner.email::text, owner.phone,
         sub.plan_name, sub.price_cents, sub.status, sub.current_period_end, sub.grace_until,
         sub.is_grant,
         c.whatsapp_phone_number_id is not null,
         exists (select 1 from public.instagram_accounts ia where ia.clinic_id = c.id and ia.status = 'ativo'),
         c.is_active,
         sub.messages_used_this_period, sub.message_quota,
         f.assigned_to, f.next_contact_on, coalesce(f.note, ''), f.sold_by, f.sold_at,
         (exists (select 1 from public.google_accounts g where g.clinic_id = c.id and g.status = 'ativo')
          or exists (select 1 from public.clinica_experts_accounts ce where ce.clinic_id = c.id and ce.status = 'ativo')
          or exists (select 1 from public.integrations i where i.clinic_id = c.id and i.enabled and i.mode in ('webhook', 'custom'))),
         (exists (select 1 from public.google_accounts g where g.clinic_id = c.id and g.status = 'ativo')
          or exists (select 1 from public.clinica_experts_accounts ce where ce.clinic_id = c.id and ce.status = 'ativo')
          or exists (select 1 from public.integrations i where i.clinic_id = c.id and i.enabled and i.mode in ('webhook', 'custom')))
           and exists (select 1 from public.integrations i where i.clinic_id = c.id and i.enabled),
         (select max(cv.last_message_at) from public.conversations cv where cv.clinic_id = c.id),
         (select max(greatest(coalesce(m.last_seen_at, '-infinity'), coalesce(u.last_sign_in_at, '-infinity')))
            filter (where m.last_seen_at is not null or u.last_sign_in_at is not null)
            from public.clinic_members m join auth.users u on u.id = m.user_id
           where m.clinic_id = c.id and not exists (select 1 from public.profiles p where p.id = m.user_id and p.is_admin))
    from public.clinics c
    left join public.sales_followups f on f.clinic_id = c.id
    left join lateral (
      select p.full_name, u.email, p.phone
        from public.clinic_members m
        join public.profiles p on p.id = m.user_id
        join auth.users u on u.id = m.user_id
       where m.clinic_id = c.id and m.role = 'owner'
       order by m.created_at
       limit 1
    ) owner on true
    left join lateral (
      select pl.name as plan_name, pl.price_cents, s.status, s.current_period_end, s.grace_until,
             s.messages_used_this_period, pl.message_quota, s.is_grant
        from public.subscriptions s
        join public.plans pl on pl.id = s.plan_id
       where s.clinic_id = c.id
       order by greatest(coalesce(s.current_period_end, '-infinity'),
                         coalesce(s.grace_until, '-infinity')) desc,
                s.created_at desc
       limit 1
    ) sub on true
   where not c.is_internal
   order by c.created_at desc;
end;
$$;

revoke execute on function public.admin_sales() from public, anon;
grant execute on function public.admin_sales() to authenticated, service_role;
