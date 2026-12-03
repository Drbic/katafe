-- Role pro server aplikace. Heslo se nastavuje zvlášť (create role katafe_app login password '...'),
-- v repozitáři není. Role nemá žádná práva nad rámec CRUD v schématu public.
grant usage on schema public to katafe_app;
grant select, insert, update, delete on all tables in schema public to katafe_app;
grant usage, select on all sequences in schema public to katafe_app;
-- RLS je u všech tabulek zapnuté; role katafe_app má na každé tabulce politiku "app_full_access".
