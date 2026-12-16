-- ============================================================
-- Phase 215: Unterlagen je Kunde (z. B. Arbeitssicherheits-Vorgaben des Auftraggebers) mit Auswahl,
-- ob Mitarbeiter sie in der Baustellenmappe sehen. Rein additiv und wiederholbar.
-- In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausfuehren.
-- Zugriff nur ueber die API. Die Dateien liegen im PRIVATEN Bucket kunden-unterlagen (Abruf ueber kurzlebige Links).
-- ============================================================
create table if not exists public.kunden_unterlagen (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  bezeichnung text not null,
  file_name text not null,
  storage_path text not null unique,
  groesse_bytes bigint,
  fuer_mitarbeiter boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists kunden_unterlagen_customer_idx on public.kunden_unterlagen (customer_id);
alter table public.kunden_unterlagen enable row level security;

insert into storage.buckets (id, name, public, file_size_limit)
values ('kunden-unterlagen', 'kunden-unterlagen', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-215-kunden-unterlagen', 'Unterlagen je Kunde mit Freigabe fuer Mitarbeiter')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

select 'tabelle kunden_unterlagen' as eintrag where to_regclass('public.kunden_unterlagen') is not null
union all
select 'bucket kunden-unterlagen' where exists (select 1 from storage.buckets where id = 'kunden-unterlagen' and public = false);
