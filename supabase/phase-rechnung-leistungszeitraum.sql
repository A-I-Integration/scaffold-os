-- Leistungszeitraum je Rechnung: Beginn (optional). Das bisherige Feld leistungsdatum bleibt das Ende des Zeitraums bzw. das Leistungsdatum.
-- Rein additiv, keine bestehenden Daten werden verändert. Vor dem Deploy der App ausführen.
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS leistung_von date;
-- Prüfung: die Spalte muss erscheinen
SELECT column_name, data_type FROM information_schema.columns
WHERE table_name = 'invoices' AND column_name = 'leistung_von';
