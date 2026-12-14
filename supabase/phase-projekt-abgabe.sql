-- ============================================================
-- SCAFFOLD OS – Abgabetermin bei Anfragen & Angeboten (Projekte), mit Erinnerung
-- Rein additiv, mehrfach ausführbar. Einmalig im Supabase SQL-Editor ausführen.
-- ============================================================

alter table public.projects add column if not exists abgabedatum date;
alter table public.projects add column if not exists abgabe_uhrzeit text;
alter table public.projects add column if not exists abgabe_erinnerungen jsonb not null default '{}'::jsonb;

create index if not exists projects_abgabe_idx on public.projects (abgabedatum) where abgabedatum is not null;
