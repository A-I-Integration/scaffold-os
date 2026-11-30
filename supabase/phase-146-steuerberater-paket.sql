-- Phase 146: Monatspaket für den externen Steuerberater (Link, 7 Tage gültig, widerrufbar, mit Abruf-Protokoll)
-- Einmalig im Supabase Dashboard -> SQL Editor ausführen (idempotent). Zugriff nur über die API-Routen (Service Role Key).
-- Im Link steht das Token; gespeichert wird nur sein Hash. RLS aktiv, bewusst OHNE Policy.

create table if not exists steuerberater_pakete (
  id uuid primary key default gen_random_uuid(),
  monat text not null check (monat ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  empfaenger text not null,
  token_hash text not null unique,
  gueltig_bis timestamptz not null,
  widerrufen_am timestamptz,
  dateien jsonb not null default '[]'::jsonb,   -- [{name, inhalt, zeilen}]
  leer jsonb not null default '[]'::jsonb,      -- Dateien ohne Daten (nur Hinweis)
  mail_gesendet_am timestamptz,
  erstellt_von uuid,
  erstellt_am timestamptz not null default now(),
  abgerufen_am timestamptz,
  abrufe integer not null default 0
);
create index if not exists steuerberater_pakete_erstellt_idx on steuerberater_pakete (erstellt_am desc);
alter table steuerberater_pakete enable row level security;
