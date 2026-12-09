-- Phase 169: Belegvorlagen-Maker. Rein additiv.
--
-- Je Dokumentart (Angebot gewerblich/privat, Auftragsbestätigung mit/ohne Bestellnummer, Lieferschein, Rechnung)
-- wird eine Vorlage als JSON gespeichert: Einleitung, Hinweisblöcke, Schlusstext, hervorgehobener Satz, Fußhinweis,
-- Sachbearbeiter-Zeilen und Schalter für feste Abschnitte (Auf-/Abschläge, Abzüglich Rechnungen,
-- Rechnungs- und Zahlungsaufstellung, Unterschriftszeile).
-- Die Vorlage kann aus einer hochgeladenen Datei übernommen und danach frei bearbeitet werden.
-- Ohne gespeicherte Vorlage gelten weiter die Textfelder aus Phase 168.

alter table public.company_settings add column if not exists belegvorlagen jsonb;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-169-belegvorlagen-maker', 'Belegvorlagen je Dokumentart als JSON (company_settings.belegvorlagen)')
on conflict (name) do nothing;
