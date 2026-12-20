-- SCAFFOLD OS – Prüfung des Zeilenschutzes (Row Level Security), Phase 223
-- Nur Lesen. In der Datenbank der Instanz ausführen (Supabase SQL-Editor oder psql).
--
-- 1) Tabellen im Schema public OHNE aktiven Zeilenschutz. Jede Zeile ist zu prüfen:
--    entweder gewollt offen (z. B. reine Katalogdaten) oder eine Lücke.
select c.relname as tabelle
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
order by 1;

-- 2) Tabellen MIT Zeilenschutz, aber ohne eine einzige Regel (Policy):
--    für normale Benutzer ist nichts lesbar (nur der Service-Schlüssel kommt dran).
select c.relname as tabelle
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
  and not exists (select 1 from pg_policy p where p.polrelid = c.oid)
order by 1;

-- 3) Regeln, die ALLEN erlauben (using true / ohne Bedingung) – prüfen, ob gewollt:
select tablename, policyname, cmd, roles, qual
from pg_policies
where schemaname = 'public' and (qual is null or qual = 'true')
order by 1, 2;
