-- ============================================================
-- SCAFFOLD OS – Mitarbeiter-Dokumente: für den Mitarbeiter im eigenen Zugang sichtbar
-- Ein Dokument (z. B. Badge Social Luxemburg, A1-Bescheinigung) kann für den Mitarbeiter freigegeben werden.
-- Im Supabase SQL Editor ausführen (mehrfaches Ausführen ist unschädlich).
-- ============================================================
ALTER TABLE public.employee_documents ADD COLUMN IF NOT EXISTS fuer_mitarbeiter boolean NOT NULL DEFAULT false;
