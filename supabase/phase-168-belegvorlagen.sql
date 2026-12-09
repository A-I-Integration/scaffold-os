-- Phase 168: Belegvorlagen – zentrale Textbausteine für Angebot, Auftragsbestätigung und Lieferschein.
--
-- Rein additiv. Angebots-Vortext wird nach Kundenart (gewerblich/privat) ausgewählt. Die Auftragsbestätigung
-- bekommt eigene Textblöcke (Begleittext, Diebstahl-Hinweis, Parabolspiegel-Hinweis, Grußformel). Der
-- Lieferschein bekommt einen Begleittext.
--
-- Zusätzlich: bestellnummer (Kunden-Bestellnummer) am Projekt, damit sie bei der Auftragsannahme hinterlegt
-- und bei der Auftragsbestätigung ausgegeben werden kann.

alter table public.company_settings add column if not exists angebotstext_gewerblich text;
alter table public.company_settings add column if not exists angebotstext_privat     text;
alter table public.company_settings add column if not exists ab_begleittext          text;
alter table public.company_settings add column if not exists ab_hinweis_diebstahl    text;
alter table public.company_settings add column if not exists ab_hinweis_parabolspiegel text;
alter table public.company_settings add column if not exists ab_grussformel          text;
alter table public.company_settings add column if not exists lieferschein_begleittext text;

alter table public.projects add column if not exists bestellnummer text;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-168-belegvorlagen', 'Belegvorlagen – Angebots-/AB-/Lieferschein-Vortexte zentral; Bestellnummer am Projekt')
on conflict (name) do nothing;
