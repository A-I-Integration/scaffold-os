-- Phase 180: Fahrerkarte (digitaler Tachograf) mit Ablaufdatum beim Mitarbeiter, neben dem Führerschein.
-- Rein additiv. Im Supabase SQL Editor ausführen (mehrfaches Ausführen ist unschädlich).

alter table public.employees add column if not exists fahrerkarte_gueltig_bis date;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-180-fahrerkarte', 'Mitarbeiter: Fahrerkarte mit Ablaufdatum (Frist-Erinnerung wie beim Führerschein)')
on conflict (name) do nothing;

notify pgrst, 'reload schema';
