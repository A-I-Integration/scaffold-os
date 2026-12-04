-- ============================================================
-- SCAFFOLD OS – Genehmigungen der Straßenbehörde je Baustelle (Gültigkeit von/bis, Erinnerung vor Ablauf)
-- Rein additiv, mehrfach ausführbar. Einmalig im Supabase SQL-Editor ausführen.
-- ============================================================

create table if not exists public.project_genehmigungen (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  art text not null default 'sondernutzung',
  behoerde text,
  aktenzeichen text,
  gueltig_von date,
  gueltig_bis date not null,
  notiz text,
  storage_path text,            -- Bescheid (PDF/Foto) im Bucket project-media
  file_name text,
  file_type text,
  erledigt boolean not null default false,   -- nicht mehr nötig (Gerüst abgebaut) oder durch eine Verlängerung ersetzt
  vorgaenger_id uuid,                        -- bei einer Verlängerung: die bisherige Genehmigung
  erinnerungen jsonb not null default '{}'::jsonb,   -- {"28":"2026-12-04","14":…} wann welche Stufe gemeldet wurde
  created_at timestamptz not null default now(),
  created_by uuid
);

create index if not exists idx_project_genehmigungen_projekt on public.project_genehmigungen (project_id);
create index if not exists idx_project_genehmigungen_bis on public.project_genehmigungen (gueltig_bis) where erledigt = false;

-- Zugriff nur über den Server (Service-Rolle)
alter table public.project_genehmigungen enable row level security;
