-- Phase 253: Textbausteine je Bereich (Angebot, Bautagebuch)
-- bereich: 'angebot' (bisherige Bausteine, Standard) oder 'bautagebuch' (Auswahl in Tätigkeiten, Besonderheiten, Behinderungen).
-- Rein additiv, gefahrlos mehrfach ausführbar. Auf BEIDEN Datenbanken ausführen (scaffold-os und spanier-bichler) und in jeder Kunden-Instanz.
alter table public.textbausteine add column if not exists bereich text not null default 'angebot';
insert into public.schema_migrationen (name, bemerkung)
values ('phase-253-textbausteine-bereich', 'Textbausteine je Bereich (Angebot, Bautagebuch)')
on conflict (name) do nothing;
notify pgrst, 'reload schema';

-- Kontrolle: muss 1 zurückgeben
select count(*) as spalte_vorhanden from information_schema.columns
 where table_schema = 'public' and table_name = 'textbausteine' and column_name = 'bereich';
