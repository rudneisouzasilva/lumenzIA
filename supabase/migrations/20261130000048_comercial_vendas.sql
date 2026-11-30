-- =====================================================================
-- 0048: parte comercial da LumenzIA
--
-- 1) Clínica interna: a própria LumenzIA vira uma "clínica" do sistema (LumenzIA Comercial), com o
--    WhatsApp e o Instagram da LumenzIA, a IA atendendo os leads e o Funil como CRM. O dono
--    principal marca a clínica como interna no /admin: ela ganha um acesso sem cobrança e sem
--    limite prático de mensagens (plano "interno", que não aparece no site) e sai dos números de
--    Clientes, Faturamento e Cortesias.
-- 2) Aba Vendas no /admin: quem se cadastrou e não assinou, cortesias, cancelamentos, com
--    responsável, próximo contato, anotação e "vendido por". Só dados comerciais, nada de
--    pacientes, então pode ser liberada para o vendedor sem a aba Clientes.
--
-- Pode rodar mais de uma vez.
-- =====================================================================

-- 1) Clínica interna ----------------------------------------------------
alter table public.clinics
  add column if not exists is_internal boolean not null default false;

comment on column public.clinics.is_internal is
  'Clínica da própria LumenzIA (atendimento comercial). Não paga e fica fora dos números do admin. Só o dono principal muda.';
-- Sem grant de update: o navegador não muda esta coluna (só a função abaixo).

-- Plano do acesso interno: não aparece no site nem na troca de plano.
insert into public.plans (code, name, description, price_cents, message_quota, features, highlight, active, sort_order)
values ('interno', 'Interno (LumenzIA)', 'Acesso da clínica interna da LumenzIA.', 0, 1000000, '[]', false, false, 99)
on conflict (code) do update set active = false, price_cents = 0;

-- Marca ou desmarca a clínica interna. Marcar libera o acesso interno até 2099 (ajusta uma
-- cortesia em vigor, se houver); desmarcar encerra esse acesso agora.
create or replace function public.admin_set_internal(p_clinic_id uuid, p_internal boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan bigint;
  v_sub  uuid;
  v_name text;
begin
  if not public.is_admin_owner() then
    raise exception 'só o dono principal marca a clínica interna' using errcode = '42501';
  end if;

  select name into v_name from public.clinics where id = p_clinic_id;
  if v_name is null then
    raise exception 'clínica não encontrada' using errcode = 'P0002';
  end if;

  select id into v_plan from public.plans where code = 'interno';

  if p_internal then
    if exists (
      select 1 from public.subscriptions s
       where s.clinic_id = p_clinic_id and not s.is_grant
         and greatest(coalesce(s.current_period_end, '-infinity'), coalesce(s.grace_until, '-infinity')) > now()
    ) then
      raise exception 'esta clínica tem uma assinatura paga em dia; cancele antes de marcar como interna'
        using errcode = '22023';
    end if;

    update public.clinics set is_internal = true where id = p_clinic_id;

    select s.id into v_sub from public.subscriptions s
     where s.clinic_id = p_clinic_id and s.is_grant and s.current_period_end > now()
     order by s.current_period_end desc limit 1;

    if v_sub is null then
      insert into public.subscriptions (clinic_id, plan_id, status, is_grant, current_period_start,
                                        current_period_end, grant_note, granted_by)
      values (p_clinic_id, v_plan, 'authorized', true, now(), '2099-12-31T00:00:00Z',
              'Clínica interna da LumenzIA', (select auth.uid()));
    else
      update public.subscriptions
         set plan_id = v_plan, current_period_end = '2099-12-31T00:00:00Z',
             grant_note = 'Clínica interna da LumenzIA', granted_by = (select auth.uid())
       where id = v_sub;
    end if;
  else
    update public.clinics set is_internal = false where id = p_clinic_id;
    update public.subscriptions
       set current_period_end = now()
     where clinic_id = p_clinic_id and is_grant and plan_id = v_plan and current_period_end > now();
  end if;

  insert into public.admin_audit_log (admin_id, clinic_id, action, details)
  values ((select auth.uid()), p_clinic_id,
          case when p_internal then 'clinica.interna' else 'clinica.interna_desfeita' end,
          case when p_internal then v_name || ' marcada como clínica interna (sem cobrança).'
               else v_name || ' deixou de ser clínica interna; acesso interno encerrado.' end);
end;
$$;

revoke execute on function public.admin_set_internal(uuid, boolean) from public, anon;
grant execute on function public.admin_set_internal(uuid, boolean) to authenticated, service_role;

-- 2) Aba Vendas na lista de abas ---------------------------------------
alter table public.profiles drop constraint if exists profiles_admin_areas_check;
alter table public.profiles add constraint profiles_admin_areas_check check (
  admin_areas is null
  or (
    cardinality(admin_areas) >= 1
    and admin_areas <@ array['clientes', 'vendas', 'apresentacao', 'faturamento', 'planos', 'cortesias', 'avisos', 'auditoria', 'lancamento']
  )
);

create or replace function public.admin_my_areas()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select case
              when not p.is_admin then '{}'::text[]
              when p.admin_areas is null then array['clientes', 'vendas', 'apresentacao', 'faturamento', 'planos', 'cortesias', 'avisos', 'auditoria', 'lancamento', 'equipe']
              else p.admin_areas
            end
       from public.profiles p where p.id = (select auth.uid())),
    '{}'::text[]
  );
$$;

