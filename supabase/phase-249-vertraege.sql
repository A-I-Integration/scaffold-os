-- ============================================================
-- SCAFFOLD OS – Vertragsverwaltung (Kunden, Lieferanten/Dienstleister, Nachunternehmer, Mitarbeiter)
-- EINMALIG im Supabase SQL-Editor ausführen.
-- Zugriff nur über die API-Routen (Service Role). RLS an, bewusst keine Policies.
-- Verknüpfungen (kunde_id, nachunternehmer_id, mitarbeiter_id) sind einfache Verweise ohne Fremdschlüssel;
-- die API prüft, dass es den Eintrag gibt.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.vertraege (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vertrag_nr            integer GENERATED ALWAYS AS IDENTITY,
  art                   text NOT NULL CHECK (art IN ('kunde', 'lieferant', 'nachunternehmer', 'mitarbeiter')),
  titel                 text NOT NULL,
  partner_text          text,
  kunde_id              uuid,
  nachunternehmer_id    uuid,
  mitarbeiter_id        uuid,
  beginn                date,
  ende                  date,
  kuendigungsfrist_tage integer CHECK (kuendigungsfrist_tage IS NULL OR (kuendigungsfrist_tage >= 0 AND kuendigungsfrist_tage <= 3650)),
  verlaengerung_monate  integer CHECK (verlaengerung_monate IS NULL OR (verlaengerung_monate >= 1 AND verlaengerung_monate <= 120)),
  wert_eur              numeric(12,2) CHECK (wert_eur IS NULL OR wert_eur >= 0),
  notiz                 text,
  status                text NOT NULL DEFAULT 'aktiv' CHECK (status IN ('aktiv', 'gekuendigt', 'beendet')),
  gekuendigt_am         date,
  created_by            uuid,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.vertrag_dokumente (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vertrag_id    uuid NOT NULL REFERENCES public.vertraege(id) ON DELETE CASCADE,
  file_name     text NOT NULL,
  file_type     text,
  size_bytes    bigint,
  storage_path  text NOT NULL,
  uploaded_by   uuid,
  bestaetigt_am timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.vertraege ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vertrag_dokumente ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_vertraege_ende ON public.vertraege(ende);
CREATE INDEX IF NOT EXISTS idx_vertraege_kunde ON public.vertraege(kunde_id);
CREATE INDEX IF NOT EXISTS idx_vertrag_dokumente_vertrag ON public.vertrag_dokumente(vertrag_id);
