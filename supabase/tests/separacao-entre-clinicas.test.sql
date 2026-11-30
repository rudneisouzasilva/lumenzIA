-- Separação entre clínicas (LGPD): uma clínica nunca vê nem altera os dados de outra, a equipe só
-- mexe no que a dona liberou, e ninguém de fora lê nada. Roda com `supabase test db` (pgTAP), no
-- banco local, dentro de uma transação desfeita no fim: nada fica gravado.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to public, extensions;

select plan(26);

-- Pessoas: dona da clínica A, dona da clínica B e alguém da equipe de A que só vê Conversas.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'dona-a@teste.local', '{"clinic_name":"Clínica A"}'),
  ('00000000-0000-0000-0000-00000000000b', 'dona-b@teste.local', '{"clinic_name":"Clínica B"}'),
  ('00000000-0000-0000-0000-0000000000e1', 'equipe-a@teste.local', '{}');

create schema tests;
grant usage on schema tests to authenticated, anon;
create table tests.ids as
  select
    (select clinic_id from public.clinic_members where user_id = '00000000-0000-0000-0000-00000000000a') as a,
    (select clinic_id from public.clinic_members where user_id = '00000000-0000-0000-0000-00000000000b') as b;
grant select on tests.ids to authenticated, anon;

insert into public.clinic_members (clinic_id, user_id, role, permissions)
select a, '00000000-0000-0000-0000-0000000000e1', 'staff', array['conversas'] from tests.ids;

-- Dados da clínica A, um pouco de cada coisa sensível.
insert into public.contacts (id, clinic_id, phone, name, notes)
select '00000000-0000-0000-0000-0000000c0a01', a, '5541999990001', 'Paciente A', 'alergia a lidocaína' from tests.ids;
insert into public.conversations (id, clinic_id, contact_phone) overriding system value select 900001, a, '5541999990001' from tests.ids;
insert into public.messages (id, conversation_id, clinic_id, role, content, contact_phone) overriding system value
select 900001, 900001, a, 'user', 'quero marcar botox', '5541999990001' from tests.ids;
insert into public.appointments (id, clinic_id, contact_phone, starts_at, ends_at) overriding system value
select 900001, a, '5541999990001', now() + interval '1 day', now() + interval '1 day 1 hour' from tests.ids;
insert into public.follow_ups (id, clinic_id, contact_id, source, due_at) overriding system value
select 900001, a, '00000000-0000-0000-0000-0000000c0a01', 'cliente', now() + interval '3 days' from tests.ids;
insert into public.faqs (clinic_id, question, answer) select a, 'Preço?', 'R$ 900' from tests.ids;
insert into public.services (clinic_id, name) select a, 'Botox' from tests.ids;
insert into public.professionals (clinic_id, name) select a, 'Dra. Ana' from tests.ids;
insert into public.images (clinic_id, storage_path, description) select a, a::text || '/foto.jpg', 'antes e depois' from tests.ids;
insert into public.clinic_admin_notes (clinic_id) select a from tests.ids;
insert into public.subscriptions (id, clinic_id, plan_id, status, current_period_end)
select '00000000-0000-0000-0000-00000005ab0a', a, (select id from public.plans order by price_cents limit 1), 'authorized', now() + interval '10 days'
from tests.ids;
insert into public.payments (subscription_id, provider_payment_id, amount_cents, status)
values ('00000000-0000-0000-0000-00000005ab0a', 'teste-sep-1', 19700, 'approved');

-- Quantas linhas da clínica `alvo` quem está logado consegue ver, tabela por tabela (todas as
-- tabelas com clinic_id, inclusive as que vierem em migrações futuras).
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

-- Tenta apagar e alterar as linhas da clínica `alvo`; devolve as tabelas em que conseguiu.
create function tests.writable_tables(alvo uuid) returns text[]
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
  loop
    begin
      execute format('update public.%I set clinic_id = clinic_id where clinic_id = $1', t) using alvo;
      get diagnostics n = row_count;
      if n > 0 then out := out || (t || ':update'); end if;
    exception when insufficient_privilege then null;
    end;
    begin
      execute format('delete from public.%I where clinic_id = $1', t) using alvo;
      get diagnostics n = row_count;
      if n > 0 then out := out || (t || ':delete'); end if;
    exception when insufficient_privilege or foreign_key_violation then null;
    end;
  end loop;
  return out;
end $$;
grant execute on all functions in schema tests to authenticated, anon;

create function tests.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

-- A própria dona vê os dados da clínica dela (senão os testes abaixo não provariam nada).
set local role authenticated;
select tests.login('00000000-0000-0000-0000-00000000000a');
select ok(
  (select tests.visible_rows(a) from tests.ids) @> array['contacts', 'conversations', 'messages', 'appointments', 'faqs', 'subscriptions', 'payments'],
  'a dona da clínica A vê os dados da clínica A'
);
select ok(
  not (select tests.visible_rows(a) from tests.ids) @> array['clinic_admin_notes'],
  'nem a dona vê as notas internas que o admin escreve sobre a clínica'
);

