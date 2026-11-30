-- =====================================================================
-- 0043: equipe do /admin com acesso por aba
--
-- O dono principal (hoje, o Rudnei) dá acesso ao /admin para outras pessoas e escolhe quais abas
-- cada uma pode abrir. A regra vale aqui no banco, não só no menu:
--
--   profiles.is_admin    = faz parte da equipe LumenzIA (pode entrar no /admin)
--   profiles.admin_areas = abas liberadas. Vazio (null) = dono principal: vê tudo e é o único
--                          que mexe na equipe. Quem recebe acesso sempre tem a lista preenchida.
--
-- is_admin() passa a significar "pode ver os dados de todas as clínicas" (aba Clientes). Assim
-- as dezenas de regras que já usavam is_admin() ficam restritas a quem tem Clientes, sem
-- precisar reescrever cada uma. As outras abas ganham regras próprias abaixo.
--
-- Pode rodar mais de uma vez.
-- =====================================================================

-- 1) Abas liberadas ----------------------------------------------------
alter table public.profiles
  add column if not exists admin_areas text[];

alter table public.profiles drop constraint if exists profiles_admin_areas_check;
alter table public.profiles add constraint profiles_admin_areas_check check (
  admin_areas is null
  or (
    cardinality(admin_areas) >= 1
    and admin_areas <@ array['clientes', 'apresentacao', 'faturamento', 'planos', 'cortesias', 'avisos', 'auditoria', 'lancamento']
  )
);

comment on column public.profiles.admin_areas is
  'Abas do /admin liberadas para esta pessoa da equipe. Null com is_admin = dono principal (tudo, inclusive a aba Equipe).';

-- O navegador continua podendo alterar só nome e telefone do próprio perfil (grant por coluna):
-- ninguém se dá abas sozinho.

-- 2) Funções de acesso -------------------------------------------------
-- Faz parte da equipe LumenzIA (qualquer aba).
create or replace function public.is_lumenzia_team()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = (select auth.uid())), false);
$$;

-- Dono principal: equipe sem lista de abas.
create or replace function public.is_admin_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.is_admin and p.admin_areas is null from public.profiles p where p.id = (select auth.uid())),
    false
  );
$$;

-- Pode abrir esta aba do /admin?
create or replace function public.admin_can(p_area text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.is_admin and (p.admin_areas is null or p_area = any (p.admin_areas))
       from public.profiles p where p.id = (select auth.uid())),
    false
  );
$$;

-- Ver os dados de todas as clínicas = aba Clientes. Todas as regras antigas usam esta função.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.admin_can('clientes');
$$;

-- Abas de quem está logado (o dono recebe todas, mais 'equipe'). Vazio = não é da equipe.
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
              when p.admin_areas is null then array['clientes', 'apresentacao', 'faturamento', 'planos', 'cortesias', 'avisos', 'auditoria', 'lancamento', 'equipe']
              else p.admin_areas
            end
       from public.profiles p where p.id = (select auth.uid())),
    '{}'::text[]
  );
$$;

revoke execute on function public.is_lumenzia_team() from public, anon;
revoke execute on function public.is_admin_owner() from public, anon;
revoke execute on function public.admin_can(text) from public, anon;
revoke execute on function public.admin_my_areas() from public, anon;
grant execute on function public.is_lumenzia_team() to authenticated, service_role;
grant execute on function public.is_admin_owner() to authenticated, service_role;
grant execute on function public.admin_can(text) to authenticated, service_role;
grant execute on function public.admin_my_areas() to authenticated, service_role;

-- 3) O que cada aba lê --------------------------------------------------
-- Planos não têm nada sensível: qualquer pessoa da equipe vê todos (inclusive os inativos).
drop policy if exists "equipe vê todos os planos" on public.plans;
create policy "equipe vê todos os planos" on public.plans
  for select to authenticated using ((select public.is_lumenzia_team()));

-- Nome de quem é da equipe (quem liberou uma cortesia, quem fez algo na auditoria).
drop policy if exists "equipe vê os colegas da equipe" on public.profiles;
create policy "equipe vê os colegas da equipe" on public.profiles
  for select to authenticated using (is_admin and (select public.is_lumenzia_team()));

-- Nome da clínica nas abas Faturamento, Cortesias, Avisos de erro e Auditoria.
drop policy if exists "equipe vê o nome das clínicas nas abas dela" on public.clinics;
create policy "equipe vê o nome das clínicas nas abas dela" on public.clinics
  for select to authenticated using (
    (select public.admin_can('faturamento')) or (select public.admin_can('cortesias'))
    or (select public.admin_can('avisos')) or (select public.admin_can('auditoria'))
  );

