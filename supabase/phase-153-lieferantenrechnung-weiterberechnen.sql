-- Lieferantenrechnung (externe Rechnung im Eingang) an den Kunden weiterberechnen:
-- der Posten in „Noch abzurechnen“ merkt sich, zu welcher externen Rechnung er gehört. Rein additiv, mehrfach ausführbar.
-- Voraussetzung: phase-abzurechnen.sql, phase-eingangsrechnungen.sql und phase-151-genehmigung-abrechnung.sql sind eingespielt.

alter table public.abrechnungsposten
  add column if not exists eingangsrechnung_id uuid references public.eingangsrechnungen(id) on delete set null;

-- neue Kategorie „fremdleistung“ zulassen
alter table public.abrechnungsposten drop constraint if exists abrechnungsposten_kategorie_check;
alter table public.abrechnungsposten
  add constraint abrechnungsposten_kategorie_check
  check (kategorie in ('baulage', 'zusatzleistung', 'material', 'standzeit', 'sonstiges', 'genehmigung', 'fremdleistung'));

-- je externer Rechnung höchstens ein Posten (verworfene zählen nicht) – verhindert doppelte Klicks
create unique index if not exists uq_abrechnungsposten_eingangsrechnung
  on public.abrechnungsposten (eingangsrechnung_id)
  where eingangsrechnung_id is not null and status <> 'verworfen';

notify pgrst, 'reload schema';

insert into public.schema_migrationen (name, bemerkung)
values ('phase-153-lieferantenrechnung-weiterberechnen', 'Externe Rechnung an den Kunden weiterberechnen (Bezug eingangsrechnung_id, Kategorie fremdleistung)')
on conflict (name) do nothing;

-- Prüfung: Spalte vorhanden?
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'abrechnungsposten' and column_name = 'eingangsrechnung_id';
