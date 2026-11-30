-- Bauabschnitt je Rechnung (Teilschlussrechnung z. B. für Dach, Fassade)
-- Rein additiv, keine bestehenden Daten werden verändert. Vor dem Deploy der App ausführen.
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS bauabschnitt text;
CREATE INDEX IF NOT EXISTS invoices_bauabschnitt_idx ON invoices (project_id, bauabschnitt);
-- Prüfung: die Spalte muss erscheinen
SELECT column_name, data_type FROM information_schema.columns
WHERE table_name = 'invoices' AND column_name = 'bauabschnitt';
