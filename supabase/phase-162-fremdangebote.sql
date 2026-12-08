-- ============================================================
-- Phase 162: Angebote von Nachunternehmern (Fremdangebote) je Baustelle
-- Rein additiv. In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausfuehren.
-- Zugriff nur ueber die API (Admin + Disposition); das Original-PDF liegt im privaten Bucket fremdangebote.
-- ============================================================
create table if not exists fremd_angebote (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  bezeichnung text not null,
  positionen jsonb not null default '[]'::jsonb,
  hinweise jsonb not null default '[]'::jsonb,
  aufschlag_prozent numeric(6,2) not null default 0 check (aufschlag_prozent >= 0 and aufschlag_prozent <= 500),
  angebotsnummer text,
  zahlungsbedingung text,
  gueltig_bis date,
  file_path text,
  file_name text,
  status text not null default 'entwurf' check (status in ('entwurf','beauftragt','freigemeldet')),
  beauftragt_am timestamptz,
  freigemeldet_am timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table fremd_angebote enable row level security;
create index if not exists idx_fremd_angebote_project on fremd_angebote(project_id);

insert into storage.buckets (id, name, public)
values ('fremdangebote', 'fremdangebote', false)
on conflict (id) do update set public = false;
