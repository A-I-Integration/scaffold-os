-- Paket AV: Vorkalkulation je Baustelle (Sollwerte für Stunden, Stundensatz, Spesen, externe Rechnungen)
-- Die Werte trägt das Büro je Baustelle ein; ohne Eintrag gibt es keinen Soll-Ist-Vergleich.
-- Auf BEIDEN Datenbanken ausführen (scaffold-os und spanier-bichler). Gefahrlos mehrfach ausführbar.
alter table projects add column if not exists vorkalkulation jsonb;
notify pgrst, 'reload schema';
