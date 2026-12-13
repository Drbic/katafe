-- Oznámení se zobrazují vždy jako vyskakovací okno; "manual" = dokud ho správce nevypne.
alter table public.announcements add column manual boolean not null default false;
update public.announcements set display_type = 'modal' where display_type <> 'modal';

-- Nepovinný obrázek k oznámení (zmenšený v prohlížeči před nahráním).
create table public.announcement_images (
  announcement_id uuid primary key references public.announcements(id) on delete cascade,
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
  data bytea not null check (octet_length(data) <= 1500000),
  updated_at timestamptz not null default now()
);
alter table public.announcement_images enable row level security;
create policy app_full_access on public.announcement_images for all to katafe_app using (true) with check (true);
grant select, insert, update, delete on public.announcement_images to katafe_app;
