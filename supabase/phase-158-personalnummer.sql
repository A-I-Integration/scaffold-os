-- ============================================================
-- Phase 158: Personalnummer am Mitarbeiter (fuer den DATEV-Lohn-Export)
-- Rein additiv. In Master UND jeder Kunden-Instanz einmal im
-- Supabase SQL Editor ausfuehren.
-- Leer = der Export nimmt wie bisher ein Kuerzel aus der Mitarbeiter-ID.
-- ============================================================
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS personalnummer text;
CREATE UNIQUE INDEX IF NOT EXISTS employees_personalnummer_eindeutig ON public.employees (personalnummer) WHERE personalnummer IS NOT NULL;
