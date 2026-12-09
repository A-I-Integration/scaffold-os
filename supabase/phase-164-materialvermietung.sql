-- Phase 164: Materialvermietung. Rein additiv. Vor dem Deploy der App im Supabase SQL-Editor ausführen.
--
-- Material aus dem eigenen Lager oder Fremdmaterial an Kunden vermieten: Entwurf mit Kunde, Mietzeit, Positionen und
-- Preismodellen je Position (Woche, Monat, Tag, Pauschale). Bundle 1 legt nur das Datenmodell und den Zugang an;
-- Lager-Reservierung, Rechnung und Nachberechnung kommen in weiteren Phasen.

create sequence if not exists public.materialvermietung_nr_seq;

-- Status der Vermietung:
--   entwurf      – in Bearbeitung
--   angeboten    – Mietangebot ist an den Kunden raus (PDF)
--   aktiv        – Material ist raus, Mietzeit läuft
--   zurueckgegeben – Material ist wieder im Lager (Rückgabe erfasst), Rechnung noch offen
--   abgerechnet  – Rechnung ist erstellt
create table if not exists public.material_rentals (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  nummer text not null unique default ('MR-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.materialvermietung_nr_seq')::text, 5, '0')),
  status text not null default 'entwurf' check (status in ('entwurf', 'angeboten', 'aktiv', 'zurueckgegeben', 'abgerechnet')),
  customer_id uuid references public.customers(id),
  customer_name text not null check (length(btrim(customer_name)) > 0),
  customer_address text,
  ansprechpartner text,
  -- Mietzeit (vorgesehen). Beginn ist Pflicht, Ende ist Vorplanung; die Rechnung fußt später auf dem tatsächlichen Ende.
  mietbeginn date not null default current_date,
  mietende_vorgesehen date,
  mietende_tatsaechlich date,
  lagerort_id uuid references public.lagerorte(id),
  uebergabe text not null default 'abholung' check (uebergabe in ('abholung', 'lieferung')),
  zahlungsziel_tage integer not null default 14 check (zahlungsziel_tage between 0 and 120),
  bemerkung text,
  tax_rate numeric(5,2) not null default 19 check (tax_rate in (0, 7, 19)),
  -- Positionen:
  -- [{"kategorie":"lager|fremd","inventory_id":"…?","sku":"…","bezeichnung":"…","einheit":"Stk.","menge":20,
  --   "preismodell":"woche|monat|tag|pauschale","preis":1.20}]
  -- preis = Preis je Einheit und Zeiteinheit (bzw. Pauschale für die gesamte Mietzeit).
  positions jsonb not null default '[]'::jsonb check (jsonb_typeof(positions) = 'array'),
  -- Zwischenstand bei „vorgesehener“ Mietzeit; die endgültige Summe steht später auf der Rechnung.
  netto_vorschau numeric(12,2) not null default 0,
  invoice_id uuid references public.invoices(id),
  invoice_number text,
  angebot_path text, -- Mietangebot als PDF (Bundle 2)
  angeboten_am timestamptz,
  aktiviert_am timestamptz,
  zurueckgegeben_am timestamptz,
  abgerechnet_am timestamptz
);
create index if not exists idx_material_rentals_status on public.material_rentals (status, created_at desc);
create index if not exists idx_material_rentals_kunde on public.material_rentals (customer_id);

create or replace function public.material_rentals_schutz() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'entwurf' then raise exception 'Nur Entwürfe einer Materialvermietung können gelöscht werden.'; end if;
    return old;
  end if;
  if old.status = 'abgerechnet' and (
       new.positions is distinct from old.positions or new.customer_name is distinct from old.customer_name or new.customer_id is distinct from old.customer_id
       or new.netto_vorschau is distinct from old.netto_vorschau or new.tax_rate is distinct from old.tax_rate
       or new.lagerort_id is distinct from old.lagerort_id or new.mietbeginn is distinct from old.mietbeginn
       or new.mietende_tatsaechlich is distinct from old.mietende_tatsaechlich) then
    raise exception 'Eine abgerechnete Materialvermietung kann nicht mehr geändert werden.';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_material_rentals_schutz on public.material_rentals;
create trigger trg_material_rentals_schutz before update or delete on public.material_rentals for each row execute function public.material_rentals_schutz();

alter table public.material_rentals enable row level security;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-164-materialvermietung', 'Materialvermietung: material_rentals (Bundle 1 von 5)')
on conflict (name) do nothing;

-- Prüfung
select table_name as eintrag from information_schema.tables where table_schema = 'public' and table_name = 'material_rentals';
