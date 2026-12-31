-- Phase 243: Externe Dienste je Betrieb abschaltbar (Einstellungen → Sicherheit & Daten)
-- {"google_karten": false, "osm_dienste": true, "autodesk": true}; fehlt ein Eintrag oder die Spalte, ist der Dienst an.
alter table public.company_settings add column if not exists externe_dienste jsonb;
notify pgrst, 'reload schema';

-- Kontrolle: muss 1 zurückgeben
select count(*) as spalte_vorhanden from information_schema.columns
 where table_schema = 'public' and table_name = 'company_settings' and column_name = 'externe_dienste';
