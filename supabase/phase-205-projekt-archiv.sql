-- Phase 205: Projekte archivieren (nach Schlussrechnung), jederzeit rückgängig machbar.
-- Nur eine Spalte; nichts wird gelöscht. NULL = nicht archiviert.
alter table public.projects add column if not exists archiviert_am timestamptz;
create index if not exists projects_archiviert_am_idx on public.projects (archiviert_am) where archiviert_am is not null;
