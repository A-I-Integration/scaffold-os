-- Phase 166: Nummernkreise – Felder für Baustelle (BV), Angebot (AN), Auftragsbestätigung (AB) in projects.data,
-- und eigene Spalte arbeitsauftrags_nr an dispo_einsaetze. Rein additiv.

-- Arbeitsauftrag (AR): eine eigene Spalte je Einsatz, damit die Nummer in der Disposition sichtbar ist.
alter table public.dispo_einsaetze add column if not exists arbeitsauftrags_nr text;
create index if not exists idx_dispo_einsaetze_arbeitsauftrag on public.dispo_einsaetze (arbeitsauftrags_nr) where arbeitsauftrags_nr is not null;

-- Baustelle (BV), Angebot (AN), Auftragsbestätigung (AB) liegen in projects.data (bauvorhabenNr, angebotNr, auftragsbestaetigungNr).
-- Dort muss nichts hinzugefügt werden, weil data bereits ein jsonb ist.

insert into public.schema_migrationen (name, bemerkung)
values ('phase-166-nummernkreise-anbindung', 'Nummernkreise angebunden: AR an dispo_einsaetze, BV/AN/AB in projects.data')
on conflict (name) do nothing;
