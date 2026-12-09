-- ============================================================
-- SCAFFOLD OS – Personalfragebogen: vom Mitarbeiter ausfüllen und unterschreiben, Büro ergänzt Arbeitgeber-Felder
-- Im Supabase SQL Editor ausführen (mehrfaches Ausführen ist unschädlich).
-- Personendaten: RLS aktiv, bewusst ohne Policy; Zugriff nur über die API (Service Role).
-- ============================================================
CREATE TABLE IF NOT EXISTS public.personalfragebogen (
  employee_id uuid PRIMARY KEY REFERENCES public.employees(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'angefordert' CHECK (status IN ('angefordert', 'eingereicht')),
  daten jsonb NOT NULL DEFAULT '{}'::jsonb,
  buero jsonb NOT NULL DEFAULT '{}'::jsonb,
  angefordert_am timestamptz NOT NULL DEFAULT now(),
  eingereicht_am timestamptz,
  unterschrift text,
  unterschrift_hash text,
  unterschrieben_von uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.personalfragebogen ENABLE ROW LEVEL SECURITY;
