-- ============================================================
-- SCAFFOLD OS – Kundenportal: Anfrage nachträglich ergänzen (Dateien, Hinweise)
-- Rein additiv, mehrfach ausführbar. Einmalig im Supabase SQL-Editor ausführen.
-- ============================================================

alter table public.externe_anfragen add column if not exists nachreich_code text;
