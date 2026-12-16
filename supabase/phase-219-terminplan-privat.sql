-- Phase 219: Terminplan – private Termine, Gegenvorschlag bei der Antwort. Rein additiv, mehrfaches Ausführen ist unschädlich.
-- Voraussetzung: Phase 217 und 218 (Terminplan, Antworten).

alter table public.kalender_termine add column if not exists privat boolean not null default false;
alter table public.kalender_teilnehmer add column if not exists antwort_text text;

-- Antwort „andere Zeit vorgeschlagen“ zulassen
alter table public.kalender_teilnehmer drop constraint if exists kalender_teilnehmer_antwort_check;
alter table public.kalender_teilnehmer
  add constraint kalender_teilnehmer_antwort_check check (antwort is null or antwort in ('zugesagt', 'vorbehalt', 'abgesagt', 'andere_zeit'));

create index if not exists kalender_teilnehmer_user_idx on public.kalender_teilnehmer (user_id);

insert into public.schema_migrationen (name, bemerkung)
values ('phase-219-terminplan-privat', 'Terminplan: private Termine, andere Zeit vorschlagen, Bemerkung zur Antwort')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: muss 2 Zeilen liefern (privat, antwort_text)
select table_name, column_name from information_schema.columns
where table_schema = 'public' and ((table_name = 'kalender_termine' and column_name = 'privat') or (table_name = 'kalender_teilnehmer' and column_name = 'antwort_text'));
