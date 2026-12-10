-- Prüfungen & Fristen: Termin (Datum, Werkstatt/Prüfstelle, Fahrer) je Frist
-- Rein additiv: nur neue, leere Spalten. Vorhandene Daten bleiben unberührt.
-- Bitte NUR im Supabase-Projekt der jeweiligen Instanz ausführen.

alter table public.fahrzeug_fristen add column if not exists termin_datum date;
alter table public.fahrzeug_fristen add column if not exists termin_uhrzeit text;
alter table public.fahrzeug_fristen add column if not exists termin_ort text;
alter table public.fahrzeug_fristen add column if not exists termin_fahrer_id uuid;
alter table public.fahrzeug_fristen add column if not exists termin_sperre_id uuid;
alter table public.fahrzeug_fristen add column if not exists termin_fahrer_aufgabe_id uuid;

create index if not exists fahrzeug_fristen_termin_idx on public.fahrzeug_fristen (termin_datum);

insert into public.schema_migrationen (name, bemerkung)
values ('phase-188-pruefung-termine', 'Prüfungen & Fristen: Termin mit Werkstatt/Prüfstelle, Fahrer und Disposition-Sperre')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: erwartet 6 Zeilen
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'fahrzeug_fristen' and column_name like 'termin_%' order by column_name;
