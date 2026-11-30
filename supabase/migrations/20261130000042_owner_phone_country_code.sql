-- =====================================================================
-- 0042: telefones das pessoas cadastradas com o código do país (+55)
--
-- Até agora o cadastro e a página "Conta" salvavam o celular sem o 55 na frente
-- ("13997033517"), e o admin mostrava "+13997033517", como se fosse de outro país.
-- Todos esses números foram digitados com DDD do Brasil, então ganham o 55.
-- Daqui para frente o campo de celular tem a escolha do país (Brasil já marcado) e salva
-- sempre com o código do país.
--
-- Só mexe no telefone do perfil de quem usa o painel. Números de pacientes, da equipe que
-- recebe avisos e do WhatsApp da clínica já eram salvos com o 55 e ficam como estão.
--
-- Pode rodar mais de uma vez.
-- =====================================================================

update public.profiles
set phone = '55' || regexp_replace(phone, '\D', '', 'g')
where phone is not null
  and regexp_replace(phone, '\D', '', 'g') ~ '^[1-9][0-9]{9,10}$';

-- Sobrou alguma máscara (parênteses, espaço, hífen)? Fica só com os números.
update public.profiles
set phone = regexp_replace(phone, '\D', '', 'g')
where phone is not null and phone ~ '\D';
