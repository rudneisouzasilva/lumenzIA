-- Dias fechados da clínica (migração 0055): quem tem Horários cadastra; a equipe sem essa área
-- não mexe; datas fora de ordem não entram; outra clínica não vê. Roda com `supabase test db`, tudo desfeito no fim.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to public, extensions;

select plan(6);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000055a1', 'dona-recesso@teste.local', '{"clinic_name":"Clínica Recesso"}'),
  ('00000000-0000-0000-0000-0000000055e1', 'equipe-recesso@teste.local', '{}'),
  ('00000000-0000-0000-0000-0000000055b1', 'outra-recesso@teste.local', '{"clinic_name":"Outra Clínica"}');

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
  $$ insert into public.clinic_closures (clinic_id, starts_on, ends_on, note)
     select c, '2026-12-21', '2027-01-04', 'férias coletivas' from tests.ids $$,
  'a dona cadastra um período fechado'
);
select lives_ok(
  $$ insert into public.clinic_closures (clinic_id, starts_on, ends_on)
     select c, '2026-12-11', '2026-12-11' from tests.ids $$,
  'e um dia pontual'
);
select throws_ok(
  $$ insert into public.clinic_closures (clinic_id, starts_on, ends_on)
     select c, '2027-01-04', '2026-12-21' from tests.ids $$,
  '23514', null, 'o último dia não pode ser antes do primeiro'
);

select tests.login('00000000-0000-0000-0000-0000000055e1');
select is(
  (select count(*)::int from public.clinic_closures where clinic_id = (select c from tests.ids)),
  2, 'a equipe vê os dias fechados'
);
select throws_ok(
  $$ insert into public.clinic_closures (clinic_id, starts_on, ends_on)
     select c, '2027-02-01', '2027-02-01' from tests.ids $$,
  '42501', null, 'a equipe sem a área Horários não cadastra'
);

select tests.login('00000000-0000-0000-0000-0000000055b1');
select is(
  (select count(*)::int from public.clinic_closures where clinic_id = (select c from tests.ids)),
  0, 'outra clínica não vê os dias fechados'
);

select * from finish();
rollback;
