-- Fronta e-mailů pro hosty. Zatím se nic neodesílá: aplikace sem zprávy jen ukládá (status 'pending'),
-- odesílání se napojí později a zpracuje čekající záznamy.
create table public.email_outbox (
  id bigint generated always as identity primary key,
  reservation_id uuid references public.reservations(id) on delete set null,
  kind text not null check (kind in ('reservation_rejected')),
  to_email text not null check (char_length(to_email) between 3 and 160),
  subject text not null,
  body text not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index email_outbox_pending_idx on public.email_outbox(created_at) where status = 'pending';
alter table public.email_outbox enable row level security;
create policy app_full_access on public.email_outbox for all to katafe_app using (true) with check (true);
grant select, insert, update, delete on public.email_outbox to katafe_app;
grant usage, select on all sequences in schema public to katafe_app;
