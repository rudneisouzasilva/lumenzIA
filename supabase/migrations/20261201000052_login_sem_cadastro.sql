-- =====================================================================
-- 0052: avisar no login quando o e-mail não tem cadastro
--
-- Quem tenta entrar com um e-mail que não existe (por exemplo, depois que a clínica foi excluída
-- no /admin) via "E-mail ou senha incorretos." e ficava sem saber que precisa se cadastrar. O
-- servidor agora pergunta ao banco se o e-mail tem login, só depois de uma tentativa que falhou.
--
-- Revelar isso não abre nada novo: o cadastro já responde "Já existe uma conta com este e-mail".
-- A função só pode ser chamada pelo servidor (service_role), nunca por visitante ou logado.
--
-- Pode rodar mais de uma vez.
-- =====================================================================

create or replace function public.auth_email_registered(p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from auth.users u
    where lower(u.email) = lower(trim(p_email))
      and u.deleted_at is null
  );
$$;

revoke execute on function public.auth_email_registered(text) from public, anon, authenticated;
grant execute on function public.auth_email_registered(text) to service_role;
