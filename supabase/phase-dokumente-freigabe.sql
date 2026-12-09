-- ============================================================
-- SCAFFOLD OS – erstellte Dokumente: Freigabe an den Mitarbeiter und digitale Unterschrift
-- Voraussetzung: phase-dokumentvorlagen.sql. Im Supabase SQL Editor ausführen (mehrfaches Ausführen ist unschädlich).
-- ============================================================
ALTER TABLE public.employee_erstellte_dokumente ADD COLUMN IF NOT EXISTS fuer_mitarbeiter boolean NOT NULL DEFAULT false;
ALTER TABLE public.employee_erstellte_dokumente ADD COLUMN IF NOT EXISTS gesendet_am timestamptz;
ALTER TABLE public.employee_erstellte_dokumente ADD COLUMN IF NOT EXISTS unterschrift_noetig boolean NOT NULL DEFAULT false;
ALTER TABLE public.employee_erstellte_dokumente ADD COLUMN IF NOT EXISTS unterschrieben_am timestamptz;
ALTER TABLE public.employee_erstellte_dokumente ADD COLUMN IF NOT EXISTS unterschrift text;
ALTER TABLE public.employee_erstellte_dokumente ADD COLUMN IF NOT EXISTS unterschrift_hash text;
ALTER TABLE public.employee_erstellte_dokumente ADD COLUMN IF NOT EXISTS unterschrieben_von uuid;
