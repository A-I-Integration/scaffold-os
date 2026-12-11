-- Phase 200: Freies Angebot: eine Anlage (PDF, z. B. ein Fremdangebot) beim Angebot ablegen und beim Versand mitschicken.
-- Rein additiv. In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausführen (mehrfaches Ausführen ist unschädlich).
alter table public.freie_angebote add column if not exists anlage_pfad text;
alter table public.freie_angebote add column if not exists anlage_name text;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-200-freie-angebote-anlage', 'Freies Angebot: eine PDF-Anlage ablegen und beim E-Mail-Versand anhängen (keine Wirkung auf die Abrechnung)')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: muss 2 liefern
select count(*) as spalten_da from information_schema.columns
where table_schema = 'public' and table_name = 'freie_angebote' and column_name in ('anlage_pfad', 'anlage_name');
