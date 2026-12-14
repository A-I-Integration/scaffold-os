-- Anlage zum Angebot bei Projekten / Anfragen & Angebote: eine PDF (z. B. ein Fremdangebot) ablegen und beim E-Mail-Versand des Angebots mitschicken.
-- Rein additiv. In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausführen (mehrfaches Ausführen ist unschädlich).
alter table public.projects add column if not exists anlage_pfad text;
alter table public.projects add column if not exists anlage_name text;

notify pgrst, 'reload schema';

-- Kontrolle: muss 2 liefern
select count(*) as spalten_da from information_schema.columns
where table_schema = 'public' and table_name = 'projects' and column_name in ('anlage_pfad', 'anlage_name');
