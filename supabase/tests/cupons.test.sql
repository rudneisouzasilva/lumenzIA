-- Cupons, descontos e margem do vendedor (migração 0050). Dentro da margem vale na hora; acima,
-- vira pedido que só o dono aprova. A dona da clínica usa o cupom uma vez. Roda com
-- `supabase test db` (pgTAP), dentro de uma transação desfeita no fim: nada fica gravado.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to public, extensions;

select plan(34);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000cc001', 'dono@teste.local', '{}'),
  ('00000000-0000-0000-0000-0000000cc002', 'vendedor@teste.local', '{"full_name":"Vendedor"}'),
  ('00000000-0000-0000-0000-00000000cc0a', 'dona-a@teste.local', '{"clinic_name":"Clínica A"}'),
  ('00000000-0000-0000-0000-00000000cc0b', 'dona-b@teste.local', '{"clinic_name":"Clínica B"}');

update public.profiles set is_admin = true where id = '00000000-0000-0000-0000-0000000cc001';
update public.profiles set is_admin = true, admin_areas = array['vendas', 'apresentacao']
 where id = '00000000-0000-0000-0000-0000000cc002';

create schema tests;
grant usage on schema tests to authenticated, anon;
create table tests.ids as
  select (select clinic_id from public.clinic_members where user_id = '00000000-0000-0000-0000-00000000cc0a') as a,
         (select clinic_id from public.clinic_members where user_id = '00000000-0000-0000-0000-00000000cc0b') as b;
grant select on tests.ids to authenticated, anon;

-- Clínica B paga em dia, com renovação ativa.
insert into public.subscriptions (clinic_id, plan_id, status, current_period_end)
select b, (select id from public.plans where code = 'plano-500'), 'authorized', now() + interval '10 days'
from tests.ids;

create function tests.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
$$;
grant execute on all functions in schema tests to authenticated, anon;

set local role authenticated;

-- Vendedor: margem padrão (10% por 3 meses, 14 dias, 5 cupons) ---------
select tests.login('00000000-0000-0000-0000-0000000cc002');
select is(
  (select max_percent || '/' || max_months || '/' || max_grant_days from public.admin_seller_limits_get()),
  '10/3/14', 'o vendedor começa com a margem padrão'
);
select is(
  public.admin_coupon_create('bemvindo10', 'desconto', 10, 3, null, null, null, null, null, ''),
  'ativo', 'cupom dentro da margem já vale'
);
select is(
  public.admin_coupon_create('VIP50', 'desconto', 50, 3, null, null, null, null, null, ''),
  'pendente', 'acima da margem vira pedido de aprovação'
);
select is(
  public.admin_coupon_create('SEMPRE5', 'desconto', 5, null, null, null, null, null, null, ''),
  'pendente', 'desconto enquanto assinar sempre pede aprovação ao vendedor'
);
select is(
  public.admin_coupon_create('TESTE7', 'acesso', null, null, 7, 'plano-500', null, null, 1, ''),
  'ativo', 'cupom de 7 dias grátis dentro da margem'
);
select throws_ok(
  $$ select public.admin_coupon_create('BEMVINDO10', 'desconto', 5, 1, null, null, null, null, null, '') $$,
  '23505', null, 'código repetido é recusado'
);
select throws_ok(
  $$ select public.admin_coupon_create('X', 'desconto', 5, 1, null, null, null, null, null, '') $$,
  '22023', null, 'código curto é recusado'
);
select throws_ok(
  $$ select public.admin_coupon_set_status((select id from public.admin_coupons() where code = 'VIP50'), 'ativo') $$,
  '42501', null, 'o vendedor não aprova o próprio pedido'
);
select lives_ok(
  $$ select public.admin_coupon_set_status((select id from public.admin_coupons() where code = 'TESTE7'), 'pausado') $$,
  'o vendedor pausa o próprio cupom'
);
select lives_ok(
  $$ select public.admin_coupon_set_status((select id from public.admin_coupons() where code = 'TESTE7'), 'ativo') $$,
  'e reativa'
);
select throws_ok($$ select * from public.coupons $$, '42501', null, 'ninguém lê a tabela de cupons direto');
select throws_ok($$ select * from public.admin_seller_limits_all() $$, '42501', null, 'o vendedor não vê a margem da equipe');
select throws_ok(
  $$ select public.admin_seller_limits_set('00000000-0000-0000-0000-0000000cc002', 100, 36, 365, 100) $$,
  '42501', null, 'nem muda a própria margem'
);

