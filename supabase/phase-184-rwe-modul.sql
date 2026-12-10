-- Phase 184: RWE-Modul (Rahmenpreisliste, Einsätze mit SES-Daten, Regiezettel). Rein additiv, mehrfaches Ausführen ist unschädlich.
-- Das Modul bleibt unsichtbar, bis es mit dem Freischalt-Befehl am Ende aktiviert wird (nur in der Datenbank des jeweiligen Kunden).

create table if not exists public.rwe_modul (
  id boolean primary key default true check (id),
  aktiv boolean not null default false
);

create table if not exists public.rwe_leistungen (
  id uuid primary key default gen_random_uuid(),
  leistungsnr text not null unique,
  leistungstext text not null,
  einheit text not null default 'STD',
  einzelpreis numeric(12,2) not null default 0 check (einzelpreis >= 0),
  art text not null default 'sonstige' check (art in ('stunden', 'anfahrt', 'sonstige')),
  aktiv boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.rwe_einsaetze (
  id uuid primary key default gen_random_uuid(),
  projekt_id uuid references public.projects(id) on delete set null,
  ses_nr text,
  bestellposition text,
  werk text,
  zeitraum_von date,
  zeitraum_bis date,
  kontierung text,
  bemerkung text,
  status text not null default 'offen' check (status in ('offen', 'erfasst', 'abgerechnet')),
  created_at timestamptz not null default now()
);

create table if not exists public.rwe_einsatz_positionen (
  id uuid primary key default gen_random_uuid(),
  einsatz_id uuid not null references public.rwe_einsaetze(id) on delete cascade,
  sort integer not null default 0,
  leistungsnr text not null,
  leistungstext text not null,
  einheit text not null default 'STD',
  einzelpreis numeric(12,2) not null default 0,
  art text not null default 'sonstige' check (art in ('stunden', 'anfahrt', 'sonstige')),
  menge_manuell numeric(12,2) check (menge_manuell is null or menge_manuell >= 0)
);

create table if not exists public.rwe_regiezettel (
  id uuid primary key default gen_random_uuid(),
  einsatz_id uuid not null references public.rwe_einsaetze(id) on delete cascade,
  datum date not null default current_date,
  mitarbeiter text,
  stunden numeric(8,2) not null default 0 check (stunden >= 0),
  anfahrten numeric(6,2) not null default 0 check (anfahrten >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_rwe_positionen_einsatz on public.rwe_einsatz_positionen (einsatz_id, sort);
create index if not exists idx_rwe_regiezettel_einsatz on public.rwe_regiezettel (einsatz_id, datum);

alter table public.rwe_modul enable row level security;
alter table public.rwe_leistungen enable row level security;
alter table public.rwe_einsaetze enable row level security;
alter table public.rwe_einsatz_positionen enable row level security;
alter table public.rwe_regiezettel enable row level security;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-184-rwe-modul', 'RWE-Modul: Rahmenpreisliste, Einsätze, Regiezettel')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Startwerte aus dem ersten LAB (nur falls noch nicht vorhanden):
insert into public.rwe_leistungen (leistungsnr, leistungstext, einheit, einzelpreis, art) values
  ('3108451000', 'LV-Mischstundensatz -BW', 'STD', 48.00, 'stunden'),
  ('3108451058', 'LV-Mischstds.-An/Abreis-P VI -BW', 'ST', 99.00, 'anfahrt')
on conflict (leistungsnr) do nothing;

-- Freischalten (nur dort ausführen, wo das Modul sichtbar sein soll):
-- insert into public.rwe_modul (id, aktiv) values (true, true) on conflict (id) do update set aktiv = true;
