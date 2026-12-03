-- Phase 150: Disposition – Datenmodell (Baustein 1). Rein additiv, mehrfach ausführbar.
-- Vor dem Deploy der App im Supabase SQL-Editor ausführen.
-- Baut auf vorhandenen Tabellen auf (projects, employees, vehicles, kolonnen, tours, inventory, absences).
-- Keine bestehenden Daten werden verändert oder gelöscht.

-- 1) Baustellen-Lebenszyklus + Zufahrtsgrenzen (an projects)
alter table public.projects add column if not exists dispo_phase text not null default 'anfrage';
alter table public.projects add column if not exists dispo_sonderzustand text;       -- z. B. 'pausiert', 'behindert', 'gesperrt'
alter table public.projects add column if not exists bauleiter_id uuid;
alter table public.projects add column if not exists lat double precision;
alter table public.projects add column if not exists lng double precision;
alter table public.projects add column if not exists zufahrt_max_hoehe_m numeric(4,2);
alter table public.projects add column if not exists zufahrt_max_breite_m numeric(4,2);
alter table public.projects add column if not exists zufahrt_max_laenge_m numeric(5,2);
alter table public.projects add column if not exists zufahrt_max_gewicht_t numeric(5,2);
alter table public.projects add column if not exists zufahrt_notiz text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'projects_dispo_phase_check') then
    alter table public.projects add constraint projects_dispo_phase_check
      check (dispo_phase in ('anfrage','angebot','beauftragt','aufmass','planung','aufbau','standzeit','umbau','abbau','abgeschlossen','abgerechnet'));
  end if;
end $$;

-- 2) Fahrzeugmaße für Routen-/Zufahrtsprüfung und Maut-Schätzung (an vehicles)
alter table public.vehicles add column if not exists hoehe_m numeric(4,2);
alter table public.vehicles add column if not exists breite_m numeric(4,2);
alter table public.vehicles add column if not exists laenge_m numeric(5,2);
alter table public.vehicles add column if not exists achslast_kg integer;
alter table public.vehicles add column if not exists achsen integer;
alter table public.vehicles add column if not exists schadstoffklasse text;           -- für Maut (z. B. 'EURO 6')
alter table public.vehicles add column if not exists maut_pro_km_cent numeric(6,2);   -- eigener Schätzwert, keine amtliche Mautberechnung
alter table public.vehicles add column if not exists hat_kran boolean not null default false;
alter table public.vehicles add column if not exists anhaenger_kupplung boolean not null default false;

-- 3) Einsätze (ein Einsatz = ein Auftrag an einem Tag auf einer Baustelle)
create table if not exists public.dispo_einsaetze (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  art text not null default 'aufbau'
    check (art in ('aufbau','abbau','umbau','lieferung','abholung','service','aufmass','sonstiges')),
  datum date not null,
  start_zeit time,
  ende_zeit time,
  status text not null default 'geplant'
    check (status in ('geplant','bestaetigt','unterwegs','vor_ort','erledigt','verschoben','abgesagt')),
  tour_id uuid references public.tours(id) on delete set null,
  kolonne_id uuid references public.kolonnen(id) on delete set null,
  hindernis text,            -- Freitext, z. B. "Abbau heute nicht möglich"
  notiz text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists dispo_einsaetze_datum_idx on public.dispo_einsaetze (datum);
create index if not exists dispo_einsaetze_project_idx on public.dispo_einsaetze (project_id);
create index if not exists dispo_einsaetze_tour_idx on public.dispo_einsaetze (tour_id) where tour_id is not null;

-- 4) Ressourcen je Einsatz (Mitarbeiter, Fahrzeug, Gerät; ein Mitarbeiter darf mehrere Einsätze am Tag haben)
create table if not exists public.dispo_einsatz_ressourcen (
  id uuid primary key default gen_random_uuid(),
  einsatz_id uuid not null references public.dispo_einsaetze(id) on delete cascade,
  typ text not null check (typ in ('mitarbeiter','fahrzeug','geraet')),
  employee_id uuid references public.employees(id) on delete cascade,
  vehicle_id uuid references public.vehicles(id) on delete cascade,
  geraet text,
  rolle text,                 -- z. B. 'fahrer', 'beifahrer', 'monteur', 'vorarbeiter'
  created_at timestamptz not null default now(),
  constraint dispo_ressource_passt check (
    (typ = 'mitarbeiter' and employee_id is not null) or
    (typ = 'fahrzeug' and vehicle_id is not null) or
    (typ = 'geraet' and geraet is not null)
  )
);
create index if not exists dispo_res_einsatz_idx on public.dispo_einsatz_ressourcen (einsatz_id);
create index if not exists dispo_res_employee_idx on public.dispo_einsatz_ressourcen (employee_id) where employee_id is not null;
create index if not exists dispo_res_vehicle_idx on public.dispo_einsatz_ressourcen (vehicle_id) where vehicle_id is not null;

