-- ============================================================
-- Phase 225: Gesprächs- und Telefonnotizen je Kunde als eigene Einträge
-- (Datum, Art, Verfasser, optional Baustelle und Ansprechpartner). Das Notizfeld am Kunden bleibt unverändert.
-- Rein additiv, mehrfach ausführbar. Zugriff nur über die API (Service-Rolle); RLS an, keine Richtlinien für Anon/Auth.
-- In Master UND jeder Kunden-Instanz einmal im Supabase SQL-Editor ausführen.
-- ============================================================
create table if not exists public.kunden_notizen (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  kontakt_id uuid,
  art text not null default 'gespraech' check (art in ('telefon', 'gespraech', 'termin', 'sonstiges')),
  datum timestamptz not null default now(),
  text text not null,
  verfasser_id uuid,
  verfasser_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists kunden_notizen_customer_idx on public.kunden_notizen (customer_id, datum desc);
create index if not exists kunden_notizen_project_idx on public.kunden_notizen (project_id);
alter table public.kunden_notizen enable row level security;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-225-kunden-notizen', 'Gespraechs- und Telefonnotizen je Kunde')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: muss 1 Zeile liefern
select 'tabelle kunden_notizen' as eintrag where to_regclass('public.kunden_notizen') is not null;
