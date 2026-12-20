-- ============================================================
-- Phase 221: Auftraggeberart je Kunde (Unternehmen, Einzelunternehmer, Privatperson, öffentliche Hand/Behörde, sonstiger).
-- Der Kundentyp (gewerblich/privat) bleibt und wird aus der Auftraggeberart abgeleitet.
-- Rein additiv, mehrfach ausführbar. In Master UND jeder Kunden-Instanz einmal im Supabase SQL-Editor ausführen.
-- ============================================================
alter table public.customers add column if not exists auftraggeberart text;
alter table public.customers drop constraint if exists customers_auftraggeberart_check;
alter table public.customers add constraint customers_auftraggeberart_check
  check (auftraggeberart is null or auftraggeberart in ('unternehmen', 'einzelunternehmer', 'privatperson', 'oeffentlich', 'sonstige'));
-- Bestand: Privatkunden werden Privatpersonen, alle anderen Unternehmen (später im Kunden änderbar)
update public.customers set auftraggeberart = case when kundentyp = 'privat' then 'privatperson' else 'unternehmen' end where auftraggeberart is null;
-- Kontrolle: muss 1 liefern
select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'customers' and column_name = 'auftraggeberart';
