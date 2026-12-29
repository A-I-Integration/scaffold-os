-- Phase 240: Preisgedächtnis für Leistungsverzeichnisse (Ausschreibung). Rein additiv.
-- Wer ein Leistungsverzeichnis als fertig markiert, dessen Einheitspreise merkt sich die App je Positionsart (Einheit + Kurztext).
-- Im nächsten Verzeichnis mit demselben Wortlaut wird der Preis als Vorschlag angeboten. Zugriff nur über die API (Admin + Disposition).
-- Auf BEIDEN Datenbanken ausführen (scaffold-os und spanier-bichler) und in jeder Kunden-Instanz. Gefahrlos mehrfach ausführbar.
create table if not exists public.lv_preisgedaechtnis (
  schluessel text primary key,
  einheit text not null,
  bezeichnung text not null,
  preis numeric(12,2) not null check (preis > 0),
  aktualisiert timestamptz not null default now()
);
alter table public.lv_preisgedaechtnis enable row level security;
notify pgrst, 'reload schema';

insert into public.schema_migrationen (name, bemerkung)
values ('phase-240-lv-preisgedaechtnis', 'Preisgedächtnis für Leistungsverzeichnisse: Einheitspreise je Positionsart')
on conflict (name) do nothing;
