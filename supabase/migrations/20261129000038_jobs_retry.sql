-- Resumo semanal e relacionamento (pós-atendimento e aniversário) rodavam uma vez só: uma falha
-- da Vercel naquela hora, ou muitas clínicas para o tempo de uma rodada, fazia o envio do dia (ou
-- da semana) se perder. Agora rodam três vezes seguidas, e cada envio é marcado para não repetir.
-- Pode ser rodada de novo sem problema.

alter table public.clinic_members
  add column if not exists weekly_summary_sent_at timestamptz;

-- Segunda 08:00, 08:30 e 09:00 em Brasília.
select cron.schedule('lumenzia-resumo-semanal', '0,30 11 * * 1',
  $$select public.invoke_cron_route('/api/cron/resumo')$$);
select cron.schedule('lumenzia-resumo-semanal-2', '0 12 * * 1',
  $$select public.invoke_cron_route('/api/cron/resumo')$$);

-- Todo dia 09:00, 10:00 e 11:00 em Brasília.
select cron.schedule('lumenzia-relacionamento', '0 12,13,14 * * *',
  $$select public.invoke_cron_route('/api/cron/relacionamento')$$);
