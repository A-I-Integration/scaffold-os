-- Phase 178: Ausschreibungsmanagement – ausgefüllte Fassung einer Unterlage hochladen (z. B. ein außerhalb ausgefülltes PDF-Formblatt).
-- Rein additiv. Das Original bleibt erhalten; im Abgabepaket wird die ausgefüllte Fassung verwendet.
-- ausschreibung_dateien.ausgefuellt_pfad/_name/_groesse/_am  die hochgeladene Fassung im privaten Speicher „ausschreibungen“

alter table public.ausschreibung_dateien add column if not exists ausgefuellt_pfad text;
alter table public.ausschreibung_dateien add column if not exists ausgefuellt_name text;
alter table public.ausschreibung_dateien add column if not exists ausgefuellt_groesse bigint;
alter table public.ausschreibung_dateien add column if not exists ausgefuellt_am timestamptz;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-178-ausschreibung-ausgefuellte-datei', 'Ausschreibungsmanagement: ausgefüllte Fassung einer Unterlage hochladen')
on conflict (name) do nothing;
