-- Phase 195: Fahrtgeld Wohnung - Betrieb je Mitarbeiter
--  Je Mitarbeiter: Fahrtgeld an/aus, Entfernung (einfache Strecke in km), Hin- und Rueckweg ja/nein.
--  Der Kilometersatz kommt aus den bestehenden Lohn-Einstellungen (lohn_saetze, Schluessel kilometergeld).
--  Gezaehlt werden nur Tage mit gebuchter Arbeitszeit (time_entries).
-- Mehrfach ausfuehrbar. In beiden Supabase-Projekten ausfuehren (Master und scaffold-os-spanier-bichler).

create table if not exists public.employee_fahrtgeld (
  employee_id uuid primary key references public.employees(id) on delete cascade,
  aktiv boolean not null default false,
  hin_rueck boolean not null default true,
  entfernung_km numeric(7,1) check (entfernung_km is null or (entfernung_km >= 0 and entfernung_km <= 1000)),
  entfernung_manuell boolean not null default false,
  berechnet_aus text,
  berechnet_am timestamptz,
  updated_by uuid,
  updated_at timestamptz not null default now()
);
alter table public.employee_fahrtgeld enable row level security;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-195-fahrtgeld', 'Fahrtgeld je Mitarbeiter: Tabelle employee_fahrtgeld')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: erwartet 1
select count(*) as tabelle from information_schema.tables where table_schema = 'public' and table_name = 'employee_fahrtgeld';
