-- ============================================================
-- Phase 192: Herstellerverkauf (Material direkt vom Hersteller) mit Angebotsablauf
-- Angebot -> versendet -> angenommen -> Rechnung. Liegt im Menü unter Abrechnung & Finanzen, nicht im Lager.
-- Rein additiv und wiederholbar. Voraussetzung: phase-147. In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausführen.
-- art              'lager' (bisheriger Materialverkauf im Lager) oder 'hersteller'
-- angebot_status   nur bei 'hersteller': null (noch kein Angebot versendet), 'versendet', 'angenommen', 'abgelehnt'
-- ============================================================
alter table public.material_sales add column if not exists art text not null default 'lager';
alter table public.material_sales add column if not exists angebot_status text;
alter table public.material_sales add column if not exists angebot_versendet_am timestamptz;
alter table public.material_sales add column if not exists angenommen_am timestamptz;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'material_sales_art_check') then
    alter table public.material_sales add constraint material_sales_art_check check (art in ('lager', 'hersteller'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'material_sales_angebot_status_check') then
    alter table public.material_sales add constraint material_sales_angebot_status_check check (angebot_status is null or angebot_status in ('versendet', 'angenommen', 'abgelehnt'));
  end if;
end $$;

create index if not exists idx_material_sales_art on public.material_sales (art, created_at desc);

insert into public.schema_migrationen (name, bemerkung)
values ('phase-192-herstellerverkauf', 'Herstellerverkauf: art und Angebotsstatus an material_sales')
on conflict (name) do nothing;

-- Prüfung: vier neue Spalten müssen erscheinen
select column_name as eintrag from information_schema.columns
where table_schema = 'public' and table_name = 'material_sales' and column_name in ('art', 'angebot_status', 'angebot_versendet_am', 'angenommen_am')
order by column_name;
