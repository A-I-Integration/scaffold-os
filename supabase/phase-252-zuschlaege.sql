-- Phase 252: Zuschläge und Lohnausgleich je Betrieb (Einstellungen → Planung & Betrieb) für die Brutto-Vorschau
-- zuschlaege: jsonb { feiertag:{aktiv,prozent,prozentSonntag}, sonntag:{aktiv,prozent}, lohnausgleich:{aktiv,tage:["12-24",…]} }. Leer = alles aus.
-- Rein additiv, gefahrlos mehrfach ausführbar. Auf BEIDEN Datenbanken ausführen (scaffold-os und spanier-bichler) und in jeder Kunden-Instanz.
alter table public.company_settings add column if not exists zuschlaege jsonb;
insert into public.schema_migrationen (name, bemerkung)
values ('phase-252-zuschlaege', 'Zuschläge und Lohnausgleich je Betrieb')
on conflict (name) do nothing;
notify pgrst, 'reload schema';

-- Kontrolle: muss 1 zurückgeben
select count(*) as spalte_vorhanden from information_schema.columns
 where table_schema = 'public' and table_name = 'company_settings' and column_name = 'zuschlaege';
