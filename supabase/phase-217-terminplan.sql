-- Phase 217: Terminplan (Kalender) – eigene und betriebliche Termine mit Teilnehmern.
-- Je Mandant im Supabase SQL-Editor ausführen. Baustellen und Einsätze werden aus vorhandenen Tabellen gelesen, nichts davon wird geändert.

create table if not exists public.kalender_termine (
  id uuid primary key default gen_random_uuid(),
  titel text not null check (char_length(titel) between 1 and 200),
  beschreibung text check (beschreibung is null or char_length(beschreibung) <= 4000),
  ort text check (ort is null or char_length(ort) <= 200),
  von date not null,
  bis date not null,
  ganztaegig boolean not null default true,
  von_zeit time,
  bis_zeit time,
  art text not null default 'persoenlich' check (art in ('persoenlich', 'betrieblich')),
  project_id uuid references public.projects(id) on delete set null,
  erstellt_von uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint kalender_termine_zeitraum check (bis >= von)
);
create index if not exists kalender_termine_zeitraum_idx on public.kalender_termine (von, bis);
create index if not exists kalender_termine_ersteller_idx on public.kalender_termine (erstellt_von);

create table if not exists public.kalender_teilnehmer (
  termin_id uuid not null references public.kalender_termine(id) on delete cascade,
  user_id uuid not null,
  primary key (termin_id, user_id)
);
create index if not exists kalender_teilnehmer_user_idx on public.kalender_teilnehmer (user_id);

-- Zugriff nur über die API (Dienstschlüssel), nicht direkt aus dem Browser
alter table public.kalender_termine enable row level security;
alter table public.kalender_teilnehmer enable row level security;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-217-terminplan', 'Terminplan: eigene und betriebliche Termine mit Teilnehmern')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: erwartet 2 Zeilen
select table_name from information_schema.tables where table_schema = 'public' and table_name in ('kalender_termine', 'kalender_teilnehmer') order by 1;
