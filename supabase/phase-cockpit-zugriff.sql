-- ============================================================
-- SCAFFOLD OS – Zugriff auf das Umsatz-Cockpit (Monatsabrechnung) je Benutzer
-- Eigene Tabelle statt Spalte an profiles: profiles darf jeder Benutzer für sich selbst ändern, diese Tabelle nur der Server.
-- Rein additiv, mehrfach ausführbar. Einmalig im Supabase SQL-Editor ausführen.
-- ============================================================

create table if not exists public.cockpit_zugriff (
  user_id uuid primary key,
  freigegeben_von uuid,
  created_at timestamptz not null default now()
);

-- Zugriff nur über den Server (Service-Rolle), keine Policy
alter table public.cockpit_zugriff enable row level security;
