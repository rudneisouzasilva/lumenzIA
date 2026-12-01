-- O nome informado num agendamento da IA não vira o nome de quem está conversando (pode ser de
-- outra pessoa). Agendamento da equipe e número novo continuam dando nome ao contato.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to public, extensions;

select plan(4);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000054a1', 'dona-nome@teste.local', '{"clinic_name":"Clínica Nome"}');
create temp table ids as
  select clinic_id as c from public.clinic_members where user_id = '00000000-0000-0000-0000-0000000054a1';

-- Quem conversa pelo WhatsApp e agenda pela IA dizendo outro nome.
insert into public.conversations (clinic_id, contact_phone) select c, '5543996719900' from ids;
insert into public.appointments (clinic_id, contact_phone, patient_name, source, starts_at, ends_at)
select c, '5543996719900', 'Guilherme Marques', 'ia', now() + interval '1 day', now() + interval '1 day 1 hour' from ids;
select is(
  (select name from public.contacts where phone = '5543996719900' and clinic_id = (select c from ids)),
  '', 'agendamento da IA não dá nome a quem conversa');
select is(
  (select contact_id from public.appointments where contact_phone = '5543996719900'),
  (select id from public.contacts where phone = '5543996719900' and clinic_id = (select c from ids)),
  'o agendamento continua ligado ao contato');

-- A IA agendou para o número de outra pessoa, que a clínica não conhecia.
insert into public.appointments (clinic_id, contact_phone, patient_name, source, starts_at, ends_at)
select c, '5543988887777', 'Joãozinho', 'ia', now() + interval '2 days', now() + interval '2 days 1 hour' from ids;
select is(
  (select name from public.contacts where phone = '5543988887777' and clinic_id = (select c from ids)),
  'Joãozinho', 'número novo ganha o nome do paciente');

-- A equipe marcou na agenda para um contato sem nome.
insert into public.conversations (clinic_id, contact_phone) select c, '5543911112222' from ids;
insert into public.appointments (clinic_id, contact_phone, patient_name, source, starts_at, ends_at)
select c, '5543911112222', 'Maria Souza', 'agenda', now() + interval '3 days', now() + interval '3 days 1 hour' from ids;
select is(
  (select name from public.contacts where phone = '5543911112222' and clinic_id = (select c from ids)),
  'Maria Souza', 'agendamento da equipe dá nome ao contato');

select * from finish();
rollback;
