-- ============================================================
-- Phase 171: Ausschreibungsmanagement, Paket 1 (Import und Übersicht). Rein additiv.
-- Eine Ausschreibung mit ihren Dateien (Formblätter, GAEB, Pläne, Statik, Texte). Die Dateien liegen im privaten Bucket
-- „ausschreibungen“. Zugriff nur über die API (Admin + Disposition).
-- ============================================================
create table if not exists public.ausschreibungen (
  id uuid primary key default gen_random_uuid(),
  titel text not null,
  vergabenummer text,
  auftraggeber text,
  massnahme text,
  leistung text,
  angebotsfrist timestamp,
  bindefrist date,
  status text not null default 'in_bearbeitung' check (status in ('in_bearbeitung','abgegeben','beauftragt','nicht_erhalten','verworfen')),
  notiz text,
  paket_name text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.ausschreibungen enable row level security;

create table if not exists public.ausschreibung_dateien (
  id uuid primary key default gen_random_uuid(),
  ausschreibung_id uuid not null references public.ausschreibungen(id) on delete cascade,
  name text not null,
  ordner text not null default '',
  groesse bigint not null default 0,
  pfad text not null,
  hochgeladen boolean not null default false,
  kategorie text not null default 'sonstiges' check (kategorie in ('formular','gaeb','vergabe','plan','statik','foto','termine','sonstiges')),
  behandlung text not null default 'lesen' check (behandlung in ('ausfuellen','gaeb','lesen')),
  abgabe text not null default 'keine' check (abgabe in ('pflicht','bedarf','verlangen','keine')),
  separat boolean not null default false,
  formblatt text,
  felder integer not null default 0,
  hinweis text,
  status text not null default 'offen' check (status in ('offen','in_arbeit','fertig','nicht_noetig')),
  sortierung integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.ausschreibung_dateien enable row level security;
create index if not exists idx_ausschreibung_dateien_ausschreibung on public.ausschreibung_dateien(ausschreibung_id);
create index if not exists idx_ausschreibungen_frist on public.ausschreibungen(angebotsfrist);

insert into storage.buckets (id, name, public)
values ('ausschreibungen', 'ausschreibungen', false)
on conflict (id) do update set public = false;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-171-ausschreibungen', 'Ausschreibungsmanagement Paket 1: Ausschreibungen, Dateien, privater Bucket')
on conflict (name) do nothing;
