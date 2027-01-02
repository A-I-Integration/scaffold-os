-- Phase 246: Zustimmung des Kunden zum PDF-Versand (Kundenakte → Weitere Angaben → E-Rechnung)
-- pdf_zustimmung_am: Datum, an dem der Kunde zugestimmt hat, Rechnungen als einfache PDF per E-Mail zu erhalten (UStG § 14 Abs. 1, § 27 Abs. 38). Leer = keine Zustimmung vermerkt.
-- Gilt nur für „Nur PDF“; ZUGFeRD und XRechnung brauchen keine Zustimmung.
alter table public.customers add column if not exists pdf_zustimmung_am date;
notify pgrst, 'reload schema';

-- Kontrolle: muss 1 zurückgeben
select count(*) as spalte_vorhanden from information_schema.columns
 where table_schema = 'public' and table_name = 'customers' and column_name = 'pdf_zustimmung_am';
