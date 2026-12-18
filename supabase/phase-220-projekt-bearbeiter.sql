-- ============================================================
-- Phase 220: Wer hat ein Projekt (eine Anfrage) zuletzt bearbeitet?
-- Zwei Spalten am Projekt. Die App füllt sie beim Speichern. Ohne diese Spalten läuft alles weiter, es wird nur nichts angezeigt.
-- Idempotent.
-- ============================================================
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS zuletzt_bearbeitet_von text;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS zuletzt_bearbeitet_am timestamptz;
