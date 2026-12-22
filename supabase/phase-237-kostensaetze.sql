-- Paket AT: Kostensätze für den Deckungsbeitrag (Lohnnebenkosten %, Fahrzeug €/Std., Gemeinkosten %)
-- Werte trägt der Betrieb selbst ein (Kunde → Reiter „Deckungsbeitrag“); ohne Eintrag gilt überall 0.
-- Auf BEIDEN Datenbanken ausführen (scaffold-os und spanier-bichler). Gefahrlos mehrfach ausführbar.
alter table company_settings add column if not exists kostensaetze jsonb;
notify pgrst, 'reload schema';
