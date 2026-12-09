-- Phase 172: Ausschreibungsmanagement, Paket 2 (Formulare ausfüllen). Rein additiv.
-- ausschreibung_dateien.werte:     eingetragene Werte eines Word-Formulars (Feldnummer → Text bzw. angekreuzt)
-- company_settings.bieterprofil:   Angaben des Betriebs, die nur Ausschreibungen brauchen (Handelsregister, Registergericht, Fax, …)

alter table public.ausschreibung_dateien add column if not exists werte jsonb;
alter table public.company_settings add column if not exists bieterprofil jsonb;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-172-ausschreibung-formulare', 'Ausschreibungsmanagement Paket 2: Formularwerte je Datei, Bieterprofil')
on conflict (name) do nothing;
