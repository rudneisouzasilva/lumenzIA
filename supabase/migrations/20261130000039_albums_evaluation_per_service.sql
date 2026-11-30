-- Álbuns de fotos e avaliação específica por procedimento.
--
-- images.album: fotos com o mesmo nome de álbum vão juntas quando a assistente escolhe uma delas.
-- services.required_evaluation_id: qual avaliação vale para este procedimento (null = qualquer
-- avaliação, como antes).
-- Pode rodar mais de uma vez.

alter table public.images
  add column if not exists album text not null default '';

do $$ begin
  alter table public.images
    add constraint images_album_length check (char_length(album) <= 60);
exception when duplicate_object then null;
end $$;

alter table public.services
  add column if not exists required_evaluation_id uuid
    references public.services (id) on delete set null;

do $$ begin
  alter table public.services
    add constraint services_required_evaluation_not_self
    check (required_evaluation_id is null or required_evaluation_id <> id);
exception when duplicate_object then null;
end $$;
