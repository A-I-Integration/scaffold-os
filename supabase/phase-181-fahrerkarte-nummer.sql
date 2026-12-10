-- Phase 181: Fahrerkarte – Kartennummer beim Mitarbeiter (neben dem Ablaufdatum aus phase-180).
-- Rein additiv. Im Supabase SQL Editor ausführen (mehrfaches Ausführen ist unschädlich).

alter table public.employees add column if not exists fahrerkarte_nummer text;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-181-fahrerkarte-nummer', 'Mitarbeiter: Kartennummer der Fahrerkarte')
on conflict (name) do nothing;

notify pgrst, 'reload schema';
