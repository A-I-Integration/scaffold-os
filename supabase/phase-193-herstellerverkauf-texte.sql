-- ============================================================
-- Phase 193: Herstellerverkauf – Lieferzeit und Hinweise (z. B. Entladung) für das Angebot
-- Rein additiv und wiederholbar. Voraussetzung: phase-147 (und phase-192). In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausführen.
-- ============================================================
alter table public.material_sales add column if not exists lieferzeit text;
alter table public.material_sales add column if not exists hinweise text;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-193-herstellerverkauf-texte', 'Herstellerverkauf: Lieferzeit und Hinweise an material_sales')
on conflict (name) do nothing;

select column_name as eintrag from information_schema.columns
where table_schema = 'public' and table_name = 'material_sales' and column_name in ('lieferzeit', 'hinweise')
order by column_name;
