-- Nomes dos planos sem número: Essencial, Avançado e Premium. Assim, mudar a cota de mensagens
-- no /admin/planos não deixa o nome desatualizado. Os códigos (plano-500...) continuam iguais,
-- porque cadastros e assinaturas já apontam para eles.
update public.plans set name = 'Essencial' where code = 'plano-500';
update public.plans set name = 'Avançado' where code = 'plano-1500';
update public.plans set name = 'Premium' where code = 'plano-3000';

-- A linha "Até N mensagens da IA por mês" agora é montada pelo site a partir de message_quota:
-- tira a escrita à mão e troca "Tudo do Plano 500/1500" pelos nomes novos.
update public.plans p
set features = coalesce((
  select jsonb_agg(
    to_jsonb(replace(replace(f, 'Tudo do Plano 500', 'Tudo do Essencial'), 'Tudo do Plano 1500', 'Tudo do Avançado'))
    order by ord
  )
  from jsonb_array_elements_text(p.features) with ordinality as e(f, ord)
  where f !~* '^Até [0-9.]+ mensagens'
), '[]'::jsonb)
where jsonb_typeof(p.features) = 'array';
