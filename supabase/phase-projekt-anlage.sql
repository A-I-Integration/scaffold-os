-- Anlagen zum Angebot bei Projekten / Anfragen & Angebote: mehrere PDFs (z. B. Fremdangebote) ablegen und beim E-Mail-Versand des Angebots mitschicken.
-- Rein additiv. In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausführen (mehrfaches Ausführen ist unschädlich).
alter table public.projects add column if not exists anlagen jsonb not null default '[]'::jsonb;

notify pgrst, 'reload schema';

-- Kontrolle: muss 1 liefern
select count(*) as spalte_da from information_schema.columns
where table_schema = 'public' and table_name = 'projects' and column_name = 'anlagen';
