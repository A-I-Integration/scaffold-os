-- ============================================================
-- Baustellenmappe: eigene Reiter für Unterlagen (z. B. „Bauherr“, „Fotos“).
-- Rein additiv. Einmalig im Supabase Dashboard -> SQL Editor ausführen.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.project_mappe_reiter (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_project_mappe_reiter_projekt ON public.project_mappe_reiter (project_id);

-- Zugriff nur über den Server (Service-Rolle)
ALTER TABLE public.project_mappe_reiter ENABLE ROW LEVEL SECURITY;
