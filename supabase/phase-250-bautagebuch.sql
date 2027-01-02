-- Phase 250: Bautagebuch (ein Eintrag je Baustelle und Tag: Wetter, Anwesende, Tätigkeiten, Besonderheiten, Behinderungen, Fotos). Rein additiv.
-- Zugriff nur über die App (Service-Rolle). Gefahrlos mehrfach ausführbar.
-- Auf BEIDEN Datenbanken ausführen (scaffold-os und spanier-bichler) und in jeder Kunden-Instanz.
create table if not exists public.bautagebuch (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  project_id uuid not null,
  datum date not null,
  wetter text,
  temperatur numeric(4,1),
  anwesende jsonb not null default '[]'::jsonb,   -- ["Name", …]
  taetigkeiten text,
  besonderheiten text,
  behinderungen text,
  fotos jsonb not null default '[]'::jsonb,       -- [Bild als data-URL]
  foto_anzahl integer not null default 0,         -- für die Liste, damit die Bilder nicht mitgeladen werden
  erstellt_von uuid,
  geaendert_von uuid
);
create unique index if not exists bautagebuch_projekt_datum_idx on public.bautagebuch (project_id, datum);
alter table public.bautagebuch enable row level security;
insert into public.schema_migrationen (name, bemerkung)
values ('phase-250-bautagebuch', 'Bautagebuch je Baustelle und Tag')
on conflict (name) do nothing;
notify pgrst, 'reload schema';
