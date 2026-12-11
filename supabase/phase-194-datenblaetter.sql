-- ============================================================
-- Phase 194: Datenblaetter / Aufbauanleitungen der Hersteller (z. B. Layher) einmal ablegen und im Angebot als Download-Link mitschicken
-- Rein additiv und wiederholbar. In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausfuehren.
-- Zugriff nur ueber die API (Admin + Disposition). Die Dateien liegen im Bucket datenblaetter (Herstellerunterlagen, oeffentlicher Link mit nicht erratbarem Namen).
-- ============================================================
create table if not exists public.datenblaetter (
  id uuid primary key default gen_random_uuid(),
  bezeichnung text not null,
  file_name text not null,
  storage_path text not null unique,
  groesse_bytes bigint,
  created_by uuid,
  created_at timestamptz not null default now()
);
alter table public.datenblaetter enable row level security;

insert into storage.buckets (id, name, public, file_size_limit)
values ('datenblaetter', 'datenblaetter', true, 52428800)
on conflict (id) do update set public = true, file_size_limit = 52428800;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-194-datenblaetter', 'Datenblaetter-Ablage fuer Herstellerverkauf')
on conflict (name) do nothing;

select 'tabelle datenblaetter' as eintrag where to_regclass('public.datenblaetter') is not null
union all
select 'bucket datenblaetter' where exists (select 1 from storage.buckets where id = 'datenblaetter');
