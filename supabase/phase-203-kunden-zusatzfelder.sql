-- Phase 203: Zusatzfelder beim Kunden: Mobil, Webseite, Branche, Anrede (z. B. aus dem Import der Altsoftware).
-- Rein additiv, mehrfaches Ausführen ist unschädlich. In Master UND jeder Kunden-Instanz ausführen.
alter table public.customers add column if not exists mobil text;
alter table public.customers add column if not exists webseite text;
alter table public.customers add column if not exists branche text;
alter table public.customers add column if not exists anrede text;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-203-kunden-zusatzfelder', 'Kunden: Mobil, Webseite, Branche, Anrede')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: muss 4 liefern
select count(*) as spalten_da from information_schema.columns
where table_schema = 'public' and table_name = 'customers' and column_name in ('mobil', 'webseite', 'branche', 'anrede');
