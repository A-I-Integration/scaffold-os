-- Phase 173: Ausschreibungsmanagement, Paket 3 (GAEB kalkulieren). Rein additiv.
-- ausschreibung_dateien.summe_netto: Angebotssumme netto des kalkulierten Leistungsverzeichnisses (für Übersicht und Angebotsschreiben).
-- Die Einheitspreise je Position liegen in ausschreibung_dateien.werte (Phase 172).

alter table public.ausschreibung_dateien add column if not exists werte jsonb;
alter table public.ausschreibung_dateien add column if not exists summe_netto numeric(14,2);

insert into public.schema_migrationen (name, bemerkung)
values ('phase-173-ausschreibung-gaeb', 'Ausschreibungsmanagement Paket 3: Angebotssumme des Leistungsverzeichnisses')
on conflict (name) do nothing;
