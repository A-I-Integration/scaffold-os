-- Phase 174: Ausschreibungsmanagement, Paket 5 (strenge Abgabe, Freigabe, Vergabeplattform, Abgabebeleg). Rein additiv.
-- ausschreibungen.plattform_url     Adresse der Ausschreibung auf der Vergabeplattform (zum direkten Öffnen)
-- ausschreibungen.freigabe_von/_am  Freigabe des Angebots durch die Geschäftsführung; wird bei jeder späteren Änderung an den Unterlagen aufgehoben
-- ausschreibungen.beleg_pfad/_name  Abgabebeleg (Eingangsbestätigung der Vergabeplattform) im privaten Speicher „ausschreibungen“
-- ausschreibungen.abgegeben_am      Zeitpunkt der Abgabe
-- ausschreibung_dateien.nicht_noetig_grund  Begründung, wenn eine Unterlage als „nicht nötig“ markiert wird

alter table public.ausschreibungen add column if not exists plattform_url text;
alter table public.ausschreibungen add column if not exists freigabe_von text;
alter table public.ausschreibungen add column if not exists freigabe_am timestamptz;
alter table public.ausschreibungen add column if not exists beleg_pfad text;
alter table public.ausschreibungen add column if not exists beleg_name text;
alter table public.ausschreibungen add column if not exists abgegeben_am timestamptz;
alter table public.ausschreibung_dateien add column if not exists nicht_noetig_grund text;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-174-ausschreibung-abgabe', 'Ausschreibungsmanagement Paket 5: strenge Abgabe, Freigabe, Vergabeplattform, Abgabebeleg')
on conflict (name) do nothing;
