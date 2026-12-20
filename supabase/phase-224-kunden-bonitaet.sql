-- ============================================================
-- Phase 224: Kundenbewertung, Kreditlimit und Vorkasse am Kunden.
-- • bewertung:  Einstufung AAA, AA, A, B oder C (von Hand gesetzt; leer = nicht bewertet)
-- • kreditlimit: Betrag in Euro, bis zu dem offene Forderungen ohne Hinweis bleiben (leer = kein Limit)
-- • vorkasse:   Kunde liefert nur gegen Vorkasse (Kennzeichen; Hinweis in der Kundenakte)
-- Rein additiv, mehrfach ausführbar. Kein Ablauf wird gesperrt; die App zeigt nur Hinweise.
-- In Master UND jeder Kunden-Instanz einmal im Supabase SQL-Editor ausführen.
-- ============================================================
alter table public.customers add column if not exists bewertung text;
alter table public.customers add column if not exists kreditlimit numeric(12,2);
alter table public.customers add column if not exists vorkasse boolean not null default false;
-- Kontrolle: muss 3 liefern
select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'customers'
  and column_name in ('bewertung', 'kreditlimit', 'vorkasse');
