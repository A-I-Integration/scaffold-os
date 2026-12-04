-- ============================================================
-- SCAFFOLD OS – Dokumenten-Maker: Layout für Rechnung und Angebot (Logo, Farbe, Fußzeile, AGB-Rückseite)
-- Rein additiv, mehrfach ausführbar. Einmalig im Supabase SQL-Editor ausführen.
-- Ohne gespeichertes Layout (null) bleibt das bisherige Aussehen der Dokumente unverändert.
-- ============================================================

alter table public.company_settings add column if not exists dokument_layout jsonb;
