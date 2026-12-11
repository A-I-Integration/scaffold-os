-- Phase 199: LKW-Module (Berufskraftfahrer-Qualifikation, Schlüsselzahl 95) mit eigenem Ablaufdatum beim Mitarbeiter.
-- Das Datum des Führerscheins selbst bleibt in license_expires. Rein additiv, mehrfaches Ausführen ist unschädlich.

alter table public.employees add column if not exists fuehrerschein_module_gueltig_bis date;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-199-fuehrerschein-module', 'Mitarbeiter: LKW-Module (alle 5 Jahre) mit eigenem Ablaufdatum, Frist-Erinnerung wie beim Führerschein')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: muss 1 liefern
select count(*) as spalte_da from information_schema.columns
where table_schema = 'public' and table_name = 'employees' and column_name = 'fuehrerschein_module_gueltig_bis';
