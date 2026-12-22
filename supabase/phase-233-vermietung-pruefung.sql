-- Phase 233: Materialvermietung – Übergabe- und Rückgabeprüfung (Stückzahlen, Zustand, Fotos). Rein additiv.
-- Im Supabase SQL-Editor ausführen (auf BEIDEN Datenbanken). Die Fotos liegen im bestehenden Speicher „project-media“ unter vermietung/<id>/.
alter table public.material_rentals add column if not exists pruefung jsonb not null default '{}'::jsonb;
alter table public.material_rentals drop constraint if exists material_rentals_pruefung_check;
alter table public.material_rentals add constraint material_rentals_pruefung_check check (jsonb_typeof(pruefung) = 'object');
notify pgrst, 'reload schema';

insert into public.schema_migrationen (name, bemerkung)
values ('phase-233-vermietung-pruefung', 'Materialvermietung: Übergabe- und Rückgabeprüfung mit Fotos')
on conflict (name) do nothing;

-- Kontrolle: muss 1 liefern
select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'material_rentals' and column_name = 'pruefung';
