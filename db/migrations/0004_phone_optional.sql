-- Telefon u rezervace vytvořené obsluhou je nepovinný (doporučený). Veřejný webový formulář ho dál vyžaduje v aplikaci.
alter table public.reservations drop constraint reservations_phone_check;
alter table public.reservations add constraint reservations_phone_check check (char_length(phone) <= 40);
