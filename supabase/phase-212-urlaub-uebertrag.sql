-- ============================================================
-- SCAFFOLD OS – Phase 212: Resturlaub (Übertrag aus dem Vorjahr) je Mitarbeiter
-- Pro Mitarbeiter und Jahr ein Wert: die Resttage, die am 1. Januar des Jahres zusätzlich zur Verfügung stehen.
-- Die Rundung des anteiligen Anspruchs (halbe oder ganze Tage) liegt in lohn_saetze (Schlüssel urlaub_rundung_ganz, 1 = ganze Tage).
-- Idempotent. Je Mandant einmal im SQL-Editor ausführen.
-- ============================================================
CREATE TABLE IF NOT EXISTS public.employee_urlaubsuebertrag (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  jahr        integer NOT NULL CHECK (jahr BETWEEN 2000 AND 2100),
  tage        numeric(5,1) NOT NULL CHECK (tage >= 0 AND tage <= 90),
  notiz       text,
  created_by  uuid,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (employee_id, jahr)
);
ALTER TABLE public.employee_urlaubsuebertrag ENABLE ROW LEVEL SECURITY; -- ohne Policy: nur über die API (Service Role)

insert into public.schema_migrationen (name, bemerkung)
values ('phase-212-urlaub-uebertrag', 'Resturlaub (Uebertrag) je Mitarbeiter und Jahr')
on conflict (name) do nothing;

notify pgrst, 'reload schema';
