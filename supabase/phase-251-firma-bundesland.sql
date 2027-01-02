-- Phase 251: Bundesland des Betriebs (Einstellungen → Firmenprofil) für die gesetzlichen Feiertage
-- bundesland: Kürzel des Bundeslands (BW, BY, BE, BB, HB, HH, HE, MV, NI, NW, RP, SL, SN, ST, SH, TH). Leer = automatisch nach der PLZ der Firmendaten.
-- Rein additiv, gefahrlos mehrfach ausführbar. Auf BEIDEN Datenbanken ausführen (scaffold-os und spanier-bichler) und in jeder Kunden-Instanz.
alter table public.company_settings add column if not exists bundesland text;
insert into public.schema_migrationen (name, bemerkung)
values ('phase-251-firma-bundesland', 'Bundesland des Betriebs für Feiertage')
on conflict (name) do nothing;
notify pgrst, 'reload schema';

-- Kontrolle: muss 1 zurückgeben
select count(*) as spalte_vorhanden from information_schema.columns
 where table_schema = 'public' and table_name = 'company_settings' and column_name = 'bundesland';
