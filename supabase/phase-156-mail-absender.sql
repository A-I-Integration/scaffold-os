-- Versand-Zuordnung: welches verbundene Postfach für Rechnungen, Angebote und alles andere sendet.
-- Rein additiv, mehrfach ausführbar. Ohne Eintrag bleibt der Versand wie bisher.

alter table public.company_settings
  add column if not exists mail_absender jsonb;

notify pgrst, 'reload schema';

insert into public.schema_migrationen (name, bemerkung)
values ('phase-156-mail-absender', 'Firmenprofil: Zuordnung Postfach je Versandzweck (mail_absender)')
on conflict (name) do nothing;

-- Prüfung: Spalte vorhanden?
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'company_settings' and column_name = 'mail_absender';
