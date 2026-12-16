-- ============================================================
-- Phase 216: Prüf-/Werkstatttermine: "Fahrzeug abstellen und später abholen" oder "Fahrer wartet vor Ort".
-- Rein additiv und wiederholbar. In jeder Instanz (Master und Kunden) einmal im Supabase SQL Editor ausführen.
-- Voraussetzung: phase-188 (Termine) und phase-150 (Disposition) sind eingespielt.
-- ============================================================
alter table public.fahrzeug_fristen add column if not exists termin_modus text;
alter table public.fahrzeug_fristen add column if not exists termin_wartezeit_min integer;
alter table public.fahrzeug_fristen add column if not exists termin_abholung date;
alter table public.fahrzeug_fristen add column if not exists termin_fahrer_sperre_id uuid;

-- Sperren in der Disposition: auch für Mitarbeiter und mit optionalem Zeitfenster
alter table public.dispo_sperren add column if not exists employee_id uuid references public.employees(id) on delete cascade;
alter table public.dispo_sperren add column if not exists von_zeit text;
alter table public.dispo_sperren add column if not exists bis_zeit text;
alter table public.dispo_sperren drop constraint if exists dispo_sperre_ziel;
alter table public.dispo_sperren add constraint dispo_sperre_ziel check (vehicle_id is not null or geraet is not null or employee_id is not null);

insert into public.schema_migrationen (name, bemerkung)
values ('phase-216-termin-modus', 'Termine: Fahrzeug abstellen bis Abholung oder Fahrer wartet; Mitarbeiter-Sperren mit Zeitfenster in der Disposition')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: erwartet 4 + 3 = 7 Zeilen
select column_name from information_schema.columns
where table_schema = 'public' and (
  (table_name = 'fahrzeug_fristen' and column_name in ('termin_modus','termin_wartezeit_min','termin_abholung','termin_fahrer_sperre_id'))
  or (table_name = 'dispo_sperren' and column_name in ('employee_id','von_zeit','bis_zeit')));
