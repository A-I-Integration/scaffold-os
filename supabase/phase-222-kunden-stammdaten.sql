-- ============================================================
-- Phase 222: Kundenstammdaten erweitert – Hausnummer, Adresszusatz, Bundesland, Rechnungs-E-Mail, Kundenkategorie.
-- `street` bleibt die vollständige Zeile „Straße Hausnummer“ (Rechnung, Angebot, Routen, Export unverändert);
-- `hausnummer` ist die getrennt erfasste Nummer. Rein additiv, mehrfach ausführbar.
-- In Master UND jeder Kunden-Instanz einmal im Supabase SQL-Editor ausführen.
-- ============================================================
alter table public.customers add column if not exists hausnummer text;
alter table public.customers add column if not exists adresszusatz text;
alter table public.customers add column if not exists bundesland text;
alter table public.customers add column if not exists rechnungs_email text;
alter table public.customers add column if not exists kundenkategorie text;
-- Kontrolle: muss 5 liefern
select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'customers'
  and column_name in ('hausnummer', 'adresszusatz', 'bundesland', 'rechnungs_email', 'kundenkategorie');
