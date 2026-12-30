-- Phase 241: Telefon – Gesprächsregeln (Begrüßung, Bürozeiten, Notfallnummer, Hinweise). Rein additiv.
-- Setzt phase-232-telefon.sql voraus. In jeder Instanz ausführen. Gefahrlos mehrfach ausführbar.
alter table public.telefon_einstellungen add column if not exists regeln jsonb;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-241-telefon-regeln', 'Telefon: Gesprächsregeln')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

select column_name as spalte from information_schema.columns
where table_schema = 'public' and table_name = 'telefon_einstellungen' and column_name = 'regeln';