-- Dona da clínica B olhando a clínica A.
select tests.login('00000000-0000-0000-0000-00000000000b');
select is((select tests.visible_rows(a) from tests.ids), '{}'::text[], 'a clínica B não vê nenhum dado da clínica A');
select is((select tests.writable_tables(a) from tests.ids), '{}'::text[], 'a clínica B não altera nem apaga nada da clínica A');
select throws_ok(
  $$ insert into public.contacts (clinic_id, phone, name) select a, '5541900000000', 'invasor' from tests.ids $$,
  '42501', null, 'a clínica B não cria contato dentro da clínica A'
);
select throws_ok(
  $$ insert into public.faqs (clinic_id, question, answer) select a, 'x', 'y' from tests.ids $$,
  '42501', null, 'a clínica B não muda o que a IA da clínica A responde'
);
select throws_ok(
  $$ insert into public.clinic_members (clinic_id, user_id, role) select a, '00000000-0000-0000-0000-00000000000b', 'owner' from tests.ids $$,
  '42501', null, 'a clínica B não se coloca como dona da clínica A'
);
select is(
  (select count(*)::int from public.profiles where id = '00000000-0000-0000-0000-00000000000a'),
  0, 'a clínica B não vê o perfil (nome e telefone) da dona da clínica A'
);
select ok(
  (select tests.visible_rows(b) from tests.ids) @> array['clinics', 'pipeline_stages'],
  'a clínica B continua vendo a própria clínica'
);

select throws_ok(
  $$ insert into storage.objects (bucket_id, name) select 'clinic-images', a::text || '/troca.jpg' from tests.ids $$,
  '42501', null, 'a clínica B não envia foto para a pasta da clínica A'
);
select lives_ok(
  $$ insert into storage.objects (bucket_id, name) select 'clinic-images', b::text || '/minha.jpg' from tests.ids $$,
  'a clínica B envia foto para a própria pasta'
);

-- Ninguém promove a si mesmo nem mexe na cobrança pelo painel.
select throws_ok(
  $$ update public.profiles set is_admin = true where id = '00000000-0000-0000-0000-00000000000b' $$,
  '42501', null, 'ninguém vira admin da LumenzIA sozinho'
);
select throws_ok(
  $$ update public.subscriptions set current_period_end = now() + interval '10 years' $$,
  '42501', null, 'ninguém estende a própria assinatura sem pagar'
);
select throws_ok(
  $$ insert into public.payments (subscription_id, provider_payment_id, amount_cents, status)
     values ('00000000-0000-0000-0000-00000005ab0a', 'pagamento-falso', 1, 'approved') $$,
  '42501', null, 'ninguém registra pagamento falso'
);
select throws_ok(
  $$ update public.plans set price_cents = 1 $$,
  '42501', null, 'ninguém muda o preço dos planos'
);
select throws_ok(
  $$ update public.clinics set whatsapp_phone_number_id = 'numero-de-outra-clinica' $$,
  '42501', null, 'ninguém aponta o WhatsApp de outra clínica para a sua'
);
select throws_ok(
  $$ select public.get_clinic_secret((select a from tests.ids), 'whatsapp_app_secret') $$,
  '42501', null, 'ninguém lê as chaves guardadas no cofre'
);

-- Equipe da clínica A que só tem Conversas.
select tests.login('00000000-0000-0000-0000-0000000000e1');
select ok(
  (select tests.visible_rows(a) from tests.ids) @> array['contacts', 'conversations', 'messages'],
  'a equipe vê as conversas da própria clínica'
);
select is((select tests.visible_rows(b) from tests.ids), '{}'::text[], 'a equipe da clínica A não vê nada da clínica B');
select throws_ok(
  $$ update public.clinics set tone = 'agressivo' where id = (select a from tests.ids) $$,
  '42501', null, 'equipe sem Personalidade não muda o jeito da IA falar'
);
select throws_ok(
  $$ update public.clinics set name = 'Outro nome' where id = (select a from tests.ids) $$,
  '42501', null, 'só a dona muda o nome da clínica'
);
select throws_ok(
  $$ insert into public.services (clinic_id, name) select a, 'Procedimento falso' from tests.ids $$,
  '42501', null, 'equipe sem Procedimentos não cadastra procedimento'
);
select results_eq(
  $$ with apagadas as (delete from public.faqs where clinic_id = (select a from tests.ids) returning 1)
     select count(*)::int from apagadas $$,
  $$ values (0) $$,
  'equipe sem Conhecimento não apaga as respostas prontas da IA'
);

-- Visitante sem login.
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is((select tests.visible_rows(a) from tests.ids), '{}'::text[], 'visitante sem login não vê nada');

-- Apagar os dados de um paciente (pedido LGPD) com a clínica errada não apaga nada.
reset role;
select is(
  (select public.delete_patient_data(b, '00000000-0000-0000-0000-0000000c0a01') from tests.ids),
  null, 'pedido de exclusão feito pela clínica B não acha o paciente da clínica A'
);
select is(
  (select count(*)::int from public.contacts where id = '00000000-0000-0000-0000-0000000c0a01'),
  1, 'o paciente da clínica A continua lá'
);

select * from finish();
rollback;
