-- ============================================================
-- Gerüstabschnitte je Baustelle: Status, Freigabe durch die befähigte Person, Aushang-Historie.
-- Jeder Abschnitt hat einen eigenen Status (im Aufbau, freigegeben, gesperrt, im Umbau, im Abbau, abgebaut).
-- Jede Statusänderung steht unveränderlich im Verlauf; jede Freigabe erzeugt ein neues Aushang-PDF.
-- Rein additiv. Einmalig im Supabase Dashboard -> SQL Editor ausführen.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.geruest_abschnitte (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  bezeichnung text NOT NULL,
  status text NOT NULL DEFAULT 'in_aufbau'
    CHECK (status IN ('in_aufbau','freigegeben','gesperrt','in_umbau','im_abbau','abgebaut')),
  eingeruestete_flaechen text,
  verwendungszweck text,
  geplante_arbeiten text,
  freigegeben_von text,
  freigegeben_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid
);
CREATE INDEX IF NOT EXISTS idx_geruest_abschnitte_projekt ON public.geruest_abschnitte (project_id);

CREATE TABLE IF NOT EXISTS public.geruest_abschnitt_ereignisse (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  abschnitt_id uuid NOT NULL REFERENCES public.geruest_abschnitte(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  von_status text,
  nach_status text NOT NULL,
  durch_name text,
  befaehigte_person text,
  notiz text,
  aushang_path text,
  aushang_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_geruest_ereignisse_projekt ON public.geruest_abschnitt_ereignisse (project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_geruest_ereignisse_abschnitt ON public.geruest_abschnitt_ereignisse (abschnitt_id, created_at DESC);

-- Zugriff nur über den Server (Service-Rolle)
ALTER TABLE public.geruest_abschnitte ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.geruest_abschnitt_ereignisse ENABLE ROW LEVEL SECURITY;