-- Descontos pela aba Vendas
select is(
  (select status from public.admin_discount_request((select b from tests.ids), 'desconto', 10, 2, null, '')),
  'aprovado', 'desconto dentro da margem para quem paga já sai aprovado'
);
select is(
  (select status from public.admin_discount_request((select b from tests.ids), 'desconto', 30, 2, null, '')),
  'pendente', 'acima da margem fica pendente'
);
select throws_ok(
  $$ select * from public.admin_discount_request((select a from tests.ids), 'desconto', 10, 2, null, '') $$,
  '22023', null, 'desconto só para quem tem assinatura paga'
);
select is(
  (select status from public.admin_discount_request((select a from tests.ids), 'dias', null, null, 7, '')),
  'aprovado', 'mais dias para quem ainda não paga'
);
select throws_ok(
  $$ select public.admin_discount_decide((select id from public.admin_discounts() where status = 'pendente' limit 1), true) $$,
  '42501', null, 'o vendedor não aprova desconto'
);

-- Dona da clínica A usa o cupom de 7 dias -------------------------------
select tests.login('00000000-0000-0000-0000-00000000cc0a');
select is(public.redeem_coupon(' teste7 '), 'acesso', 'a dona usa o cupom (sem diferenciar maiúsculas)');
select ok(
  exists (select 1 from public.subscriptions where clinic_id = (select a from tests.ids) and is_grant
            and current_period_end > now() + interval '6 days'),
  'e ganha 7 dias de acesso'
);
select throws_ok($$ select public.redeem_coupon('TESTE7') $$, '22023', null, 'o mesmo cupom não vale duas vezes');
select throws_ok($$ select public.redeem_coupon('VIP50') $$, 'P0002', null, 'cupom aguardando aprovação não vale');
select throws_ok($$ select * from public.admin_coupons() $$, '42501', null, 'a dona não vê a lista de cupons');

-- Cupom de desconto só conta como usado quando a assinatura é concluída (0053)
select is(public.redeem_coupon('BEMVINDO10'), 'desconto', 'a dona aplica um cupom de desconto');
select throws_ok(
  $$ select public.confirm_coupon_use((select a from tests.ids), gen_random_uuid()) $$,
  '42501', null, 'a dona não marca o cupom como usado sozinha'
);
reset role;
select is((select uses from public.coupons where code = 'BEMVINDO10'), 0, 'aplicar sem concluir não gasta um uso');
select ok(
  (select pending_coupon_at > now() - interval '1 minute' from public.clinics where id = (select a from tests.ids)),
  'guarda quando o cupom foi aplicado (vale por pouco tempo)'
);
select ok(
  public.confirm_coupon_use((select a from tests.ids), (select id from public.coupons where code = 'BEMVINDO10')),
  'assinatura concluída: o servidor marca o cupom como usado'
);
select ok(
  not public.confirm_coupon_use((select a from tests.ids), (select id from public.coupons where code = 'BEMVINDO10')),
  'marcar de novo não conta duas vezes'
);
select is((select uses from public.coupons where code = 'BEMVINDO10'), 1, 'agora conta um uso');
set local role authenticated;
select tests.login('00000000-0000-0000-0000-00000000cc0a');
select throws_ok($$ select public.redeem_coupon('BEMVINDO10') $$, '22023', null, 'depois de usado, não vale de novo');

-- Dona da clínica B (já paga) não usa cupom de nova assinatura ----------
select tests.login('00000000-0000-0000-0000-00000000cc0b');
select throws_ok($$ select public.redeem_coupon('BEMVINDO10') $$, '22023', null, 'quem já assina não usa cupom de assinatura nova');

-- Dono aprova -----------------------------------------------------------
select tests.login('00000000-0000-0000-0000-0000000cc001');
select lives_ok(
  $$ select public.admin_discount_decide((select id from public.admin_discounts() where status = 'pendente' limit 1), true) $$,
  'o dono aprova o desconto pendente'
);
select lives_ok(
  $$ select public.admin_coupon_set_status((select id from public.admin_coupons() where code = 'VIP50'), 'ativo') $$,
  'e aprova o cupom pendente'
);

select * from finish();
rollback;
