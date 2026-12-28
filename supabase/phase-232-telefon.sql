-- ============================================================
-- Phase 232: Telefon (AI PHONE) – Anrufe und Telefon-Einstellungen.
-- Rein additiv, mehrfach ausführbar. Zugriff nur über die API (Service-Rolle); RLS an, keine Richtlinien.
-- In Master UND jeder Kunden-Instanz einmal im Supabase SQL-Editor ausführen.
-- ============================================================
create table if not exists public.telefon_anrufe (
  id uuid primary key default gen_random_uuid(),
  extern_id text not null unique,
  begonnen_am timestamptz not null default now(),
  dauer_sek integer,
  nummer text,
  anrufer_name text,
  firma text,
  anliegen text not null default 'sonstiges' check (anliegen in ('anfrage','rueckruf','baustelle','lieferant','mitarbeiter','sonstiges')),
  dringlichkeit text not null default 'normal' check (dringlichkeit in ('normal','dringend','notfall')),
  zusammenfassung text,
  baustelle_adresse text,
  wunschtermin text,
  status text not null default 'zu_pruefen' check (status in ('offen','zu_pruefen','erledigt')),
  zuordnung text not null default 'unbekannt' check (zuordnung in ('kunde','neu','mehrere','aehnlich','unbekannt','ohne_nummer')),
  customer_id uuid references public.customers(id) on delete set null,
  kontakt_id uuid,
  project_id uuid references public.projects(id) on delete set null,
  anfrage_id uuid,
  aufgabe_id uuid,
  notiz_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists telefon_anrufe_zeit_idx on public.telefon_anrufe (begonnen_am desc);
create index if not exists telefon_anrufe_customer_idx on public.telefon_anrufe (customer_id);
alter table public.telefon_anrufe enable row level security;

create table if not exists public.telefon_einstellungen (
  id boolean primary key default true check (id),
  rueckruf_an uuid,
  updated_at timestamptz not null default now()
);
alter table public.telefon_einstellungen enable row level security;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-232-telefon', 'Telefon: Anrufe und Einstellungen')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: muss 2 Zeilen liefern
select t as tabelle from (values ('telefon_anrufe'), ('telefon_einstellungen')) v(t) where to_regclass('public.' || t) is not null;
