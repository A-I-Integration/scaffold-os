-- Materialverkauf: Nummer der Auftragsbestätigung (Nummernkreis order_confirm). Je Mandant ausführen.
alter table public.material_sales add column if not exists ab_nummer text;
