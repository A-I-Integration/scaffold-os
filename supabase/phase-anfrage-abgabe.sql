-- ============================================================
-- SCAFFOLD OS – Abgabe-/Submissionstermin bei externen Anfragen (mit Erinnerung)
-- Rein additiv, mehrfach ausführbar. Einmalig im Supabase SQL-Editor ausführen.
-- ============================================================

alter table public.externe_anfragen add column if not exists abgabedatum date;
alter table public.externe_anfragen add column if not exists abgabe_uhrzeit text;
alter table public.externe_anfragen add column if not exists abgabe_erinnerungen jsonb not null default '{}'::jsonb;

create index if not exists externe_anfragen_abgabe_idx on public.externe_anfragen (abgabedatum) where abgabedatum is not null;
