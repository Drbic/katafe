-- Stav "nedorazil" (host nepřišel bez omluvy) a událost pro historii.
-- Usazování hostů se už nepoužívá; stav 'seated' zůstává povolený jen kvůli starým záznamům.
alter table public.reservations drop constraint reservations_status_check;
alter table public.reservations add constraint reservations_status_check
  check (status in ('pending', 'confirmed', 'seated', 'completed', 'cancelled', 'rejected', 'no_show'));
alter table public.reservation_events drop constraint reservation_events_event_type_check;
alter table public.reservation_events add constraint reservation_events_event_type_check
  check (event_type in ('created', 'approved', 'rejected', 'cancelled', 'updated', 'table_changed',
                        'status_changed', 'seated', 'completed', 'deleted', 'no_show'));
update public.reservations set status = 'confirmed', updated_at = now() where status = 'seated';
create index if not exists reservations_no_show_idx on public.reservations(status) where status = 'no_show';
