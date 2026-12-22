-- Paket BR: Freies Angebot – Mietbedingungen an Angebot und Auftragsbestätigung anhängen
-- Merkt sich je Angebot, ob die Mietbedingungen (Einstellungen → Dokumente) hinter Angebot und AB stehen sollen.
-- Auf BEIDEN Datenbanken ausführen (scaffold-os und spanier-bichler). Gefahrlos mehrfach ausführbar.
alter table freie_angebote add column if not exists mietbedingungen boolean not null default false;
notify pgrst, 'reload schema';
