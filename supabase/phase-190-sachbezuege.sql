-- Phase 190: Monatliche Sachbezüge (z. B. Tankgutschein)
--  1) Dauerhafter Eintrag je Mitarbeiter: Bezeichnung, Betrag je Monat, ab Monat, optional bis Monat.
--     Wird in Lohnübersicht, Steuerberater-Paket und Brutto-Vorschau jeden Monat automatisch mitgezählt.
--  2) Neue Dokument-Kategorie „sachbezug“: monatlicher Gutscheincode mit Gruß im Zugang des Mitarbeiters.
-- Mehrfach ausführbar. NUR im Supabase-Projekt scaffold-os-spanier-bichler ausführen.

create table if not exists public.employee_sachbezuege (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  bezeichnung text not null,
  betrag numeric(10,2) not null check (betrag > 0),
  ab_monat text not null check (ab_monat ~ '^\d{4}-\d{2}$'),
  bis_monat text check (bis_monat is null or bis_monat ~ '^\d{4}-\d{2}$'),
  notiz text,
  created_by uuid,
  created_at timestamptz not null default now()
);
alter table public.employee_sachbezuege enable row level security;
create index if not exists idx_employee_sachbezuege_employee on public.employee_sachbezuege (employee_id, ab_monat);

-- Felder für Gutscheincode, Gruß und „sichtbar ab“ (kommen sonst aus phase-179)
alter table public.employee_documents add column if not exists gutschein_code text;
alter table public.employee_documents add column if not exists gruss text;
alter table public.employee_documents add column if not exists sichtbar_ab date;

alter table public.employee_documents drop constraint if exists employee_documents_kategorie_check;
alter table public.employee_documents add constraint employee_documents_kategorie_check
  check (kategorie in ('personalien','lehrgang','g_untersuchung','fuehrerschein','sonstiges','vertrag','unterweisung','geschenk','a1','sachbezug'));

insert into public.schema_migrationen (name, bemerkung)
values ('phase-190-sachbezuege', 'Monatliche Sachbezüge: Tabelle employee_sachbezuege, Dokument-Kategorie sachbezug')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: erwartet 1 Zeile (employee_sachbezuege) und die drei Spalten
select
  (select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'employee_sachbezuege') as tabelle,
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'employee_documents' and column_name in ('gutschein_code','gruss','sichtbar_ab')) as spalten;
