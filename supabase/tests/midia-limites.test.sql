-- Fotos, vídeos e links que a assistente envia (migração 0046): o banco respeita o limite de cada
-- clínica, só a equipe LumenzIA muda o limite e uma clínica não mexe nos links da outra. Roda com
-- `supabase test db` (pgTAP), dentro de uma transação desfeita no fim: nada fica gravado.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to public, extensions;

select plan(13);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'dona-a@teste.local', '{"clinic_name":"Clínica A"}'),
  ('00000000-0000-0000-0000-00000000000b', 'dona-b@teste.local', '{"clinic_name":"Clínica B"}');

create schema tests;
grant usage on schema tests to authenticated, anon;
create table tests.ids as
  select
    (select clinic_id from public.clinic_members where user_id = '00000000-0000-0000-0000-00000000000a') as a,
    (select clinic_id from public.clinic_members where user_id = '00000000-0000-0000-0000-00000000000b') as b;
grant select on tests.ids to authenticated, anon;

create function tests.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
grant execute on all functions in schema tests to authenticated, anon;

select is(
  (select array[photo_limit, video_limit, link_limit] from public.clinics where id = (select a from tests.ids)),
  array[40, 5, 20],
  'clínica nova começa com 40 fotos, 5 vídeos e 20 links'
);

-- A equipe LumenzIA (service_role, como o admin faz) deixa a clínica A com 1 vídeo e 1 link.
update public.clinics set video_limit = 1, link_limit = 1, photo_limit = 1 where id = (select a from tests.ids);

set local role authenticated;
-- Antes de a clínica A encher: a dona da clínica B não vê nem cria links na clínica A.
select tests.login('00000000-0000-0000-0000-00000000000b');
select is(
  (select count(*)::int from public.clinic_links where clinic_id = (select a from tests.ids)),
  0, 'a clínica B não vê os links da clínica A'
);
select throws_ok(
  $$ insert into public.clinic_links (clinic_id, name, url)
     select a, 'Golpe', 'https://golpe.com' from tests.ids $$,
  '42501', null, 'a clínica B não cria link na clínica A'
);

select tests.login('00000000-0000-0000-0000-00000000000a');
select throws_ok(
  $$ insert into public.images (clinic_id, storage_path, description, kind)
     select a, a::text || '/x.gif', 'x', 'gif' from tests.ids $$,
  '23514', null, 'só existe foto e vídeo'
);
select lives_ok(
  $$ insert into public.images (clinic_id, storage_path, description, kind)
     select a, a::text || '/v1.mp4', 'vídeo do botox', 'video' from tests.ids $$,
  'a dona cadastra o primeiro vídeo'
);
select throws_ok(
  $$ insert into public.images (clinic_id, storage_path, description, kind)
     select a, a::text || '/v2.mp4', 'outro vídeo', 'video' from tests.ids $$,
  'P0001', null, 'o segundo vídeo passa do limite e é barrado'
);
select lives_ok(
  $$ insert into public.images (clinic_id, storage_path, description)
     select a, a::text || '/f1.jpg', 'antes e depois' from tests.ids $$,
  'foto tem limite separado do vídeo'
);
select throws_ok(
  $$ insert into public.images (clinic_id, storage_path, description)
     select a, a::text || '/f2.jpg', 'outra foto' from tests.ids $$,
  'P0001', null, 'a segunda foto passa do limite e é barrada'
);
select throws_ok(
  $$ update public.images set kind = 'foto' where storage_path like '%/v1.mp4' $$,
  'P0001', null, 'não dá para transformar vídeo em foto para furar o limite'
);

select lives_ok(
  $$ insert into public.clinic_links (clinic_id, name, url)
     select a, 'Reels', 'https://www.instagram.com/reel/abc' from tests.ids $$,
  'a dona cadastra um link'
);
select throws_ok(
  $$ insert into public.clinic_links (clinic_id, name, url)
     select a, 'Site', 'https://clinica.com.br' from tests.ids $$,
  'P0001', null, 'o segundo link passa do limite e é barrado'
);
select throws_ok(
  $$ update public.clinic_links set url = 'javascript:alert(1)' $$,
  '23514', null, 'link precisa começar com https://'
);

select throws_ok(
  $$ update public.clinics set video_limit = 100 where id = (select a from tests.ids) $$,
  '42501', null, 'a clínica não aumenta o próprio limite'
);

select * from finish();
rollback;
