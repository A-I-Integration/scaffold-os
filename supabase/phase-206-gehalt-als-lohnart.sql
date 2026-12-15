-- Phase 206: Monatsgehalt als zweite Lohnart neben dem Stundenlohn (Bereich Personal, Reiter "Lohn & Konditionen")
-- Einmalig im Supabase Dashboard -> SQL Editor ausfuehren (idempotent, mehrfach ausfuehrbar). Je Mandant (Datenbank) einmal.
--
-- Bestehende Eintraege bleiben unveraendert Stundenlohn. Ein Gehalts-Eintrag speichert das Monatsgehalt und keinen Stundenlohn.
-- Fuer die Lohnkosten je Baustelle rechnet die App das Gehalt ueber die Wochenstunden des Mitarbeiters in einen Stundenwert um.
alter table public.employee_wages add column if not exists lohnart text not null default 'stunde';
alter table public.employee_wages add column if not exists monatsgehalt numeric(10,2);
alter table public.employee_wages alter column stundenlohn drop not null;
alter table public.employee_wages drop constraint if exists employee_wages_lohnart_check;
alter table public.employee_wages add constraint employee_wages_lohnart_check check (
  (lohnart = 'stunde' and stundenlohn is not null and monatsgehalt is null)
  or (lohnart = 'gehalt' and monatsgehalt is not null and monatsgehalt > 0 and monatsgehalt <= 100000 and stundenlohn is null)
);
