-- O nome informado num agendamento feito pela IA não vira mais o nome de quem está conversando:
-- pode ser de outra pessoa (a mãe agendando para o filho) ou um nome qualquer. Fica só no
-- agendamento, e o painel mostra como "Paciente". O contato aparece com o nome que a equipe
-- digitou ou, sem ele, com o nome do perfil (WhatsApp ou Instagram).
-- Continuam dando nome a um contato sem nome:
--   * agendamentos feitos pela equipe na agenda (source = 'agenda'): quem digitou foi a clínica;
--   * agendamentos da IA para um número que a clínica ainda não conhecia (o de outra pessoa):
--     ali o nome é do dono do número.

-- Agendamento que a IA marcou para outra pessoa (a mãe, um filho).
alter table public.appointments
  add column for_other boolean not null default false;

create or replace function public.appointment_link_contact()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text := regexp_replace(coalesce(new.contact_phone, ''), '\D', '', 'g');
  v_name  text := '';
begin
  if new.contact_id is null then
    if new.source = 'agenda' or not exists (
      select 1 from public.contacts c where c.clinic_id = new.clinic_id and c.phone = v_phone
    ) then
      v_name := new.patient_name;
    end if;
    new.contact_id := public.ensure_contact(new.clinic_id, new.contact_phone, v_name);
  end if;
  return new;
end;
$$;

revoke execute on function public.appointment_link_contact() from public, anon, authenticated;

-- Quem conversa com a clínica e ganhou o nome do primeiro agendamento da IA volta sem nome (o
-- painel mostra o nome do perfil; o nome do agendamento continua no agendamento).
update public.contacts ct
   set name = ''
  from (
    select distinct on (a.contact_id) a.contact_id, a.patient_name, a.source
      from public.appointments a
     where a.contact_id is not null
     order by a.contact_id, a.created_at, a.id
  ) first_appt
 where first_appt.contact_id = ct.id
   and first_appt.source = 'ia'
   and ct.name <> ''
   and ct.name = left(trim(first_appt.patient_name), 120)
   and exists (select 1 from public.conversations v where v.contact_id = ct.id);

-- Os dados de um agendamento para outra pessoa (CPF, nascimento...) não vão para o contato de quem
-- conversa quando a confirmação vai para o número dele: são da outra pessoa.
create or replace function public.appointment_patient_data_to_contact()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.for_other and exists (
    select 1 from public.conversations v
     where v.id = new.conversation_id and v.contact_id = new.contact_id
  ) then
    return null;
  end if;
  if new.contact_id is not null and new.patient_data <> '{}'::jsonb then
    update public.contacts
       set patient_data = (patient_data || (new.patient_data - 'campos'))
         || case
              when new.patient_data ? 'campos' then jsonb_build_object(
                'campos', coalesce(patient_data -> 'campos', '{}'::jsonb) || (new.patient_data -> 'campos'))
              else '{}'::jsonb
            end
     where id = new.contact_id;
  end if;
  return null;
end;
$$;

revoke execute on function public.appointment_patient_data_to_contact() from public, anon, authenticated;
