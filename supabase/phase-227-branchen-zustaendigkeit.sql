-- ============================================================
-- Phase 227: Branchenliste des Betriebs und Zuständigkeit je Ansprechpartner.
-- • company_settings.branchen: vom Administrator gepflegte Branchen (JSON-Liste von Texten); das Feld Branche am Kunden
--   bleibt Freitext, die Liste liefert die Vorschläge zusätzlich zum Kundenstamm.
-- • customer_contacts.zustaendig_fuer: Vorgangsarten, für die der Ansprechpartner zuständig ist
--   (anfrage, angebot, auftrag, rechnung, mahnung, baustelle). Leer = keine besondere Zuständigkeit.
-- Rein additiv, mehrfach ausführbar. In Master UND jeder Kunden-Instanz einmal im Supabase SQL-Editor ausführen.
-- ============================================================
alter table public.company_settings add column if not exists branchen jsonb;
alter table public.customer_contacts add column if not exists zustaendig_fuer text[] not null default '{}';
notify pgrst, 'reload schema';
-- Kontrolle: muss 2 liefern
select count(*) from (
  select 1 from information_schema.columns where table_schema = 'public' and table_name = 'company_settings' and column_name = 'branchen'
  union all
  select 1 from information_schema.columns where table_schema = 'public' and table_name = 'customer_contacts' and column_name = 'zustaendig_fuer'
) t;
