-- ============================================================
-- SCAFFOLD OS – Lead-Termine: Interessen vorab wählen
-- ============================================================
-- EINMALIG im SQL-Editor der MASTER-Supabase ausführen
-- (nicht in Kunden-Instanzen). Ohne diese Spalte funktioniert die
-- Buchung weiter, die Auswahl wird dann nur in der Mail an uns
-- mitgeschickt und nicht gespeichert.
-- ============================================================

ALTER TABLE lead_termine ADD COLUMN IF NOT EXISTS interessen text[];
