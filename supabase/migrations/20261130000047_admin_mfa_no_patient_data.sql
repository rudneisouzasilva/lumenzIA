-- =====================================================================
-- 0047: proteção do /admin
--
--  1) A equipe LumenzIA deixa de ler dados de pacientes pelo banco. Nenhuma tela do /admin usa
--     conversas, mensagens, contatos, agendamentos, retomadas, histórico do funil, registro de
--     agendamentos ou análises da IA; a permissão sobrava. Agora só quem é da clínica vê.
--  2) Verificação em duas etapas (2FA): as funções que liberam dados e ações do /admin
--     (is_admin, admin_can, is_admin_owner) só valem com a sessão confirmada pelo código do app
--     autenticador (aal2). Uma senha de admin vazada, sozinha, não abre nada.
--     is_lumenzia_team e admin_my_areas continuam sem exigir: só dizem "é da equipe" e quais
--     abas (para mandar a pessoa à tela do código), sem liberar dados.
--
-- Pode rodar mais de uma vez.
-- =====================================================================

-- 1) Pacientes: só a clínica ---------------------------------------------------------------
drop policy if exists "membros veem as conversas" on public.conversations;
create policy "membros veem as conversas" on public.conversations
  for select to authenticated
  using (public.member_can_any(clinic_id, array['conversas', 'funil', 'relatorios', 'retomadas', 'agenda']));

drop policy if exists "membros veem as mensagens" on public.messages;
create policy "membros veem as mensagens" on public.messages
  for select to authenticated
  using (public.member_can_any(clinic_id, array['conversas', 'funil', 'relatorios']));

drop policy if exists "membros veem os agendamentos" on public.appointments;
create policy "membros veem os agendamentos" on public.appointments
  for select to authenticated
  using (public.member_can_any(clinic_id, array['conversas', 'funil', 'relatorios', 'retomadas', 'agenda']));

drop policy if exists "membros veem os contatos" on public.contacts;
create policy "membros veem os contatos" on public.contacts
  for select to authenticated
  using (public.member_can_any(clinic_id, array['conversas', 'funil', 'relatorios', 'retomadas', 'agenda']));

drop policy if exists "membros veem as retomadas" on public.follow_ups;
create policy "membros veem as retomadas" on public.follow_ups
  for select to authenticated
  using (public.member_can_any(clinic_id, array['conversas', 'funil', 'relatorios', 'retomadas', 'agenda']));

drop policy if exists "membros veem o histórico do funil" on public.contact_stage_history;
create policy "membros veem o histórico do funil" on public.contact_stage_history
  for select to authenticated
  using (public.member_can_any(clinic_id, array['conversas', 'funil', 'relatorios', 'retomadas', 'agenda']));

drop policy if exists "membros veem o registro de agendamentos" on public.appointment_log;
create policy "membros veem o registro de agendamentos" on public.appointment_log
  for select to authenticated
  using (public.is_clinic_member(clinic_id));

drop policy if exists "membros veem as análises" on public.ai_insights;
create policy "membros veem as análises" on public.ai_insights
  for select to authenticated
  using (public.is_clinic_member(clinic_id));

-- 2) 2FA ---------------------------------------------------------------------------------
-- A sessão de quem está logado passou pelo código do app autenticador?
create or replace function public.admin_mfa_ok()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2';
$$;

revoke execute on function public.admin_mfa_ok() from public, anon;
grant execute on function public.admin_mfa_ok() to authenticated, service_role;

create or replace function public.is_admin_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.admin_mfa_ok() and coalesce(
    (select p.is_admin and p.admin_areas is null from public.profiles p where p.id = (select auth.uid())),
    false
  );
$$;

create or replace function public.admin_can(p_area text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.admin_mfa_ok() and coalesce(
    (select p.is_admin and (p.admin_areas is null or p_area = any (p.admin_areas))
       from public.profiles p where p.id = (select auth.uid())),
    false
  );
$$;

-- is_admin() = admin_can('clientes'): já passa a exigir o código.

-- Planos (inclusive inativos) e nomes dos colegas: também só com o código.
drop policy if exists "equipe vê todos os planos" on public.plans;
create policy "equipe vê todos os planos" on public.plans
  for select to authenticated
  using ((select public.is_lumenzia_team()) and (select public.admin_mfa_ok()));

drop policy if exists "equipe vê os colegas da equipe" on public.profiles;
create policy "equipe vê os colegas da equipe" on public.profiles
  for select to authenticated
  using (is_admin and (select public.is_lumenzia_team()) and (select public.admin_mfa_ok()));
