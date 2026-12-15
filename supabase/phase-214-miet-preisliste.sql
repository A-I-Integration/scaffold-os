-- ============================================================
-- SCAFFOLD OS – Phase 214: Mietpreisliste (Gerüste nach Standhöhe mit Staffelpreisen, Anlieferung nach Entfernung)
-- Rein additiv und wiederholbar. Je Mandant einmal im SQL-Editor ausführen. Zugriff nur über die API (Chef, Disposition).
-- ============================================================
create table if not exists public.miet_preisliste (
  id          uuid primary key default gen_random_uuid(),
  art         text not null check (art in ('geruest', 'anlieferung')),
  gruppe      text not null,
  bezeichnung text not null,
  staffel     jsonb not null default '[]'::jsonb,
  sortierung  integer not null default 0,
  created_by  uuid,
  created_at  timestamptz not null default now(),
  unique (art, gruppe, bezeichnung)
);
alter table public.miet_preisliste enable row level security;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-214-miet-preisliste', 'Mietpreisliste mit Staffelpreisen und Anlieferungszonen')
on conflict (name) do nothing;

notify pgrst, 'reload schema';
