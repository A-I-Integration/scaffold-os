-- Phase 211: Arbeitgeberdarlehen je Mitarbeiter (Bereich Personal, Reiter "Lohn & Konditionen")
-- Einmalig im Supabase Dashboard -> SQL Editor ausfuehren (idempotent, mehrfach ausfuehrbar). Je Mandant (Datenbank) einmal.
-- Zugriff nur ueber die API-Route /api/mitarbeiter-darlehen (nur Chef); RLS aktiv, bewusst ohne Policies.
--
-- employee_darlehen: das Darlehen mit Restbetrag zum Stichtag, Zinssatz (0 = zinslos), monatlicher Rate und erstem Raten-Monat.
-- employee_darlehen_ereignisse: Verlauf danach: Aufstockung, Sondertilgung, neue Rate, neuer Zinssatz (jeweils ab Datum).
-- Den aktuellen Restbetrag rechnet die App aus diesen Angaben, sie speichert ihn nicht.

create table if not exists public.employee_darlehen (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  bezeichnung text,
  start_datum date not null,
  start_betrag numeric(10,2) not null check (start_betrag > 0 and start_betrag <= 1000000),
  zinssatz numeric(5,2) not null default 0 check (zinssatz >= 0 and zinssatz <= 25),
  rate numeric(10,2) not null default 0 check (rate >= 0 and rate <= 1000000),
  rate_ab text not null check (rate_ab ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  notiz text,
  created_by uuid,
  created_at timestamptz not null default now()
);
alter table public.employee_darlehen enable row level security;
create index if not exists idx_employee_darlehen_employee on public.employee_darlehen(employee_id);

create table if not exists public.employee_darlehen_ereignisse (
  id uuid primary key default gen_random_uuid(),
  darlehen_id uuid not null references public.employee_darlehen(id) on delete cascade,
  art text not null check (art in ('aufstockung', 'sondertilgung', 'rate', 'zinssatz')),
  datum date not null,
  wert numeric(10,2) not null check (wert >= 0 and wert <= 1000000),
  notiz text,
  created_by uuid,
  created_at timestamptz not null default now()
);
alter table public.employee_darlehen_ereignisse enable row level security;
create index if not exists idx_employee_darlehen_ereignisse_darlehen on public.employee_darlehen_ereignisse(darlehen_id, datum);

insert into public.schema_migrationen (name, bemerkung)
values ('phase-211-arbeitgeberdarlehen', 'Arbeitgeberdarlehen je Mitarbeiter mit Verlauf')
on conflict (name) do nothing;

notify pgrst, 'reload schema';
