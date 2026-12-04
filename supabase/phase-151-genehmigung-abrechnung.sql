-- Genehmigungsgebühr je Genehmigung als Posten in „Noch abzurechnen“ (Bezug + neue Kategorie). Rein additiv, mehrfach ausführbar.
-- Voraussetzung: phase-abzurechnen.sql und phase-genehmigungen.sql sind eingespielt.

alter table public.abrechnungsposten
  add column if not exists genehmigung_id uuid references public.project_genehmigungen(id) on delete set null;

-- neue Kategorie „genehmigung“ zulassen
alter table public.abrechnungsposten drop constraint if exists abrechnungsposten_kategorie_check;
alter table public.abrechnungsposten
  add constraint abrechnungsposten_kategorie_check
  check (kategorie in ('baulage', 'zusatzleistung', 'material', 'standzeit', 'sonstiges', 'genehmigung'));

-- je Genehmigung höchstens ein Posten (verworfene zählen nicht) – verhindert doppelte Klicks
create unique index if not exists uq_abrechnungsposten_genehmigung
  on public.abrechnungsposten (genehmigung_id)
  where genehmigung_id is not null and status <> 'verworfen';

notify pgrst, 'reload schema';

insert into public.schema_migrationen (name, bemerkung)
values ('phase-151-genehmigung-abrechnung', 'Genehmigungsgebühr als Abrechnungsposten (Bezug genehmigung_id, Kategorie genehmigung)')
on conflict (name) do nothing;

-- Prüfung: Spalte vorhanden?
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'abrechnungsposten' and column_name = 'genehmigung_id';
