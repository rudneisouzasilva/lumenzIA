-- Textos dos planos sem falar só de WhatsApp: a assistente atende também o Instagram.
-- Só troca os trechos antigos; se alguém já editou o texto no Supabase, o que foi editado fica.
update public.plans
set description = replace(description, 'uma assistente no WhatsApp da sua clínica', 'uma assistente no WhatsApp e no Instagram da sua clínica')
where code = 'plano-500';

update public.plans
set description = replace(description, 'Para clínicas com volume maior de atendimento no WhatsApp.', 'Para clínicas com volume maior de atendimento.')
where code = 'plano-1500';

update public.plans
set features = replace(features::text, '"Atendimento no WhatsApp 24 horas"', '"Atendimento no WhatsApp e no Instagram 24 horas"')::jsonb
where features::text like '%"Atendimento no WhatsApp 24 horas"%';
