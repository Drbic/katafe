-- KATAFE: schéma administrace (uživatelé, stoly, rezervace, doba, oznámení, historie).
-- Spouští se jednou na Supabase projektu. Všechny časy v tabulkách jsou lokální (Europe/Prague):
-- datum jako `date`, čas jako počet minut od půlnoci (0–1440), ať se nemíchají časová pásma.

create extension if not exists btree_gist;

-- ---------- uživatelé a přihlášení ----------
create table app_users (
  id uuid primary key default gen_random_uuid(),
  username text not null unique check (username = lower(username) and char_length(username) between 2 and 40),
  display_name text not null check (char_length(display_name) between 1 and 80),
  password_hash text not null,
  role text not null check (role in ('admin', 'staff')),
  active boolean not null default true,
  must_change_password boolean not null default false,
  failed_attempts int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);

create table app_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app_users(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  last_seen_at timestamptz not null default now(),
  user_agent text
);
create index app_sessions_user_idx on app_sessions(user_id);
create index app_sessions_expires_idx on app_sessions(expires_at);

-- ---------- zóny a stoly ----------
create table zones (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  sort_order int not null default 0,
  active boolean not null default true
);
create unique index zones_name_active_idx on zones(lower(name)) where active;

create table cafe_tables (
  id uuid primary key default gen_random_uuid(),
  zone_id uuid not null references zones(id) on delete restrict,
  label text not null check (char_length(label) between 1 and 30),
  capacity int not null check (capacity between 1 and 40),
  shape text not null default 'square' check (shape in ('round', 'rect', 'square')),
  x numeric(5,2) not null default 50 check (x between 0 and 100),
  y numeric(5,2) not null default 50 check (y between 0 and 100),
  active boolean not null default true
);
create unique index cafe_tables_label_idx on cafe_tables(zone_id, lower(label)) where active;

-- ---------- rezervace ----------
create table reservations (
  id uuid primary key default gen_random_uuid(),
  status text not null check (status in ('pending', 'confirmed', 'seated', 'completed', 'cancelled', 'rejected')),
  guest_name text not null check (char_length(guest_name) between 1 and 120),
  phone text not null check (char_length(phone) between 3 and 40),
  email text check (email is null or char_length(email) <= 160),
  party_size int not null check (party_size between 1 and 60),
  res_date date not null,
  start_min int not null check (start_min between 0 and 1439),
  duration_min int not null check (duration_min between 15 and 1440),
  end_min int generated always as (start_min + duration_min) stored,
  guest_note text check (guest_note is null or char_length(guest_note) <= 1000),
  staff_note text check (staff_note is null or char_length(staff_note) <= 2000),
  source text not null check (source in ('web', 'admin')),
  extra_table boolean not null default false,
  extra_zone_id uuid references zones(id) on delete set null,
  reject_reason text,
  created_by uuid references app_users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reservation_ends_same_day check (start_min + duration_min <= 1440)
);
create index reservations_date_idx on reservations(res_date, start_min);
create index reservations_status_idx on reservations(status);
create index reservations_phone_idx on reservations(phone);

-- Přiřazené stoly. Sloupce date/span/is_blocking jsou kopie z rezervace (drží je trigger) a
-- exclusion constraint na nich zaručuje, že jeden stůl nemůže být ve stejný čas dvakrát obsazený,
-- ani když dva kolegové potvrdí rezervaci naráz.
create table reservation_tables (
  reservation_id uuid not null references reservations(id) on delete cascade,
  table_id uuid not null references cafe_tables(id) on delete restrict,
  res_date date not null,
  span int4range not null,
  is_blocking boolean not null default false,
  primary key (reservation_id, table_id),
  constraint no_double_booking exclude using gist (table_id with =, res_date with =, span with &&) where (is_blocking)
);
create index reservation_tables_table_idx on reservation_tables(table_id, res_date);

create function sync_reservation_tables() returns trigger
language plpgsql
set search_path = public
as $$
begin
  update reservation_tables
     set res_date = new.res_date,
         span = int4range(new.start_min, new.end_min),
         is_blocking = new.status in ('confirmed', 'seated')
   where reservation_id = new.id;
  return new;
end
$$;

create trigger reservations_sync_tables
after update of status, res_date, start_min, duration_min on reservations
for each row execute function sync_reservation_tables();

-- ---------- historie změn ----------
create table reservation_events (
  id bigint generated always as identity primary key,
  reservation_id uuid not null,
  event_type text not null check (event_type in (
    'created', 'approved', 'rejected', 'cancelled', 'updated', 'table_changed',
    'status_changed', 'seated', 'completed', 'deleted')),
  source text not null check (source in ('web', 'admin')),
  actor_id uuid,
  actor_name text,
  summary jsonb not null,
  changes jsonb not null default '[]'::jsonb,
  note text,
  created_at timestamptz not null default now()
);
create index reservation_events_res_idx on reservation_events(reservation_id, created_at);
create index reservation_events_created_idx on reservation_events(created_at desc);

-- ---------- otevírací doba ----------
create table opening_hours (
  weekday int primary key check (weekday between 1 and 7),          -- 1 = pondělí … 7 = neděle
  closed boolean not null default false,
  open_min int check (open_min between 0 and 1440),
  close_min int check (close_min between 0 and 1440),
  open2_min int check (open2_min between 0 and 1440),               -- volitelný druhý blok dne
  close2_min int check (close2_min between 0 and 1440),
  note text check (note is null or char_length(note) <= 120),
  web_from_min int check (web_from_min between 0 and 1439),         -- online rezervace: první a poslední čas
  web_to_min int check (web_to_min between 0 and 1439),
  constraint hours_valid check (closed or (open_min is not null and close_min is not null and close_min > open_min)),
  constraint hours2_valid check (open2_min is null or (close2_min is not null and close_min is not null and open2_min >= close_min and close2_min > open2_min)),
  constraint web_valid check ((web_from_min is null and web_to_min is null) or (web_from_min is not null and web_to_min is not null and web_to_min >= web_from_min))
);

create table hours_exceptions (
  id uuid primary key default gen_random_uuid(),
  ex_date date not null unique,
  closed boolean not null default false,
  open_min int check (open_min between 0 and 1440),
  close_min int check (close_min between 0 and 1440),
  note text check (note is null or char_length(note) <= 120),
  constraint exception_valid check (closed or (open_min is not null and close_min is not null and close_min > open_min))
);

-- ---------- oznámení a výluky ----------
create table announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 160),
  body text check (body is null or char_length(body) <= 2000),
  valid_from timestamptz not null,
  valid_to timestamptz not null,
  display_type text not null check (display_type in ('banner', 'modal')),
  blocks_reservations boolean not null default false,
  active boolean not null default true,
  created_by uuid references app_users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint announcement_range check (valid_to > valid_from)
);
create index announcements_valid_idx on announcements(valid_to, valid_from);

-- ---------- zabezpečení ----------
-- Veřejné Supabase API (anon / authenticated) k těmto tabulkám nesmí. Přistupuje se jen
-- ze serveru přes vyhrazenou roli katafe_app (vytváří se zvlášť, heslo není v repozitáři).
alter table app_users enable row level security;
alter table app_sessions enable row level security;
alter table zones enable row level security;
alter table cafe_tables enable row level security;
alter table reservations enable row level security;
alter table reservation_tables enable row level security;
alter table reservation_events enable row level security;
alter table opening_hours enable row level security;
alter table hours_exceptions enable row level security;
alter table announcements enable row level security;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on function sync_reservation_tables() from public, anon, authenticated;
