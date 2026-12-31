-- ============================================================
-- Phase 242: Einstellbare Bewertungsstufen und Score-Schwellen (Einstellungen → Kundenbewertung).
-- company_settings.bonitaet_einstellungen: JSON mit bezeichnungen, abzuege (je Stufe AAA–C), gruenAb, orangeAb.
-- Leer = Standardwerte. Rein additiv, mehrfach ausführbar. In Master UND jeder Kunden-Instanz einmal im Supabase SQL-Editor ausführen.
-- ============================================================
alter table public.company_settings add column if not exists bonitaet_einstellungen jsonb;
notify pgrst, 'reload schema';
-- Kontrolle: muss 1 liefern
select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'company_settings' and column_name = 'bonitaet_einstellungen';
