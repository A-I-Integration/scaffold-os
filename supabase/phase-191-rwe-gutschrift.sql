-- Phase 191: RWE – Gutschrift von RWE (Gutschriftsverfahren) am Einsatz. Rein additiv, mehrfaches Ausführen ist unschädlich.
-- NUR in der Datenbank des jeweiligen Kunden ausführen (Spanier & Bichler: Projekt scaffold-os-spanier-bichler).

alter table public.rwe_einsaetze add column if not exists gutschrift_nr text;
alter table public.rwe_einsaetze add column if not exists gutschrift_datum date;
alter table public.rwe_einsaetze add column if not exists gutschrift_netto numeric(12,2);
alter table public.rwe_einsaetze add column if not exists gutschrift_brutto numeric(12,2);
alter table public.rwe_einsaetze add column if not exists gutschrift_skonto_prozent numeric(5,2);
alter table public.rwe_einsaetze add column if not exists gutschrift_skonto_bis date;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-191-rwe-gutschrift', 'RWE: Gutschrift (Nummer, Datum, Netto, Brutto, Skonto) am Einsatz')
on conflict (name) do nothing;

notify pgrst, 'reload schema';
