-- ============================================================
-- Phase 228: KI-Schalter je Betrieb (Einstellungen → KI-Funktionen).
-- • company_settings.ki_aktiv: true oder leer = KI-Funktionen an (bisheriges Verhalten), false = aus.
--   Ist der Schalter aus, geht keine Anfrage an einen KI-Dienst.
-- Rein additiv, mehrfach ausführbar. In Master UND jeder Kunden-Instanz einmal im Supabase SQL-Editor ausführen.
-- ============================================================
alter table public.company_settings add column if not exists ki_aktiv boolean;
comment on column public.company_settings.ki_aktiv is 'KI-Funktionen des Betriebs: true oder leer = an, false = aus (keine Anfrage an KI-Dienste).';
notify pgrst, 'reload schema';
-- Kontrolle: muss 1 liefern
select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'company_settings' and column_name = 'ki_aktiv';
