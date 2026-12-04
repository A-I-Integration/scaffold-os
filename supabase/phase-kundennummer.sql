-- ============================================================
-- SCAFFOLD OS – Kundennummern
-- Eigene Spalte customers.kundennummer (eindeutig). Nummern aus einem Import der Altsoftware
-- (alt_nummer) werden übernommen; neue Kunden bekommen automatisch die nächste Nummer nach demselben Schema.
-- Rein additiv, mehrfach ausführbar. Einmalig im Supabase SQL-Editor ausführen.
-- ============================================================

alter table public.customers add column if not exists kundennummer text;

-- Vorhandene Nummern der Altsoftware übernehmen (nur wo noch keine Nummer steht, und nur eindeutige)
update public.customers c
   set kundennummer = c.alt_nummer
 where c.kundennummer is null
   and c.alt_nummer is not null
   and btrim(c.alt_nummer) <> ''
   and (select count(*) from public.customers d where d.alt_nummer = c.alt_nummer) = 1;

create unique index if not exists customers_kundennummer_uniq on public.customers (kundennummer) where kundennummer is not null;
