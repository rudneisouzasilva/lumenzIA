-- Cobrança: o que acontece na assinatura quando o Mercado Pago avisa de um pagamento (aprovado,
-- recusado ou repetido), na troca de plano e na cortesia. Roda com `supabase test db` (pgTAP),
-- dentro de uma transação desfeita no fim. now() é o mesmo durante todo o teste.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to public, extensions;

select plan(28);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000c1', 'cobranca@teste.local', '{"clinic_name":"Clínica Cobrança"}');

create schema tests;
create table tests.ctx as select
  (select clinic_id from public.clinic_members where user_id = '00000000-0000-0000-0000-0000000000c1') as clinic,
  (select id from public.plans where code = 'plano-500') as p197,
  (select id from public.plans where code = 'plano-1500') as p397,
  (select price_cents from public.plans where code = 'plano-500') as price197,
  (select price_cents from public.plans where code = 'plano-1500') as price397;

create function tests.sub(id uuid) returns public.subscriptions language sql as
  $$ select * from public.subscriptions where subscriptions.id = sub.id $$;

-- 1) Primeira assinatura: a primeira cobrança aprovada libera 30 dias.
insert into public.subscriptions (id, clinic_id, plan_id, status, messages_used_this_period)
select '00000000-0000-0000-0000-0000000005a1', clinic, p197, 'pending', 0 from tests.ctx;

select ok(
  public.apply_subscription_payment('00000000-0000-0000-0000-0000000005a1', 'pg-1', 19700, true),
  'primeiro pagamento aprovado é registrado'
);
select is((tests.sub('00000000-0000-0000-0000-0000000005a1')).current_period_end, now() + interval '30 days', 'libera 30 dias');
select is((tests.sub('00000000-0000-0000-0000-0000000005a1')).status::text, 'authorized', 'assinatura fica ativa');

-- 2) O mesmo aviso chegando de novo não dá mais 30 dias.
select ok(
  not public.apply_subscription_payment('00000000-0000-0000-0000-0000000005a1', 'pg-1', 19700, true),
  'pagamento repetido é ignorado'
);
select is((tests.sub('00000000-0000-0000-0000-0000000005a1')).current_period_end, now() + interval '30 days', 'aviso repetido não estende o período');
select is((select count(*)::int from public.payments where provider_payment_id = 'pg-1'), 1, 'pagamento repetido não é gravado duas vezes');

-- 3) Renovação que chega antes do fim: soma ao período, não perde dias.
update public.subscriptions set messages_used_this_period = 480 where id = '00000000-0000-0000-0000-0000000005a1';
select ok(public.apply_subscription_payment('00000000-0000-0000-0000-0000000005a1', 'pg-2', 19700, true), 'renovação aprovada');
select is((tests.sub('00000000-0000-0000-0000-0000000005a1')).current_period_end, now() + interval '60 days', 'renovação antecipada soma 30 dias ao fim do período atual');
select is((tests.sub('00000000-0000-0000-0000-0000000005a1')).messages_used_this_period, 0, 'renovação zera as mensagens usadas no ciclo');

-- 4) Cobrança recusada depois de um mês pago: 3 dias de tolerância, e só uma vez por ciclo.
update public.subscriptions set current_period_end = now() - interval '1 hour' where id = '00000000-0000-0000-0000-0000000005a1';
select ok(public.apply_subscription_payment('00000000-0000-0000-0000-0000000005a1', 'pg-3', 19700, false), 'recusa registrada');
select is((tests.sub('00000000-0000-0000-0000-0000000005a1')).grace_until, now() + interval '3 days', 'recusa abre 3 dias de tolerância');
update public.subscriptions set grace_until = now() + interval '1 day' where id = '00000000-0000-0000-0000-0000000005a1';
select ok(public.apply_subscription_payment('00000000-0000-0000-0000-0000000005a1', 'pg-4', 19700, false), 'nova tentativa recusada');
select is((tests.sub('00000000-0000-0000-0000-0000000005a1')).grace_until, now() + interval '1 day', 'novas recusas não empurram o prazo de bloqueio');

-- 5) Pagamento aprovado depois de vencido: 30 dias a partir de agora e fim da tolerância.
select ok(public.apply_subscription_payment('00000000-0000-0000-0000-0000000005a1', 'pg-5', 19700, true), 'pagamento atrasado aprovado');
select is((tests.sub('00000000-0000-0000-0000-0000000005a1')).current_period_end, now() + interval '30 days', 'pagamento atrasado conta 30 dias a partir de hoje');
select ok((tests.sub('00000000-0000-0000-0000-0000000005a1')).grace_until is null, 'pagamento aprovado encerra a tolerância');

