-- Phase 209: Leistungskatalog - Artikelnummer
--  Optionale Artikelnummer je Katalogeintrag (z. B. 4917.300). Sie erscheint auf der Rechnung in der Spalte "Art.-Nr.",
--  wenn sie bei der Position steht, und laesst sich je Position loeschen (z. B. bei Verkauf von gebrauchtem Material).
-- Mehrfach ausfuehrbar. In jedem Mandanten-Supabase-Projekt ausfuehren.

alter table public.leistungskatalog add column if not exists artikelnummer text;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-209-katalog-artikelnummer', 'Leistungskatalog: Spalte artikelnummer')
on conflict (name) do nothing;

notify pgrst, 'reload schema';
