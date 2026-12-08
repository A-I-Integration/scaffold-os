-- ============================================================
-- Phase 163: Freimeldung über den QR-Code am Gerüst
-- Der Auftraggeber meldet auf der Seite der Baustellenmappe (QR-Code, ohne Login), ab wann das Gerüst
-- bzw. ein Bereich frei ist. Die Meldung landet beim Betrieb und wird dort bestätigt oder abgelehnt.
-- Nichts wird dadurch automatisch abgebaut oder abgerechnet.
-- Rein additiv. Einmalig im Supabase Dashboard -> SQL Editor ausführen (Master UND Kunden-Instanz).
-- ============================================================

CREATE TABLE IF NOT EXISTS public.project_freimeldungen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  name text NOT NULL,
  bereich text,
  frei_ab date NOT NULL,
  bemerkung text,
  status text NOT NULL DEFAULT 'neu' CHECK (status IN ('neu', 'bestaetigt', 'abgelehnt')),
  created_at timestamptz NOT NULL DEFAULT now(),
  bearbeitet_at timestamptz,
  bearbeitet_von uuid
);

CREATE INDEX IF NOT EXISTS idx_project_freimeldungen_projekt ON public.project_freimeldungen (project_id, status, created_at DESC);

-- Zugriff nur über den Server (Service-Rolle)
ALTER TABLE public.project_freimeldungen ENABLE ROW LEVEL SECURITY;
