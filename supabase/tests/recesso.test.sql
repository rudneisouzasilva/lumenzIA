-- Recesso da clínica (migração 0055): quem tem Horários marca as datas; a equipe sem essa área
-- não mexe; datas fora de ordem não entram. Roda com `supabase test db`, tudo desfeito no fim.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to public, extensions;

select plan(5);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000055a1', 'dona-recesso@teste.local', '{"clinic_name":"Clínica Recesso"}'),
  ('00000000-0000-0000-0000-0000000055e1', 'equipe-recesso@teste.local', '{}');

create schema tests;
grant usage on schema tests to authenticated, anon;
create table tests.ids as
  select clinic_id as c from public.clinic_members where user_id = '00000000-0000-0000-0000-0000000055a1';
grant select on tests.ids to authenticated, anon;

insert into public.clinic_members (clinic_id, user_id, role, permissions)
select c, '00000000-0000-0000-0000-0000000055e1', 'staff', array['conversas'] from tests.ids;

create function tests.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
$$;
grant execute on all functions in schema tests to authenticated, anon;

set local role authenticated;

select tests.login('00000000-0000-0000-0000-0000000055a1');
select lives_ok(
  $$ update public.clinics set recess_start = '2026-12-21', recess_end = '2027-01-04',
       recess_note = 'férias coletivas' where id = (select c from tests.ids) $$,
  'a dona marca o recesso'
);
select is(
  (select recess_end::text from public.clinics where id = (select c from tests.ids)),
  '2027-01-04', 'o recesso ficou gravado'
);
select throws_ok(
  $$ update public.clinics set recess_start = '2027-01-04', recess_end = '2026-12-21'
       where id = (select c from tests.ids) $$,
  '23514', null, 'a volta não pode ser antes do início'
);
select throws_ok(
  $$ update public.clinics set recess_start = '2027-01-04', recess_end = null
       where id = (select c from tests.ids) $$,
  '23514', null, 'só uma das datas não entra'
);

select tests.login('00000000-0000-0000-0000-0000000055e1');
select throws_ok(
  $$ update public.clinics set recess_start = null, recess_end = null
       where id = (select c from tests.ids) $$,
  '42501', null, 'a equipe sem a área Horários não mexe no recesso'
);

select * from finish();
rollback;
