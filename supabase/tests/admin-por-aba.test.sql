-- Equipe do /admin com acesso por aba (migração 0043): quem recebe só algumas abas não lê o resto
-- nem pelo banco, ninguém se dá abas sozinho e só o dono principal mexe na equipe. Roda com
-- `supabase test db` (pgTAP), dentro de uma transação desfeita no fim: nada fica gravado.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to public, extensions;

select plan(36);

-- Pessoas: dono principal, alguém só com Faturamento, alguém com Auditoria + Avisos de erro e a
-- dona de uma clínica (sem nada no admin).
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000ad001', 'dono@teste.local', '{}'),
  ('00000000-0000-0000-0000-0000000ad002', 'financeiro@teste.local', '{}'),
  ('00000000-0000-0000-0000-0000000ad003', 'suporte@teste.local', '{}'),
  ('00000000-0000-0000-0000-00000000000a', 'dona-a@teste.local', '{"clinic_name":"Clínica A"}');

update public.profiles set is_admin = true where id = '00000000-0000-0000-0000-0000000ad001';
update public.profiles set is_admin = true, admin_areas = array['faturamento']
 where id = '00000000-0000-0000-0000-0000000ad002';
update public.profiles set is_admin = true, admin_areas = array['auditoria', 'avisos']
 where id = '00000000-0000-0000-0000-0000000ad003';

create schema tests;
grant usage on schema tests to authenticated, anon;
create table tests.ids as
  select (select clinic_id from public.clinic_members where user_id = '00000000-0000-0000-0000-00000000000a') as a;
grant select on tests.ids to authenticated, anon;

-- Um pouco de cada coisa: paciente, conversa, assinatura, pagamento, auditoria e aviso de erro.
insert into public.contacts (clinic_id, phone, name, notes)
select a, '5541999990001', 'Paciente A', 'alergia a lidocaína' from tests.ids;
insert into public.conversations (id, clinic_id, contact_phone) overriding system value select 910001, a, '5541999990001' from tests.ids;
insert into public.messages (conversation_id, clinic_id, role, content, contact_phone)
select 910001, a, 'user', 'quero marcar botox', '5541999990001' from tests.ids;
insert into public.subscriptions (id, clinic_id, plan_id, status, current_period_end)
select '00000000-0000-0000-0000-00000005ad0a', a, (select id from public.plans order by price_cents limit 1), 'authorized', now() + interval '10 days'
from tests.ids;
insert into public.payments (subscription_id, provider_payment_id, amount_cents, status)
values ('00000000-0000-0000-0000-00000005ad0a', 'teste-admin-1', 19700, 'approved');
insert into public.admin_audit_log (admin_id, clinic_id, action, details)
select '00000000-0000-0000-0000-0000000ad001', a, 'agenda.editada', 'teste' from tests.ids;
insert into public.system_alert_log (kind, scope, clinic_id, detail)
select 'conexao', 'whatsapp', a, 'caiu' from tests.ids;

-- Tabelas com linhas da clínica `alvo` que quem está logado consegue ver.
create function tests.visible_rows(alvo uuid) returns text[]
language plpgsql security invoker set search_path = '' as $$
declare
  t text;
  n bigint;
  out text[] := '{}';
begin
  for t in
    select c.table_name from information_schema.columns c
    join information_schema.tables tb using (table_schema, table_name)
    where c.table_schema = 'public' and c.column_name = 'clinic_id' and tb.table_type = 'BASE TABLE'
    order by 1
  loop
    begin
      execute format('select count(*) from public.%I where clinic_id = $1', t) using alvo into n;
    exception when insufficient_privilege then n := 0;
    end;
    if n > 0 then out := out || t; end if;
  end loop;
  begin
    select count(*) into n from public.clinics where id = alvo;
    if n > 0 then out := out || 'clinics'::text; end if;
    select count(*) into n from public.payments p join public.subscriptions s on s.id = p.subscription_id where s.clinic_id = alvo;
    if n > 0 then out := out || 'payments'::text; end if;
  exception when insufficient_privilege then null;
  end;
  return out;
end $$;
grant execute on all functions in schema tests to authenticated, anon;

-- aal2 = sessão confirmada pelo código do app autenticador (verificação em duas etapas).
create function tests.login(uid uuid, aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true);
$$;

set local role authenticated;

-- Só Faturamento ------------------------------------------------------
select tests.login('00000000-0000-0000-0000-0000000ad002');
select is(public.admin_my_areas(), array['faturamento'], 'quem tem só Faturamento recebe só essa aba');
select ok(
  (select tests.visible_rows(a) from tests.ids) @> array['subscriptions', 'clinics', 'payments'],
  'Faturamento vê assinaturas, pagamentos e o nome das clínicas'
);
select ok(
  not ((select tests.visible_rows(a) from tests.ids) && array['contacts', 'conversations', 'messages', 'appointments', 'clinic_admin_notes', 'admin_audit_log', 'system_alert_log']),
  'Faturamento não vê pacientes, conversas, notas internas, auditoria nem avisos'
);
select ok(not public.is_admin(), 'Faturamento não conta como acesso aos dados das clínicas');
select throws_ok($$ select * from public.admin_clinics() $$, '42501', null, 'Faturamento não abre a lista de clientes');
select throws_ok(
  $$ select * from public.admin_clinic_members((select a from tests.ids)) $$,
  '42501', null, 'Faturamento não vê a equipe (e-mails) de uma clínica'
);
select throws_ok($$ select * from public.admin_team() $$, '42501', null, 'Faturamento não vê quem é da equipe do admin');
select throws_ok(
  $$ select public.admin_team_set('financeiro@teste.local', array['clientes']) $$,
  '42501', null, 'ninguém além do dono se dá mais abas'
);
select throws_ok(
  $$ update public.profiles set admin_areas = null where id = '00000000-0000-0000-0000-0000000ad002' $$,
  '42501', null, 'ninguém vira dono principal mexendo no próprio perfil'
);
select throws_ok(
  $$ select public.admin_team_remove('00000000-0000-0000-0000-0000000ad003') $$,
  '42501', null, 'Faturamento não tira o acesso de colegas'
);

