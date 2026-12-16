-- Phase 218: Terminplan – Zusage / Vielleicht / Absage der Eingeladenen. Rein additiv, mehrfaches Ausführen ist unschädlich.
-- Voraussetzung: Phase 217 (Terminplan).

alter table public.kalender_teilnehmer add column if not exists antwort text;
alter table public.kalender_teilnehmer add column if not exists antwort_am timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'kalender_teilnehmer_antwort_check') then
    alter table public.kalender_teilnehmer
      add constraint kalender_teilnehmer_antwort_check check (antwort is null or antwort in ('zugesagt', 'vorbehalt', 'abgesagt'));
  end if;
end $$;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-218-terminplan-antworten', 'Terminplan: Zusage, Vielleicht und Absage der Eingeladenen')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: muss 2 Zeilen liefern (antwort, antwort_am)
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'kalender_teilnehmer' and column_name in ('antwort', 'antwort_am');
