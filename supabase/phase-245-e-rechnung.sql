-- Phase 245: E-Rechnung je Betrieb (Einstellungen → Zahlungen & Mahnwesen → E-Rechnung)
-- erechnung_ueber_grenze: war der Gesamtumsatz des Betriebs 2026 über 800.000 €? true = ja, false = nein, leer = nicht festgelegt.
-- Leer heißt: „Nur PDF“ ist im Versand für inländische Geschäftskunden gesperrt, bis die Angabe gemacht ist (ZUGFeRD und XRechnung gehen immer).
alter table public.company_settings add column if not exists erechnung_ueber_grenze boolean;
notify pgrst, 'reload schema';

-- Kontrolle: muss 1 zurückgeben
select count(*) as spalte_vorhanden from information_schema.columns
 where table_schema = 'public' and table_name = 'company_settings' and column_name = 'erechnung_ueber_grenze';
