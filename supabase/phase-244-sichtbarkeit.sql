-- Phase 244: Sichtbarkeit je Betrieb (Einstellungen → Sicherheit & Daten)
-- {"preise_margen": ["bauleiter"], "loehne_kosten": [], "kundendaten": []}: Rollen, für die der Bereich ausgeblendet ist.
-- Fehlt ein Eintrag oder die Spalte, gelten die festen Rechte unverändert. Der Administrator ist nie ausgeblendet.
alter table public.company_settings add column if not exists sichtbarkeit jsonb;
notify pgrst, 'reload schema';

-- Kontrolle: muss 1 zurückgeben
select count(*) as spalte_vorhanden from information_schema.columns
 where table_schema = 'public' and table_name = 'company_settings' and column_name = 'sichtbarkeit';
