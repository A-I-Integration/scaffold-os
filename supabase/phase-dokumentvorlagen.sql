-- ============================================================
-- SCAFFOLD OS – Dokumentvorlagen (Textbausteine) und erstellte Dokumente je Mitarbeiter
-- Im Supabase SQL Editor ausführen (mehrfaches Ausführen ist unschädlich).
-- Personendaten: RLS aktiv, bewusst ohne Policy; Zugriff nur über die API (Service Role) für den Chef.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.dokument_vorlagen (
  art text PRIMARY KEY CHECK (art IN ('arbeitsvertrag_befristet', 'arbeitsvertrag_unbefristet', 'unterweisung', 'kuendigung', 'arbeitgeberdarlehen', 'abmahnung')),
  inhalt text NOT NULL DEFAULT '' CHECK (char_length(inhalt) <= 60000),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.dokument_vorlagen ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.employee_erstellte_dokumente (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  art text NOT NULL CHECK (art IN ('arbeitsvertrag_befristet', 'arbeitsvertrag_unbefristet', 'unterweisung', 'kuendigung', 'arbeitgeberdarlehen', 'abmahnung')),
  titel text NOT NULL CHECK (char_length(titel) BETWEEN 1 AND 200),
  inhalt text NOT NULL CHECK (char_length(inhalt) <= 60000),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.employee_erstellte_dokumente ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_employee_erstellte_dokumente_employee ON public.employee_erstellte_dokumente (employee_id, created_at DESC);
