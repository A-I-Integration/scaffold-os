-- Phase 165: Mietrechnungen zur Materialvermietung (je Abrechnungszeitraum eine Rechnung, Bis-Datum frei wählbar). Rein additiv.
-- Vor dem Deploy der App im Supabase SQL-Editor ausführen (je Mandant). Voraussetzung: phase-164-materialvermietung.

create table if not exists public.material_rental_abrechnungen (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid,
  rental_id uuid not null references public.material_rentals(id),
  von date not null,
  bis date not null,
  wochen integer not null check (wochen >= 0),
  netto numeric(12,2) not null,
  invoice_id uuid references public.invoices(id),
  invoice_number text,
  check (bis >= von)
);
create index if not exists idx_material_rental_abrechnungen_rental on public.material_rental_abrechnungen (rental_id, bis);
alter table public.material_rental_abrechnungen enable row level security;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-165-vermietung-abrechnung', 'Materialvermietung: Mietrechnungen je Zeitraum (material_rental_abrechnungen)')
on conflict (name) do nothing;

select table_name as eintrag from information_schema.tables where table_schema = 'public' and table_name = 'material_rental_abrechnungen';
