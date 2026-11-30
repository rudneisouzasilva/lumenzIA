-- Funções do banco que alguém logado (ou um visitante) consegue chamar direto, sem passar pelo
-- servidor da LumenzIA. A lista é fechada de propósito: se uma migração nova liberar sem querer
-- uma função que lê chaves, mexe na cobrança ou apaga dados, este teste quebra.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to public, extensions;

select plan(3);

select set_eq(
  $$ select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and has_function_privilege('authenticated', p.oid, 'execute') $$,
  array[
    -- regras de acesso usadas pelas políticas do banco
    'is_admin', 'is_clinic_member', 'is_clinic_owner', 'member_can', 'member_can_any',
    'shares_clinic_with', 'storage_clinic_id', 'is_lumenzia_team', 'is_admin_owner', 'admin_can',
    'admin_my_areas', 'admin_mfa_ok',
    -- telas do painel e do admin (cada uma confere quem pede)
    'admin_clinic_members', 'admin_clinics', 'admin_team', 'admin_team_set', 'admin_team_remove',
    'admin_sales', 'admin_sales_save', 'admin_set_internal', 'panel_seen',
    'admin_seller_limits_get', 'admin_seller_limits_all', 'admin_seller_limits_set',
    'admin_coupon_create', 'admin_coupon_set_status', 'admin_coupons', 'redeem_coupon',
    'admin_discount_request', 'admin_discount_decide', 'admin_discounts',
    'attendance_inbox', 'clinic_member_emails',
    'conversation_stats', 'funnel_stats', 'potential_contacts'
  ],
  'só as funções de tela e de regra de acesso ficam abertas para quem está logado'
);

select set_eq(
  $$ select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') $$,
  array['storage_clinic_id'],
  'visitante sem login não chama nenhuma função de dados'
);

select is(
  (select array_agg(tablename::text order by tablename) from pg_tables
    where schemaname = 'public' and not rowsecurity),
  null,
  'toda tabela tem proteção por clínica (RLS) ligada'
);

select * from finish();
rollback;
