-- Rechnung: Beginn des Leistungszeitraums (Ende = leistungsdatum)
-- Mehrfach ausführbar.
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS leistung_von date;
