-- Phase 214: Terminplan: Einplanung von Aufträgen (Art, Dauer, Regiearbeit, Subunternehmer) – für die Farben im Kalender.
-- Voraussetzung: phase-217 (Terminplan). Rein additiv. In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausführen.
alter table public.kalender_termine add column if not exists variante text;
alter table public.kalender_termine add column if not exists dauer_wert numeric;
alter table public.kalender_termine add column if not exists dauer_einheit text;
alter table public.kalender_termine add column if not exists regie boolean not null default false;
alter table public.kalender_termine add column if not exists sub_name text;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-214-auftrag-termine', 'Terminplan: Einplanung von Auftraegen mit Variante, Dauer, Regie und Subunternehmer')
on conflict (name) do nothing;

notify pgrst, 'reload schema';
