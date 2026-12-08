-- Firmenprofil: zweite Bankverbindung und weitere Steuer- bzw. USt-IdNr. (z. B. Luxemburg).
-- Rein additiv, mehrfach ausführbar. Ohne Eintrag bleiben Rechnung und Angebot unverändert.

alter table public.company_settings
  add column if not exists bank2_name text,
  add column if not exists bank2_iban text,
  add column if not exists bank2_bic text,
  add column if not exists steuer_zusatz_label text,
  add column if not exists steuer_zusatz_nr text;

notify pgrst, 'reload schema';

insert into public.schema_migrationen (name, bemerkung)
values ('phase-155-firma-zweite-bank-steuer', 'Firmenprofil: zweite Bank und weitere Steuernummer')
on conflict (name) do nothing;

-- Prüfung: Spalten vorhanden?
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'company_settings'
  and column_name in ('bank2_name', 'bank2_iban', 'bank2_bic', 'steuer_zusatz_label', 'steuer_zusatz_nr')
order by column_name;