-- Faturamento e Cortesias: assinaturas. Faturamento: pagamentos.
drop policy if exists "faturamento e cortesias veem as assinaturas" on public.subscriptions;
create policy "faturamento e cortesias veem as assinaturas" on public.subscriptions
  for select to authenticated using (
    (select public.admin_can('faturamento')) or (select public.admin_can('cortesias'))
  );

drop policy if exists "faturamento vê os pagamentos" on public.payments;
create policy "faturamento vê os pagamentos" on public.payments
  for select to authenticated using ((select public.admin_can('faturamento')));

-- Auditoria e Avisos de erro passam a ter aba própria (Clientes continua vendo os avisos de
-- conexão na lista de clientes).
drop policy if exists "admins veem a auditoria" on public.admin_audit_log;
create policy "admins veem a auditoria" on public.admin_audit_log
  for select to authenticated using ((select public.admin_can('auditoria')));

drop policy if exists "admins veem o histórico de avisos" on public.system_alert_log;
create policy "admins veem o histórico de avisos" on public.system_alert_log
  for select to authenticated using (
    (select public.admin_can('avisos')) or (select public.admin_can('clientes'))
  );

-- Os avisos de erro por e-mail vão só para quem cuida deles.
create or replace function public.admin_alert_emails()
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select u.email::text
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.is_admin and (p.admin_areas is null or 'avisos' = any (p.admin_areas))
    and u.email is not null;
$$;

-- Lista de clínicas: aba Clientes e aba Cortesias (para escolher a clínica).
create or replace function public.admin_clinics()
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
  is_grant               boolean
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
         sub.is_grant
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
    -- A assinatura que vale por mais tempo; sem nenhuma em dia, a mais recente.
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

-- 4) Aba Equipe: só o dono principal -----------------------------------
-- Quem é da equipe, com e-mail, abas e último acesso.
create or replace function public.admin_team()
returns table (
  user_id         uuid,
  full_name       text,
  email           text,
  admin_areas     text[],
  is_owner        boolean,
  last_sign_in_at timestamptz,
  invited_pending boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin_owner() then
    raise exception 'só o dono principal gerencia a equipe do admin' using errcode = '42501';
  end if;

  return query
  select p.id, p.full_name, u.email::text, p.admin_areas, p.admin_areas is null,
         u.last_sign_in_at, u.last_sign_in_at is null
    from public.profiles p
    join auth.users u on u.id = p.id
   where p.is_admin
   order by (p.admin_areas is null) desc, p.full_name, u.email;
end;
$$;

-- Dá (ou muda) o acesso de quem já tem login. Devolve o id, ou null se o e-mail não tem conta
-- (aí o servidor manda um convite e chama de novo).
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
  if not v_areas <@ array['clientes', 'apresentacao', 'faturamento', 'planos', 'cortesias', 'avisos', 'auditoria', 'lancamento'] then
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

-- Tira o acesso ao /admin (a conta continua existindo; se for de uma clínica, segue no painel).
create or replace function public.admin_team_remove(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_target public.profiles;
  v_email  text;
begin
  if not public.is_admin_owner() then
    raise exception 'só o dono principal gerencia a equipe do admin' using errcode = '42501';
  end if;

  select * into v_target from public.profiles where id = p_user_id;
  if v_target.id is null or not v_target.is_admin then
    return;
  end if;
  if v_target.admin_areas is null then
    raise exception 'o dono principal não pode ser removido' using errcode = '42501';
  end if;

  update public.profiles set is_admin = false, admin_areas = null where id = p_user_id;

  select u.email::text into v_email from auth.users u where u.id = p_user_id;
  insert into public.admin_audit_log (admin_id, clinic_id, action, details)
  values ((select auth.uid()), null, 'equipe.removida', coalesce(v_email, p_user_id::text));
end;
$$;

revoke execute on function public.admin_team() from public, anon;
revoke execute on function public.admin_team_set(text, text[]) from public, anon;
revoke execute on function public.admin_team_remove(uuid) from public, anon;
grant execute on function public.admin_team() to authenticated, service_role;
grant execute on function public.admin_team_set(text, text[]) to authenticated, service_role;
grant execute on function public.admin_team_remove(uuid) to authenticated, service_role;
