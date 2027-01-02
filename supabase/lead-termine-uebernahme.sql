-- ============================================================
-- SCAFFOLD OS – Terminanfragen: Übernahme als Kunde
-- EINMALIG im SQL-Editor der MASTER-Supabase ausführen
-- (dort, wo lead_termine liegt).
-- Merkt sich, welcher Kunde aus einer Terminbuchung entstanden ist.
-- ============================================================

ALTER TABLE lead_termine ADD COLUMN IF NOT EXISTS kunde_id uuid;
ALTER TABLE lead_termine ADD COLUMN IF NOT EXISTS uebernommen_am timestamptz;
