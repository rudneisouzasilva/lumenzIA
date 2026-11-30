-- Parte comercial (migração 0048): a aba Vendas só mostra dados comerciais, só quem tem a aba
-- mexe no acompanhamento, e só o dono principal marca a clínica interna da LumenzIA (que ganha
-- acesso sem cobrança e sai da lista de vendas). Roda com `supabase test db` (pgTAP), dentro de
-- uma transação desfeita no fim: nada fica gravado.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to public, extensions;

select plan(23);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000be001', 'dono@teste.local', '{}'),
  ('00000000-0000-0000-0000-0000000be002', 'vendedor@teste.local', '{"full_name":"Vendedor"}'),
  ('00000000-0000-0000-0000-00000000be0a', 'dona-a@teste.local', '{"clinic_name":"Clínica A"}'),
  ('00000000-0000-0000-0000-00000000be0b', 'dona-b@teste.local', '{"clinic_name":"Clínica B"}');

update public.profiles set is_admin = true where id = '00000000-0000-0000-0000-0000000be001';
update public.profiles set is_admin = true, admin_areas = array['vendas', 'apresentacao']
 where id = '00000000-0000-0000-0000-0000000be002';

create schema tests;
grant usage on schema tests to authenticated, anon;
create table tests.ids as
  select (select clinic_id from public.clinic_members where user_id = '00000000-0000-0000-0000-00000000be0a') as a,
         (select clinic_id from public.clinic_members where user_id = '00000000-0000-0000-0000-00000000be0b') as b;
grant select on tests.ids to authenticated, anon;

-- Clínica A com um paciente; clínica B com assinatura paga em dia.
insert into public.contacts (clinic_id, phone, name, notes)
select a, '5541999990001', 'Paciente A', 'alergia a lidocaína' from tests.ids;
insert into public.subscriptions (clinic_id, plan_id, status, current_period_end)
select b, (select id from public.plans where code = 'plano-500'), 'authorized', now() + interval '10 days'
from tests.ids;

-- Sessão com o código do app autenticador (aal2), que o admin exige a partir do PR #82.
create function tests.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
$$;
grant execute on all functions in schema tests to authenticated, anon;

select ok(
  not (select active from public.plans where code = 'interno'),
  'o plano da clínica interna não aparece no site'
);

set local role authenticated;

-- Vendedor (Vendas + Apresentação) --------------------------------------
select tests.login('00000000-0000-0000-0000-0000000be002');
select is(public.admin_my_areas(), array['vendas', 'apresentacao'], 'o vendedor recebe só as abas dele');
select is((select count(*)::int from public.admin_sales()), 2, 'o vendedor vê as duas clínicas na aba Vendas');
select is(
  (select owner_email from public.admin_sales() where id = (select a from tests.ids)),
  'dona-a@teste.local', 'com o contato da dona'
);
select is((select count(*)::int from public.contacts), 0, 'o vendedor não vê pacientes');
select throws_ok($$ select * from public.admin_clinics() $$, '42501', null, 'o vendedor não abre a lista de Clientes');
select lives_ok(
  $$ select public.admin_sales_save((select a from tests.ids), '00000000-0000-0000-0000-0000000be002',
                                   current_date + 2, 'ligar na quinta', '00000000-0000-0000-0000-0000000be002') $$,
  'o vendedor salva o acompanhamento'
);
select is(
  (select note || ' / ' || (sold_at is not null)::text from public.admin_sales() where id = (select a from tests.ids)),
  'ligar na quinta / true', 'anotação e venda ficam registradas'
);
select throws_ok(
  $$ select public.admin_sales_save((select a from tests.ids), '00000000-0000-0000-0000-00000000be0a', null, '', null) $$,
  '22023', null, 'responsável tem de ser da equipe LumenzIA'
);
select throws_ok(
  $$ select public.admin_set_internal((select a from tests.ids), true) $$,
  '42501', null, 'o vendedor não marca a clínica interna'
);

-- Dona de clínica -------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000be0a');
select throws_ok($$ select * from public.admin_sales() $$, '42501', null, 'dona de clínica não vê a aba Vendas');
select throws_ok($$ select * from public.sales_followups $$, '42501', null, 'nem lê o acompanhamento direto');
select throws_ok(
  $$ update public.clinics set is_internal = true where id = (select a from tests.ids) $$,
  '42501', null, 'dona de clínica não se marca como interna'
);

select lives_ok($$ select public.panel_seen() $$, 'abrir o painel marca o último acesso');
select is(
  (select count(*)::int from public.clinic_members
    where user_id = '00000000-0000-0000-0000-00000000be0a' and last_seen_at > now() - interval '1 minute'),
  1, 'o último acesso da dona fica gravado'
);

-- Dono principal --------------------------------------------------------
select tests.login('00000000-0000-0000-0000-0000000be001');
select ok(public.admin_my_areas() @> array['vendas', 'equipe'], 'o dono principal tem a aba Vendas');
select lives_ok(
  $$ select public.admin_set_internal((select a from tests.ids), true) $$,
  'o dono marca a clínica interna'
);
select is(
  (select pl.code || ' até ' || extract(year from s.current_period_end)::text
     from public.subscriptions s join public.plans pl on pl.id = s.plan_id
    where s.clinic_id = (select a from tests.ids) and s.current_period_end > now()),
  'interno até 2099', 'a clínica interna ganha acesso sem cobrança'
);
select is((select count(*)::int from public.admin_sales()), 1, 'a clínica interna sai da aba Vendas');
select ok(
  (select last_panel_access is not null from public.admin_clinics() where id = (select a from tests.ids)),
  'Clientes mostra o último acesso ao painel'
);
select throws_ok(
  $$ select public.admin_set_internal((select b from tests.ids), true) $$,
  '22023', null, 'clínica com assinatura paga em dia não vira interna'
);
select lives_ok(
  $$ select public.admin_set_internal((select a from tests.ids), false) $$,
  'o dono desmarca a clínica interna'
);
select is(
  (select count(*)::int from public.subscriptions
    where clinic_id = (select a from tests.ids) and current_period_end > now()),
  0, 'desmarcar encerra o acesso interno'
);

select * from finish();
rollback;
