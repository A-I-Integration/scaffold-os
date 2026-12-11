-- Phase 202: Soll-Stunden je Wochentag beim Mitarbeiter (Tagesübersicht der Zeiterfassung).
-- Beispiel: {"mo":8,"di":8,"mi":8,"do":8,"fr":7}. Leer = es gilt Wochenstunden ÷ 5.
-- Rein additiv, mehrfaches Ausführen ist unschädlich. In Master UND jeder Kunden-Instanz ausführen.
alter table public.employees add column if not exists tages_soll jsonb;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-202-tages-soll', 'Mitarbeiter: Soll-Stunden je Wochentag für die Tagesübersicht')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: muss 1 liefern
select count(*) as spalte_da from information_schema.columns
where table_schema = 'public' and table_name = 'employees' and column_name = 'tages_soll';
