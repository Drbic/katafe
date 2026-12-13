-- Výjimky v otevírací době: "manual" = mimořádné uzavření zadané správcem, "holiday" = přepínač u státního svátku.
alter table public.hours_exceptions add column kind text not null default 'manual' check (kind in ('manual', 'holiday'));
