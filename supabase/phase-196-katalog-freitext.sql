-- Phase 196: Leistungskatalog - Freitext beim Einfuegen
--  Eintraege mit freitext = true bekommen beim Einfuegen in ein Dokument ein Feld fuer einen individuellen Text
--  (z. B. Sondernutzung Stadt Trier: Strasse, Zeitraum). Das Haeckchen setzt man in Datenpflege -> Leistungskatalog.
-- Mehrfach ausfuehrbar. In beiden Supabase-Projekten ausfuehren.

alter table public.leistungskatalog add column if not exists freitext boolean not null default false;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-196-katalog-freitext', 'Leistungskatalog: Spalte freitext')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: erwartet 1
select count(*) as spalte from information_schema.columns where table_schema = 'public' and table_name = 'leistungskatalog' and column_name = 'freitext';
