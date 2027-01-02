-- ============================================================
-- SCAFFOLD OS – Newsletter (Phase 248)
-- Einwilligung und Abmeldung je Kunde, Kampagnen, Versandprotokoll.
-- Rein additiv, mehrfach ausführbar. Einmalig im Supabase SQL-Editor ausführen (je Instanz).
-- Versand nur an Kunden mit vermerkter Einwilligung und ohne Abmeldung.
-- ============================================================

alter table public.customers add column if not exists newsletter_einwilligung_am date;
alter table public.customers add column if not exists newsletter_abgemeldet_am timestamptz;
-- zufälliger, nicht erratbarer Schlüssel für den Abmeldelink (je Kunde ein eigener Wert)
alter table public.customers add column if not exists newsletter_token uuid default gen_random_uuid();
update public.customers set newsletter_token = gen_random_uuid() where newsletter_token is null;
create unique index if not exists idx_customers_newsletter_token on public.customers (newsletter_token);

create table if not exists public.newsletter_kampagnen (
  id uuid primary key default gen_random_uuid(),
  betreff text not null,
  text text not null,
  geplant_an integer not null default 0,     -- Zahl der ausgewählten Empfänger beim Anlegen
  created_by uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.newsletter_versand (
  id uuid primary key default gen_random_uuid(),
  kampagne_id uuid not null references public.newsletter_kampagnen(id) on delete cascade,
  customer_id uuid,
  email text not null,
  status text not null check (status in ('gesendet','fehler','uebersprungen')),
  fehler text,
  created_at timestamptz not null default now(),
  unique (kampagne_id, customer_id)
);

create index if not exists idx_newsletter_versand_kampagne on public.newsletter_versand (kampagne_id);

alter table public.newsletter_kampagnen enable row level security;
alter table public.newsletter_versand enable row level security;
