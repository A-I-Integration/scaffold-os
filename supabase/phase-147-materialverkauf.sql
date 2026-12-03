-- Phase 147: Materialverkauf (Lager). Rein additiv. Vor dem Deploy der App im Supabase SQL-Editor ausführen.
--
-- Material aus dem eigenen Lager an Kunden verkaufen: Entwurf mit Kunde, Positionen und individuellen Preisen.
-- "Rechnung erstellen" bucht das Material über das bestehende Belegprinzip (buche_lager, neue Bewegungsart MV) aus dem Lager aus
-- und legt die Rechnung über die bestehende Rechnungsanlage an. Es gibt keine parallele Lager- oder Rechnungsstruktur.
-- Zugriff nur über den Server (Service-Key): RLS aktiv, bewusst ohne Policy für Browser-Sitzungen.

insert into public.bewegungsarten (code, name, braucht_von, braucht_nach, lagerort_regel, zustand_regel, nur_intern, sortierung)
values ('MV', 'Materialverkauf', true, false, 'egal', 'egal', false, 120)
on conflict (code) do nothing;

create sequence if not exists public.materialverkauf_nr_seq;

create table if not exists public.material_sales (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  nummer text not null unique default ('MV-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.materialverkauf_nr_seq')::text, 5, '0')),
  status text not null default 'entwurf' check (status in ('entwurf', 'abrechnung', 'abgerechnet')),
  customer_id uuid references public.customers(id),
  customer_name text not null check (length(btrim(customer_name)) > 0),
  customer_address text,
  ansprechpartner text,
  verkaufsdatum date not null default current_date,
  lagerort_id uuid references public.lagerorte(id),
  uebergabe text not null default 'abholung' check (uebergabe in ('abholung', 'lieferung')),
  zahlungsziel_tage integer not null default 14 check (zahlungsziel_tage between 0 and 120),
  bemerkung text,
  tax_rate numeric(5,2) not null default 19 check (tax_rate in (0, 7, 19)),
  -- [{"inventory_id":"…","sku":"…","bezeichnung":"…","einheit":"Stk.","menge":20,"einzelpreis":18}]
  positions jsonb not null default '[]'::jsonb check (jsonb_typeof(positions) = 'array'),
  netto numeric(12,2) not null default 0,
  ust numeric(12,2) not null default 0,
  brutto numeric(12,2) not null default 0,
  invoice_id uuid references public.invoices(id),
  invoice_number text,
  beleg_id uuid references public.materialbelege(id),
  abgerechnet_am timestamptz
);
create index if not exists idx_material_sales_status on public.material_sales (status, created_at desc);
create index if not exists idx_material_sales_kunde on public.material_sales (customer_id);

-- Abgerechnete Verkäufe bleiben unverändert (Korrektur über Gutschrift in der Rechnungsverwaltung); Entwürfe dürfen gelöscht werden
create or replace function public.material_sales_schutz() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'entwurf' then raise exception 'Ein abgerechneter Materialverkauf kann nicht gelöscht werden.'; end if;
    return old;
  end if;
  if old.status = 'abgerechnet' and (
       new.positions is distinct from old.positions or new.customer_name is distinct from old.customer_name or new.customer_id is distinct from old.customer_id
       or new.netto is distinct from old.netto or new.brutto is distinct from old.brutto or new.tax_rate is distinct from old.tax_rate
       or new.lagerort_id is distinct from old.lagerort_id or new.verkaufsdatum is distinct from old.verkaufsdatum) then
    raise exception 'Ein abgerechneter Materialverkauf kann nicht mehr geändert werden.';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_material_sales_schutz on public.material_sales;
create trigger trg_material_sales_schutz before update or delete on public.material_sales for each row execute function public.material_sales_schutz();

alter table public.material_sales enable row level security;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-147-materialverkauf', 'Materialverkauf: material_sales, Bewegungsart MV')
on conflict (name) do nothing;

-- Prüfung: die Tabelle muss erscheinen, dazu die Bewegungsart MV
select table_name as eintrag from information_schema.tables where table_schema = 'public' and table_name = 'material_sales'
union all
select 'Bewegungsart ' || code from public.bewegungsarten where code = 'MV';