-- Auditoria + Avisos de erro -------------------------------------------
select tests.login('00000000-0000-0000-0000-0000000ad003');
select ok(
  (select tests.visible_rows(a) from tests.ids) @> array['admin_audit_log', 'system_alert_log'],
  'Auditoria e Avisos de erro veem as próprias abas'
);
select ok(
  not ((select tests.visible_rows(a) from tests.ids) && array['contacts', 'conversations', 'messages', 'subscriptions', 'payments']),
  'Auditoria e Avisos de erro não veem pacientes nem cobrança'
);

-- Dona de clínica, sem nada no admin -------------------------------------
select tests.login('00000000-0000-0000-0000-00000000000a');
select is(public.admin_my_areas(), '{}'::text[], 'dona de clínica não tem nenhuma aba do admin');
select ok(not public.is_lumenzia_team(), 'dona de clínica não é da equipe LumenzIA');
select throws_ok($$ select * from public.admin_team() $$, '42501', null, 'dona de clínica não vê a equipe do admin');

-- Dono principal sem o código do app autenticador -------------------------
select tests.login('00000000-0000-0000-0000-0000000ad001', 'aal1');
select ok(public.is_lumenzia_team(), 'sem o código, continua sendo reconhecido como da equipe');
select ok(not public.is_admin(), 'sem o código, não abre os dados das clínicas');
select is((select tests.visible_rows(a) from tests.ids), '{}'::text[], 'sem o código, não vê nada das clínicas');
select throws_ok($$ select * from public.admin_clinics() $$, '42501', null, 'sem o código, não abre a lista de clientes');
select throws_ok($$ select * from public.admin_team() $$, '42501', null, 'sem o código, não mexe na equipe');

-- Dono principal -------------------------------------------------------
select tests.login('00000000-0000-0000-0000-0000000ad001');
select ok(public.admin_my_areas() @> array['clientes', 'faturamento', 'equipe'], 'o dono principal tem todas as abas e a de equipe');
select ok(
  (select tests.visible_rows(a) from tests.ids) @> array['clinics', 'payments', 'admin_audit_log'],
  'o dono principal vê clínicas, cobrança e auditoria'
);
select ok(
  not ((select tests.visible_rows(a) from tests.ids) && array['contacts', 'conversations', 'messages', 'appointments']),
  'nem o dono principal lê pacientes e conversas das clínicas'
);
select is((select count(*)::int from public.admin_team()), 3, 'o dono vê as três pessoas da equipe');
select is(
  public.admin_team_set('Financeiro@teste.local ', array['faturamento', 'clientes', 'clientes']),
  '00000000-0000-0000-0000-0000000ad002'::uuid, 'o dono muda as abas de alguém (e-mail sem diferença de maiúsculas)'
);
select is(
  (select admin_areas from public.profiles where id = '00000000-0000-0000-0000-0000000ad002'),
  array['clientes', 'faturamento'], 'as abas ficam gravadas sem repetição'
);
select is(public.admin_team_set('ainda-sem-conta@teste.local', array['planos']), null, 'e-mail sem conta volta vazio (o servidor manda o convite)');
select throws_ok(
  $$ select public.admin_team_set('suporte@teste.local', array['equipe']) $$,
  '22023', null, 'a aba de equipe nunca é liberada para outra pessoa'
);
select throws_ok(
  $$ select public.admin_team_set('suporte@teste.local', '{}') $$,
  '22023', null, 'é preciso escolher pelo menos uma aba'
);
select throws_ok(
  $$ select public.admin_team_set('dono@teste.local', array['planos']) $$,
  '42501', null, 'o dono principal não perde abas por engano'
);
select throws_ok(
  $$ select public.admin_team_remove('00000000-0000-0000-0000-0000000ad001') $$,
  '42501', null, 'o dono principal não se remove'
);
select lives_ok(
  $$ select public.admin_team_remove('00000000-0000-0000-0000-0000000ad003') $$,
  'o dono tira o acesso de alguém'
);

-- Quem perdeu o acesso, na mesma hora --------------------------------------
select tests.login('00000000-0000-0000-0000-0000000ad003');
select is(public.admin_my_areas(), '{}'::text[], 'quem foi removido não abre mais nenhuma aba');
select is((select tests.visible_rows(a) from tests.ids), '{}'::text[], 'quem foi removido não vê mais nada das clínicas');

reset role;
select is(
  (select count(*)::int from public.admin_audit_log where action like 'equipe.%'),
  2, 'mudar abas e remover alguém ficam na auditoria'
);
select set_eq(
  $$ select public.admin_alert_emails() $$,
  array['dono@teste.local'],
  'avisos de erro por e-mail só para quem tem a aba Avisos de erro'
);

select * from finish();
rollback;
