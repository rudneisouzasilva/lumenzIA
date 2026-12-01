-- Reajuste de preços (migração 0051): quem está logado só lê o reajuste agendado (para o aviso no
-- painel) e não grava nada; o que já foi enviado a cada assinatura fica só com o servidor.
-- Roda com `supabase test db` (pgTAP), dentro de uma transação desfeita no fim.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to public, extensions;

select plan(6);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000dd00a', 'dona@teste.local', '{"clinic_name":"Clínica A"}');

insert into public.price_changes (plan_id, old_price_cents, new_price_cents, effective_at, status)
select id, price_cents, price_cents + 2000, now() + interval '31 days', 'agendado'
  from public.plans where code = 'plano-500';
insert into public.price_changes (plan_id, old_price_cents, new_price_cents, effective_at, status)
select id, price_cents, price_cents + 1000, now() + interval '40 days', 'cancelado'
  from public.plans where code = 'plano-1500';

select throws_ok(
  $$ insert into public.price_changes (plan_id, old_price_cents, new_price_cents, effective_at)
     select id, 1, 2, now() from public.plans where code = 'plano-500' $$,
  '23505', null, 'um reajuste agendado por plano de cada vez'
);

set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-0000000dd00a', 'role', 'authenticated')::text, true);

select is((select count(*)::int from public.price_changes), 1, 'a clínica vê só o reajuste agendado');
select throws_ok(
  $$ insert into public.price_changes (plan_id, old_price_cents, new_price_cents, effective_at)
     values (1, 1, 2, now()) $$,
  '42501', null, 'e não agenda reajuste'
);
select throws_ok(
  $$ update public.price_changes set new_price_cents = 1 $$,
  '42501', null, 'nem muda o valor'
);
select throws_ok($$ select * from public.price_change_notices $$, '42501', null, 'nem lê os envios');

set local role anon;
select throws_ok($$ select * from public.price_changes $$, '42501', null, 'visitante sem login não lê');

select * from finish();
rollback;
