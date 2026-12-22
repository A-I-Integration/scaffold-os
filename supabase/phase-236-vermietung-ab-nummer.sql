-- Paket BS: Materialvermietung – Auftragsbestätigung mit Mietbedingungen
-- Die Nummer der Auftragsbestätigung wird einmal je Vermietung vergeben und hier gespeichert.
-- Auf BEIDEN Datenbanken ausführen (scaffold-os und spanier-bichler). Gefahrlos mehrfach ausführbar.
alter table material_rentals add column if not exists ab_nummer text;
notify pgrst, 'reload schema';
