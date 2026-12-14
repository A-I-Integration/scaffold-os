-- Phase 204: Stundenkürzung am Tag mit internem Grund
--  time_entries.hours bleibt die gebuchte Zeit NACH der Kürzung (Lohn, Soll, Steuerberater rechnen damit).
--  kuerzung_stunden = abgezogene Stunden, kuerzung_grund = nur für Admin/Disposition sichtbar.
-- Mehrfach ausführbar. In beiden Supabase-Projekten ausführen.

alter table public.time_entries add column if not exists kuerzung_stunden numeric(5,2) not null default 0;
alter table public.time_entries add column if not exists kuerzung_grund text;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-204-zeit-kuerzung', 'Zeiterfassung: Stundenkürzung mit internem Grund')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: erwartet 2
select count(*) as spalten from information_schema.columns where table_schema = 'public' and table_name = 'time_entries' and column_name in ('kuerzung_stunden', 'kuerzung_grund');
