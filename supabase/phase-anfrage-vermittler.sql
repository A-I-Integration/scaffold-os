-- ============================================================
-- SCAFFOLD OS – Anfrage über Architekt / Behörde / Planer
--
-- Häufiger Fall: Ein Architekt fragt an, Angebotsempfänger ist aber der Bauherr (der Kunde).
-- Kommunikation, Angebotsprüfung und Rechnungsprüfung laufen über den Architekten.
--
-- vermittler          = Stamm der Architekten, Behörden, Planer, Generalunternehmer (einmal anlegen, überall wählbar)
-- projekt_vermittler  = welcher Vermittler zu welcher Anfrage / Baustelle gehört (höchstens einer je Projekt)
--
-- ADDITIV: zwei neue Tabellen, nichts Bestehendes wird verändert. Je Mandant im Supabase SQL Editor ausführen.
-- Mehrfaches Ausführen ist unschädlich. Zugriff nur über den Server (Service-Rolle), keine Policy.
-- ============================================================

create table if not exists public.vermittler (
  id uuid primary key default gen_random_uuid(),
  art text not null default 'architekt',
  name text not null,
  ansprechpartner text,
  email text,
  phone text,
  street text,
  zip text,
  city text,
  notiz text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint vermittler_art_check check (art = any (array['architekt'::text, 'behoerde'::text, 'planer'::text, 'generalunternehmer'::text, 'sonstige'::text]))
);

create table if not exists public.projekt_vermittler (
  project_id uuid primary key references public.projects(id) on delete cascade,
  vermittler_id uuid not null references public.vermittler(id) on delete restrict,
  kommunikation_ueber boolean not null default true,   -- true = Mails, Angebotsprüfung und Rechnungsprüfung gehen an den Vermittler
  created_at timestamptz not null default now()
);

create index if not exists idx_projekt_vermittler_vermittler on public.projekt_vermittler (vermittler_id);

alter table public.vermittler enable row level security;
alter table public.projekt_vermittler enable row level security;
