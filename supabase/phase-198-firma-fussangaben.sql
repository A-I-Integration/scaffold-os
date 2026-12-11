-- Firmenprofil: Fax, Handelsregister und Geschaeftsfuehrer fuer die Fusszeile (Einstellungen -> Dokumente, Anordnung "Mit Registerzeile").
-- Rein additiv, mehrfach ausfuehrbar. In BEIDEN Supabase-Projekten ausfuehren (Master und Kunde).

alter table public.company_settings add column if not exists fax text;
alter table public.company_settings add column if not exists handelsregister text;
alter table public.company_settings add column if not exists geschaeftsfuehrer text;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-198-firma-fussangaben', 'Firmenprofil: fax, handelsregister, geschaeftsfuehrer fuer die Fusszeile')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: soll 3 liefern
select count(*) from information_schema.columns
where table_schema = 'public' and table_name = 'company_settings' and column_name in ('fax', 'handelsregister', 'geschaeftsfuehrer');
