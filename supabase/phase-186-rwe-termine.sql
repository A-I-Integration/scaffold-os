-- Phase 186: RWE-Terminplan (Termine aus der Excel-Datei, Prüfliste für Änderungen). Rein additiv, mehrfaches Ausführen ist unschädlich.
-- Voraussetzung: Phase 184 (RWE-Modul). Betrifft nur Instanzen, in denen das RWE-Modul freigeschaltet ist.

create table if not exists public.rwe_termine (
  id uuid primary key default gen_random_uuid(),
  lfd_nr integer not null unique,
  aufbau_start date,
  aufbau_ende date,
  nutzerfreigabe date,
  tage numeric(6,2),
  kraftwerk text,
  massnahme text,
  leistungsnr text,
  bezeichnung text,
  geruest_id text,
  bemerkung text,
  status text check (status is null or status in ('puenktlich', 'von_rwe_verschoben', 'vom_geruestbauer_verschoben')),
  verspaetungsgrund text,
  ist_tage numeric(6,2),
  einsatz_id uuid references public.rwe_einsaetze(id) on delete set null,
  stand date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists rwe_termine_start_idx on public.rwe_termine (aufbau_start);

-- Änderungen aus einem neu eingespielten Terminplan, die erst nach Prüfung in den eigenen Kalender übernommen werden.
create table if not exists public.rwe_termin_pruefungen (
  id uuid primary key default gen_random_uuid(),
  lfd_nr integer not null,
  art text not null check (art in ('neu', 'geaendert', 'entfallen')),
  felder text[] not null default '{}',
  alt jsonb,
  neu jsonb,
  markiert boolean not null default false,
  fingerabdruck text not null,
  status text not null default 'offen' check (status in ('offen', 'uebernommen', 'abgelehnt')),
  stand date,
  created_at timestamptz not null default now(),
  entschieden_am timestamptz
);

create index if not exists rwe_termin_pruefungen_status_idx on public.rwe_termin_pruefungen (status, lfd_nr);

alter table public.rwe_termine enable row level security;
alter table public.rwe_termin_pruefungen enable row level security;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-186-rwe-termine', 'RWE-Modul: Terminplan, Kalender, Prüfliste für Änderungen')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: erwartet 0 Termine und 0 Prüfungen (vor dem ersten Einspielen)
select (select count(*) from public.rwe_termine) as termine, (select count(*) from public.rwe_termin_pruefungen) as pruefungen;