create or replace function public.admin_team_set(p_email text, p_areas text[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user   uuid;
  v_areas  text[];
  v_target public.profiles;
begin
  if not public.is_admin_owner() then
    raise exception 'só o dono principal gerencia a equipe do admin' using errcode = '42501';
  end if;

  select coalesce(array_agg(distinct a order by a), '{}') into v_areas
    from unnest(p_areas) a where a is not null;
  if cardinality(v_areas) = 0 then
    raise exception 'escolha pelo menos uma aba' using errcode = '22023';
  end if;
  if not v_areas <@ array['clientes', 'vendas', 'apresentacao', 'faturamento', 'planos', 'cortesias', 'avisos', 'auditoria', 'lancamento'] then
    raise exception 'aba desconhecida' using errcode = '22023';
  end if;

  select u.id into v_user from auth.users u where lower(u.email) = lower(trim(p_email)) limit 1;
  if v_user is null then
    return null;
  end if;

  select * into v_target from public.profiles where id = v_user;
  if v_target.is_admin and v_target.admin_areas is null then
    raise exception 'o acesso do dono principal não muda por aqui' using errcode = '42501';
  end if;

  update public.profiles set is_admin = true, admin_areas = v_areas where id = v_user;

  insert into public.admin_audit_log (admin_id, clinic_id, action, details)
  values (
    (select auth.uid()), null,
    case when v_target.is_admin then 'equipe.alterada' else 'equipe.adicionada' end,
    lower(trim(p_email)) || ': ' || array_to_string(v_areas, ', ')
  );
  return v_user;
end;
$$;

-- 3) Acompanhamento de vendas ------------------------------------------
create table if not exists public.sales_followups (
  clinic_id       uuid primary key references public.clinics (id) on delete cascade,
  assigned_to     uuid references public.profiles (id) on delete set null,
  next_contact_on date,
  note            text not null default '' check (char_length(note) <= 2000),
  sold_by         uuid references public.profiles (id) on delete set null,
  sold_at         timestamptz,
  updated_at      timestamptz not null default now(),
  updated_by      uuid references public.profiles (id) on delete set null
);

comment on table public.sales_followups is
  'Aba Vendas do /admin: quem cuida de cada clínica, próximo contato, anotação e quem vendeu.';

alter table public.sales_followups enable row level security;
-- Leitura e escrita só pelas funções abaixo (que conferem a aba Vendas).
revoke all on public.sales_followups from anon, authenticated;
grant all on public.sales_followups to service_role;

-- Lista da aba Vendas: só dados comerciais (dono, plano, canais ligados), nada de pacientes.
create or replace function public.admin_sales()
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
  sold_at               timestamptz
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
         f.assigned_to, f.next_contact_on, coalesce(f.note, ''), f.sold_by, f.sold_at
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

-- Salva o acompanhamento de uma clínica. Responsável e "vendido por" têm de ser da equipe.
create or replace function public.admin_sales_save(
  p_clinic_id uuid,
  p_assigned_to uuid,
  p_next_contact_on date,
  p_note text,
  p_sold_by uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_old  public.sales_followups;
begin
  if not public.admin_can('vendas') then
    raise exception 'acesso restrito à aba Vendas' using errcode = '42501';
  end if;

  select name into v_name from public.clinics where id = p_clinic_id and not is_internal;
  if v_name is null then
    raise exception 'clínica não encontrada' using errcode = 'P0002';
  end if;
  if char_length(coalesce(p_note, '')) > 2000 then
    raise exception 'anotação muito longa' using errcode = '22023';
  end if;
  if (p_assigned_to is not null and not exists (select 1 from public.profiles where id = p_assigned_to and is_admin))
     or (p_sold_by is not null and not exists (select 1 from public.profiles where id = p_sold_by and is_admin)) then
    raise exception 'escolha alguém da equipe LumenzIA' using errcode = '22023';
  end if;

  select * into v_old from public.sales_followups where clinic_id = p_clinic_id;

  insert into public.sales_followups as f (clinic_id, assigned_to, next_contact_on, note, sold_by, sold_at, updated_at, updated_by)
  values (p_clinic_id, p_assigned_to, p_next_contact_on, coalesce(trim(p_note), ''), p_sold_by,
          case when p_sold_by is not null then now() end, now(), (select auth.uid()))
  on conflict (clinic_id) do update set
    assigned_to     = excluded.assigned_to,
    next_contact_on = excluded.next_contact_on,
    note            = excluded.note,
    sold_by         = excluded.sold_by,
    -- A data da venda fica a do primeiro registro; trocar o vendedor não muda o mês da venda.
    sold_at         = case when excluded.sold_by is null then null
                           else coalesce(f.sold_at, now()) end,
    updated_at      = now(),
    updated_by      = excluded.updated_by;

  insert into public.admin_audit_log (admin_id, clinic_id, action, details)
  values ((select auth.uid()), p_clinic_id, 'vendas.atualizada',
          'Acompanhamento de vendas de ' || v_name || ' atualizado'
          || case when p_sold_by is distinct from v_old.sold_by and p_sold_by is not null
                  then ' (venda registrada)' else '' end || '.');
end;
$$;

revoke execute on function public.admin_sales() from public, anon;
revoke execute on function public.admin_sales_save(uuid, uuid, date, text, uuid) from public, anon;
grant execute on function public.admin_sales() to authenticated, service_role;
grant execute on function public.admin_sales_save(uuid, uuid, date, text, uuid) to authenticated, service_role;

-- 4) Clínica interna nas outras abas -----------------------------------
-- Clientes, Faturamento e Cortesias leem is_internal para deixá-la fora das contas.
-- admin_clinics ganha a coluna (mudar o retorno exige recriar a função).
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
  is_internal            boolean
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
         c.is_internal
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
