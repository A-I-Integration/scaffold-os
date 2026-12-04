-- ============================================================
-- SCAFFOLD OS – interne Aufgabenlisten (Zuweisung an Personen, Fälligkeit, Bezug, Abhaken)
-- Rein additiv, mehrfach ausführbar. Einmalig im Supabase SQL-Editor ausführen.
-- ============================================================

create table if not exists public.aufgaben (
  id uuid primary key default gen_random_uuid(),
  titel text not null,
  beschreibung text,
  zugewiesen_an uuid,                       -- profiles.id der verantwortlichen Person
  faellig date,
  bezug_art text not null default 'allgemein',   -- allgemein | projekt | auftrag | angebot | anfrage | kunde
  bezug_id uuid,
  bezug_label text,
  erledigt boolean not null default false,
  erledigt_am timestamptz,
  erledigt_von uuid,
  created_by uuid,
  created_at timestamptz not null default now()
);

create index if not exists idx_aufgaben_zugewiesen on public.aufgaben (zugewiesen_an) where erledigt = false;
create index if not exists idx_aufgaben_faellig on public.aufgaben (faellig) where erledigt = false;

-- Zugriff nur über den Server (Service-Rolle)
alter table public.aufgaben enable row level security;

-- Erinnerungen per E-Mail (heute fällig / überfällig, je einmal)
alter table public.aufgaben add column if not exists erinnerungen jsonb not null default '{}'::jsonb;
