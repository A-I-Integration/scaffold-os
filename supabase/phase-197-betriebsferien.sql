-- Phase 197: Betriebsferien (Rundmail an Kunden mit laufenden Auftraegen, Text fuer die Outlook-Abwesenheitsnotiz)
-- Eine Zeile je Instanz. Mehrfach ausfuehrbar. In beiden Supabase-Projekten ausfuehren.

create table if not exists public.betriebsferien (
  id uuid primary key default gen_random_uuid(),
  von date not null,
  bis date not null,
  wieder_ab date not null,
  rundmail_betreff text not null,
  rundmail_text text not null,
  abwesenheit_text text not null default '',
  versendet_am timestamptz,
  versendet_anzahl integer,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  check (bis >= von and wieder_ab > bis)
);
alter table public.betriebsferien enable row level security;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-197-betriebsferien', 'Betriebsferien: Tabelle betriebsferien')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: erwartet 1
select count(*) as tabelle from information_schema.tables where table_schema = 'public' and table_name = 'betriebsferien';
