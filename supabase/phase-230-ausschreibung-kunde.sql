-- ============================================================
-- SCAFFOLD OS – Phase 230: Ausschreibung mit einem Kunden verknüpfen
-- Neues Feld customer_id an der Ausschreibung (optional). Wird der Kunde gelöscht, bleibt die Ausschreibung bestehen.
-- Sicher mehrfach ausführbar.
-- ============================================================
alter table public.ausschreibungen
  add column if not exists customer_id uuid references public.customers(id) on delete set null;
create index if not exists ausschreibungen_customer_idx on public.ausschreibungen(customer_id);
notify pgrst, 'reload schema';

-- Kontrollabfrage: muss 1 liefern
select count(*) as kunde_feld_vorhanden from information_schema.columns
 where table_schema = 'public' and table_name = 'ausschreibungen' and column_name = 'customer_id';
