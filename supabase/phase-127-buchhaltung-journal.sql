-- Phase 127: Buchhaltung, Baustein 1 – Kontenplan und Buchungsjournal (doppelte Buchführung). Rein additiv.
-- Vor dem Deploy der App im Supabase SQL-Editor ausführen.
--
-- Es wird KEIN Kontenrahmen vorgegeben: Konten legt die Firma (bzw. ihre Steuerberatung) selbst an.
-- Gebuchte Buchungen sind unveränderlich (Trigger blockiert UPDATE und DELETE). Korrektur = Stornobuchung (storno_von) plus neue Buchung.
-- Zugriff nur über den Server (Service-Key): RLS aktiv, bewusst ohne Policy für Browser-Sitzungen.

CREATE TABLE IF NOT EXISTS public.buchhaltung_konten (
  nummer text PRIMARY KEY CHECK (nummer ~ '^[0-9]{3,8}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  art text NOT NULL CHECK (art IN ('bestand', 'aufwand', 'ertrag')),
  aktiv boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS public.buchhaltung_buchungen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  belegdatum date NOT NULL,
  belegnummer text NOT NULL CHECK (length(btrim(belegnummer)) > 0),
  buchungstext text NOT NULL CHECK (length(btrim(buchungstext)) > 0),
  beleg_ref text,
  storno_von uuid REFERENCES public.buchhaltung_buchungen(id),
  -- [{"konto":"1200","seite":"S","betragCent":11900}, …] – Summe Soll = Summe Haben wird in der App geprüft und hier als Sicherung
  positionen jsonb NOT NULL CHECK (jsonb_typeof(positionen) = 'array' AND jsonb_array_length(positionen) >= 2)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_buchhaltung_storno_einmal ON public.buchhaltung_buchungen (storno_von) WHERE storno_von IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_buchhaltung_buchungen_datum ON public.buchhaltung_buchungen (belegdatum, created_at);

-- Sicherung: Soll = Haben auch auf Datenbankebene
CREATE OR REPLACE FUNCTION public.buchhaltung_pruefe_buchung() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s bigint; h bigint;
BEGIN
  SELECT COALESCE(SUM((p->>'betragCent')::bigint) FILTER (WHERE p->>'seite' = 'S'), 0),
         COALESCE(SUM((p->>'betragCent')::bigint) FILTER (WHERE p->>'seite' = 'H'), 0)
    INTO s, h FROM jsonb_array_elements(NEW.positionen) p;
  IF s <> h OR s = 0 THEN RAISE EXCEPTION 'Buchung nicht ausgeglichen (Soll %, Haben % Cent)', s, h; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_buchhaltung_pruefe ON public.buchhaltung_buchungen;
CREATE TRIGGER trg_buchhaltung_pruefe BEFORE INSERT ON public.buchhaltung_buchungen FOR EACH ROW EXECUTE FUNCTION public.buchhaltung_pruefe_buchung();

-- Unveränderlich: kein UPDATE, kein DELETE
CREATE OR REPLACE FUNCTION public.buchhaltung_unveraenderlich() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Gebuchte Buchungen sind unveränderlich – bitte stornieren und neu buchen.'; END $$;
DROP TRIGGER IF EXISTS trg_buchhaltung_unveraenderlich ON public.buchhaltung_buchungen;
CREATE TRIGGER trg_buchhaltung_unveraenderlich BEFORE UPDATE OR DELETE ON public.buchhaltung_buchungen FOR EACH ROW EXECUTE FUNCTION public.buchhaltung_unveraenderlich();

ALTER TABLE public.buchhaltung_konten ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buchhaltung_buchungen ENABLE ROW LEVEL SECURITY;

-- Prüfung: beide Tabellen müssen erscheinen
SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('buchhaltung_konten', 'buchhaltung_buchungen') ORDER BY 1;