-- 6) Recusa da primeira cobrança de quem nunca pagou: não libera o painel.
insert into public.subscriptions (id, clinic_id, plan_id, status)
select '00000000-0000-0000-0000-0000000005a2', clinic, p397, 'pending' from tests.ctx;
select ok(public.apply_subscription_payment('00000000-0000-0000-0000-0000000005a2', 'pg-6', 39700, false), 'recusa da primeira cobrança registrada');
select ok((tests.sub('00000000-0000-0000-0000-0000000005a2')).grace_until is null, 'primeira cobrança recusada não dá tolerância');

-- 7) Troca para um plano maior: o plano antigo termina agora e os dias que sobravam viram crédito
--    no novo, na proporção dos preços. Aqui sobravam 30 dias do plano de R$ 197.
select ok(public.apply_subscription_payment('00000000-0000-0000-0000-0000000005a2', 'pg-7', 39700, true), 'primeiro pagamento do plano maior');
select is(
  (tests.sub('00000000-0000-0000-0000-0000000005a2')).current_period_end,
  now() + interval '30 days' + interval '30 days' * (select price197::float8 / price397 from tests.ctx),
  'plano novo ganha 30 dias + crédito proporcional dos dias que sobravam'
);
select results_eq(
  $$ select status::text, current_period_end = now(), replaced_by from public.subscriptions where id = '00000000-0000-0000-0000-0000000005a1' $$,
  $$ values ('cancelled', true, '00000000-0000-0000-0000-0000000005a2'::uuid) $$,
  'plano antigo termina na hora e aponta para o novo'
);

-- 8) O plano antigo ainda cobra depois da troca: o pagamento fica registrado (para devolver), mas
--    não mexe em nenhuma das duas assinaturas.
select ok(public.apply_subscription_payment('00000000-0000-0000-0000-0000000005a1', 'pg-8', 19700, true), 'cobrança atrasada do plano antigo registrada');
select results_eq(
  $$ select (select current_period_end = now() from public.subscriptions where id = '00000000-0000-0000-0000-0000000005a1'),
            (select current_period_end from public.subscriptions where id = '00000000-0000-0000-0000-0000000005a2')
              = now() + interval '30 days' + interval '30 days' * (select price197::float8 / price397 from tests.ctx) $$,
  $$ values (true, true) $$,
  'cobrança do plano antigo não reativa nada nem dá dias a mais'
);

-- 9) Plano menor marcado para a renovação passa a valer quando a renovação é paga.
update public.subscriptions set next_plan_id = (select p197 from tests.ctx) where id = '00000000-0000-0000-0000-0000000005a2';
select ok(public.apply_subscription_payment('00000000-0000-0000-0000-0000000005a2', 'pg-9', 19700, true), 'renovação com plano menor');
select is((tests.sub('00000000-0000-0000-0000-0000000005a2')).plan_id, (select p197 from tests.ctx), 'plano menor passa a valer na renovação');

-- 10) Cortesia (teste grátis) ainda valendo quando a clínica assina: a cortesia termina e os
--     30 dias pagos começam quando ela acabaria, sem perder os dias de presente.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000c2', 'cortesia@teste.local', '{"clinic_name":"Clínica Cortesia"}');
insert into public.subscriptions (id, clinic_id, plan_id, status, is_grant, current_period_end)
select '00000000-0000-0000-0000-0000000005b1', m.clinic_id, (select p197 from tests.ctx), 'authorized', true, now() + interval '5 days'
from public.clinic_members m where m.user_id = '00000000-0000-0000-0000-0000000000c2';
insert into public.subscriptions (id, clinic_id, plan_id, status)
select '00000000-0000-0000-0000-0000000005b2', m.clinic_id, (select p197 from tests.ctx), 'pending'
from public.clinic_members m where m.user_id = '00000000-0000-0000-0000-0000000000c2';
select ok(public.apply_subscription_payment('00000000-0000-0000-0000-0000000005b2', 'pg-10', 19700, true), 'primeiro pagamento durante a cortesia');
select is((tests.sub('00000000-0000-0000-0000-0000000005b2')).current_period_end, now() + interval '35 days', 'dias da cortesia não se perdem');
select is((tests.sub('00000000-0000-0000-0000-0000000005b1')).current_period_end, now(), 'cortesia termina quando a assinatura paga começa');

select * from finish();
rollback;
