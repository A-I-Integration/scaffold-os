-- ============================================================
-- SCAFFOLD OS – Mitarbeiterakte: neue Dokumentkategorien, Notizen, Probezeit und Kündigung
-- Im Supabase SQL Editor ausführen (mehrfaches Ausführen ist unschädlich).
-- Alle Tabellen enthalten Personendaten: RLS aktiv, bewusst ohne Policy; Zugriff nur über die API (Service Role) für Chef und Disposition.
-- ============================================================

-- 1) Dokumentkategorien erweitern: Arbeitsvertrag & Verträge, Unterweisungen
ALTER TABLE public.employee_documents DROP CONSTRAINT IF EXISTS employee_documents_kategorie_check;
ALTER TABLE public.employee_documents ADD CONSTRAINT employee_documents_kategorie_check
  CHECK (kategorie IN ('personalien', 'lehrgang', 'g_untersuchung', 'fuehrerschein', 'sonstiges', 'vertrag', 'unterweisung'));

-- 2) Notizen je Mitarbeiter
CREATE TABLE IF NOT EXISTS public.employee_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  text text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 4000),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.employee_notes ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_employee_notes_employee ON public.employee_notes (employee_id, created_at DESC);

-- 3) Probezeit und Kündigung (1:1 zum Mitarbeiter)
CREATE TABLE IF NOT EXISTS public.employee_akte_info (
  employee_id uuid PRIMARY KEY REFERENCES public.employees(id) ON DELETE CASCADE,
  probezeit_monate smallint CHECK (probezeit_monate BETWEEN 1 AND 12),
  kuendigung_am date,
  kuendigung_durch text CHECK (kuendigung_durch IN ('arbeitgeber', 'arbeitnehmer', 'aufhebung')),
  beendigung_zum date,
  kuendigung_notiz text,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.employee_akte_info ENABLE ROW LEVEL SECURITY;
