-- Paket BL: Freies Angebot – Stand bei Annahme sichern
-- Ändert das Büro die Positionen nach der Annahme (Kunde hat nachverhandelt), bleibt der Stand bei Annahme hier erhalten.
-- Das Angebots-PDF zeigt weiter diesen Stand; Auftragsbestätigung und Abrechnung nutzen die geänderten Positionen.
-- Auf BEIDEN Datenbanken ausführen (scaffold-os und spanier-bichler). Gefahrlos mehrfach ausführbar.
alter table freie_angebote add column if not exists positionen_angebot jsonb;
notify pgrst, 'reload schema';
