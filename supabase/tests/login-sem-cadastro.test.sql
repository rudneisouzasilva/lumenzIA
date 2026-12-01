-- O login avisa "Não encontramos cadastro" só com a resposta desta função, que só o servidor chama.
begin;
create extension if not exists pgtap with schema extensions;
set search_path to public, extensions;

select plan(4);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000005a1', 'Existe@Clinica.com');

select ok(public.auth_email_registered(' existe@clinica.com '), 'e-mail cadastrado (sem diferenciar maiúsculas e espaços)');
select ok(not public.auth_email_registered('sumiu@clinica.com'), 'e-mail sem cadastro');
select ok(not has_function_privilege('anon', 'public.auth_email_registered(text)', 'execute'), 'visitante não chama');
select ok(not has_function_privilege('authenticated', 'public.auth_email_registered(text)', 'execute'), 'logado não chama');

select * from finish();
rollback;
