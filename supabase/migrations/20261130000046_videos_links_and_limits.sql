-- =====================================================================
-- 0046: vídeos e links que a assistente envia + limites por clínica
--
-- 1. Vídeos ficam na mesma tabela das fotos (images), com kind = 'video'. O arquivo vai para o
--    mesmo bucket "clinic-images" ({clinic_id}/{uuid}.mp4): o WhatsApp e o Instagram baixam pelo
--    link público, igual às fotos. Até 16 MB (limite de vídeo do WhatsApp; o Instagram aceita 25).
-- 2. Links da clínica (avaliação no Google, reels, site...) em clinic_links. A IA só pode mandar
--    links desta lista (ou escritos pela própria clínica nas informações e perguntas frequentes).
-- 3. Quantas fotos, vídeos e links cada clínica pode cadastrar. Só a equipe LumenzIA altera, na
--    ficha da clínica no admin. O banco confere o limite em todo cadastro novo; baixar o limite
--    não apaga nada do que já existe, só impede novos.
--
-- Pode rodar mais de uma vez.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Limites por clínica
-- ---------------------------------------------------------------------
alter table public.clinics
  add column if not exists photo_limit integer not null default 40
    check (photo_limit between 0 and 500),
  add column if not exists video_limit integer not null default 5
    check (video_limit between 0 and 100),
  add column if not exists link_limit integer not null default 20
    check (link_limit between 0 and 200);

comment on column public.clinics.photo_limit is 'Fotos que a clínica pode cadastrar. Só a equipe LumenzIA altera.';
comment on column public.clinics.video_limit is 'Vídeos que a clínica pode cadastrar. Só a equipe LumenzIA altera.';
comment on column public.clinics.link_limit is 'Links que a clínica pode cadastrar. Só a equipe LumenzIA altera.';

-- ---------------------------------------------------------------------
-- Vídeos
-- ---------------------------------------------------------------------
alter table public.images
  add column if not exists kind text not null default 'foto';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'images_kind_check') then
    alter table public.images
      add constraint images_kind_check check (kind in ('foto', 'video'));
  end if;
end $$;

comment on column public.images.kind is 'foto ou video. Vídeo nunca entra em álbum.';

update storage.buckets
set file_size_limit = 16777216,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'video/mp4']
where id = 'clinic-images';

-- ---------------------------------------------------------------------
-- Links
-- ---------------------------------------------------------------------
create table if not exists public.clinic_links (
  id          uuid primary key default gen_random_uuid(),
  clinic_id   uuid not null references public.clinics (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 120),
  url         text not null check (char_length(url) <= 500 and url ~ '^https://[^\s]+$'),
  description text not null default '' check (char_length(description) <= 500), -- quando enviar
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);

create index if not exists clinic_links_clinic_idx on public.clinic_links (clinic_id, sort_order);

alter table public.clinic_links enable row level security;
grant select, insert, update, delete on public.clinic_links to authenticated;

drop policy if exists "membros veem clinic_links" on public.clinic_links;
create policy "membros veem clinic_links" on public.clinic_links
  for select to authenticated
  using (public.is_clinic_member(clinic_id) or (select public.is_admin()));
drop policy if exists "equipe cria clinic_links" on public.clinic_links;
create policy "equipe cria clinic_links" on public.clinic_links
  for insert to authenticated
  with check (public.member_can(clinic_id, 'conhecimento'));
drop policy if exists "equipe altera clinic_links" on public.clinic_links;
create policy "equipe altera clinic_links" on public.clinic_links
  for update to authenticated
  using (public.member_can(clinic_id, 'conhecimento'))
  with check (public.member_can(clinic_id, 'conhecimento'));
drop policy if exists "equipe apaga clinic_links" on public.clinic_links;
create policy "equipe apaga clinic_links" on public.clinic_links
  for delete to authenticated
  using (public.member_can(clinic_id, 'conhecimento'));

-- ---------------------------------------------------------------------
-- O banco confere o limite em todo cadastro novo (o painel avisa antes, mas quem chamar a API
-- direto também esbarra aqui). Trava a linha da clínica para dois envios ao mesmo tempo não
-- passarem do limite.
-- ---------------------------------------------------------------------
create or replace function public.enforce_clinic_media_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer;
  v_used  integer;
  v_what  text;
begin
  if tg_table_name = 'clinic_links' then
    select link_limit into v_limit from public.clinics where id = new.clinic_id for update;
    select count(*) into v_used from public.clinic_links where clinic_id = new.clinic_id;
    v_what := 'links';
  elsif new.kind = 'video' then
    select video_limit into v_limit from public.clinics where id = new.clinic_id for update;
    select count(*) into v_used from public.images where clinic_id = new.clinic_id and kind = 'video';
    v_what := 'vídeos';
  else
    select photo_limit into v_limit from public.clinics where id = new.clinic_id for update;
    select count(*) into v_used from public.images where clinic_id = new.clinic_id and kind = 'foto';
    v_what := 'fotos';
  end if;

  if v_used >= coalesce(v_limit, 0) then
    raise exception 'limite de % atingido (%)', v_what, coalesce(v_limit, 0)
      using errcode = 'P0001', hint = 'media_limit';
  end if;
  return new;
end;
$$;

revoke execute on function public.enforce_clinic_media_limit() from public, anon, authenticated;

drop trigger if exists images_limit on public.images;
create trigger images_limit
  before insert on public.images
  for each row execute function public.enforce_clinic_media_limit();

drop trigger if exists clinic_links_limit on public.clinic_links;
create trigger clinic_links_limit
  before insert on public.clinic_links
  for each row execute function public.enforce_clinic_media_limit();

-- Trocar foto por vídeo (ou o contrário) num cadastro existente furaria o limite.
create or replace function public.images_kind_is_fixed()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.kind is distinct from old.kind then
    raise exception 'não dá para trocar o tipo de um arquivo já cadastrado';
  end if;
  return new;
end;
$$;

revoke execute on function public.images_kind_is_fixed() from public, anon, authenticated;

drop trigger if exists images_kind_fixed on public.images;
create trigger images_kind_fixed
  before update on public.images
  for each row execute function public.images_kind_is_fixed();
