-- ============================================================
-- SCAFFOLD OS – Prüfungen & Fristen: Erinnerung 30 Tage (ein Monat) vor Fälligkeit
-- Ohne diese Spalte erinnert die App wie bisher nur 14 und 7 Tage vorher.
-- Im Supabase SQL Editor ausführen (mehrfaches Ausführen ist unschädlich).
-- ============================================================
ALTER TABLE public.fahrzeug_fristen ADD COLUMN IF NOT EXISTS erinnerung_t30 date;
