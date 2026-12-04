-- ============================================================
-- Baustellenmappe: Meldungen zum Gerüststand (z. B. „Gerüst freigemeldet am … zum …“,
-- „Gerüst befindet sich im Abbau – Arbeiten und Betreten verboten“).
-- Sie erscheinen ganz oben auf der Seite, die der QR-Code am Gerüst öffnet.
-- Rein additiv. Einmalig im Supabase Dashboard -> SQL Editor ausführen.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.project_meldungen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  art text NOT NULL,
  am date,
  zum date,
  zusatz text,
  aktiv boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  beendet_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_project_meldungen_projekt ON public.project_meldungen (project_id, aktiv);

-- Zugriff nur über den Server (Service-Rolle)
ALTER TABLE public.project_meldungen ENABLE ROW LEVEL SECURITY;