-- 5) Materialbewegungen je Einsatz (Baustellenbestand vs. Transport; Rückbuchung erst nach bestätigtem Rücklauf)
create table if not exists public.dispo_materialbewegungen (
  id uuid primary key default gen_random_uuid(),
  einsatz_id uuid not null references public.dispo_einsaetze(id) on delete cascade,
  inventory_id uuid not null references public.inventory(id) on delete restrict,
  menge integer not null check (menge > 0),
  richtung text not null check (richtung in ('zur_baustelle','von_baustelle','umlagerung')),
  status text not null default 'geplant'
    check (status in ('geplant','verladen','unterwegs','geliefert','zurueck_bestaetigt','storniert')),
  bestaetigt_am timestamptz,
  bestaetigt_von uuid,
  created_at timestamptz not null default now()
);
create index if not exists dispo_mat_einsatz_idx on public.dispo_materialbewegungen (einsatz_id);
create index if not exists dispo_mat_inventory_idx on public.dispo_materialbewegungen (inventory_id);

-- 6) Verfügbarkeitssperren für Fahrzeuge/Geräte (Werkstatt, TÜV). Mitarbeiter-Abwesenheit bleibt in public.absences.
create table if not exists public.dispo_sperren (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid references public.vehicles(id) on delete cascade,
  geraet text,
  von date not null,
  bis date not null,
  grund text,
  created_at timestamptz not null default now(),
  constraint dispo_sperre_ziel check (vehicle_id is not null or geraet is not null),
  constraint dispo_sperre_zeitraum check (bis >= von)
);

-- 7) Änderungsverlauf (Wer hat wann was an der Disposition verändert)
create table if not exists public.dispo_aenderungen (
  id uuid primary key default gen_random_uuid(),
  einsatz_id uuid references public.dispo_einsaetze(id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  aktion text not null,
  alt jsonb,
  neu jsonb,
  grund text,
  user_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists dispo_aend_einsatz_idx on public.dispo_aenderungen (einsatz_id);

-- 8) Protokollierte Ausnahmen (Warnung bewusst übergangen, z. B. Führerschein-Hinweis)
create table if not exists public.dispo_ausnahmen (
  id uuid primary key default gen_random_uuid(),
  einsatz_id uuid references public.dispo_einsaetze(id) on delete cascade,
  regel text not null,        -- z. B. 'fuehrerschein', 'fahrzeug_zu_hoch', 'doppelbelegung'
  begruendung text not null,
  user_id uuid,
  created_at timestamptz not null default now()
);

-- 9) Dispositionsaufgaben (Meldung vom Bauleiter vor Ort -> offene Aufgabe im Büro)
create table if not exists public.dispo_aufgaben (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete cascade,
  einsatz_id uuid references public.dispo_einsaetze(id) on delete set null,
  art text not null default 'meldung'
    check (art in ('meldung','hindernis','nachbestellung','umplanung','sonstiges')),
  text text not null,
  status text not null default 'offen' check (status in ('offen','in_arbeit','erledigt')),
  gemeldet_von uuid,
  erledigt_von uuid,
  erledigt_am timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists dispo_aufg_status_idx on public.dispo_aufgaben (status);

-- RLS: aktiviert, bewusst ohne Policy (Zugriff nur serverseitig über die API mit Service-Key)
alter table public.dispo_einsaetze enable row level security;
alter table public.dispo_einsatz_ressourcen enable row level security;
alter table public.dispo_materialbewegungen enable row level security;
alter table public.dispo_sperren enable row level security;
alter table public.dispo_aenderungen enable row level security;
alter table public.dispo_ausnahmen enable row level security;
alter table public.dispo_aufgaben enable row level security;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-150-disposition-datenmodell', 'Disposition: Baustellen-Lebenszyklus, Einsätze, Ressourcen, Materialbewegungen, Sperren, Verlauf, Ausnahmen, Aufgaben')
on conflict (name) do nothing;

-- Prüfung: alle neuen Tabellen vorhanden?
select t as eintrag, (to_regclass('public.' || t) is not null)::text as anzahl
from unnest(array['dispo_einsaetze','dispo_einsatz_ressourcen','dispo_materialbewegungen','dispo_sperren','dispo_aenderungen','dispo_ausnahmen','dispo_aufgaben']) as t;
