-- ============================================================
-- Phase 178: Lieferschein vor Ort unterschreiben
--
-- Zeitpunkt der Unterschrift am Lieferschein. Die Unterschrift selbst (signature_data_url) und der Name
-- (signed_by_name) gibt es seit Phase 37. Rein additiv, mehrfach ausführbar.
-- Einmalig im Supabase Dashboard -> SQL Editor ausführen.
-- ============================================================

ALTER TABLE delivery_notes ADD COLUMN IF NOT EXISTS signed_at timestamptz;

-- Bereits unterschriebene Lieferscheine bekommen als Zeitpunkt ihr Erstellungsdatum
UPDATE delivery_notes SET signed_at = created_at WHERE signature_data_url IS NOT NULL AND signed_at IS NULL;
