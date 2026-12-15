-- ============================================================
-- SCAFFOLD OS – Phase 213: Ablage unterscheidet Datenblätter und Aufbau- und Verwendungsanleitungen
-- Datenblätter gehen mit dem Angebot an den Kunden, die Aufbau- und Verwendungsanleitung im Auftragsfall.
-- Rein additiv und wiederholbar. Je Mandant einmal im SQL-Editor ausführen (setzt phase-194 voraus).
-- ============================================================
alter table public.datenblaetter add column if not exists art text not null default 'datenblatt';
alter table public.datenblaetter drop constraint if exists datenblaetter_art_check;
alter table public.datenblaetter add constraint datenblaetter_art_check check (art in ('datenblatt', 'anleitung'));

insert into public.schema_migrationen (name, bemerkung)
values ('phase-213-datenblaetter-art', 'Ablage: Datenblatt oder Aufbau- und Verwendungsanleitung')
on conflict (name) do nothing;

notify pgrst, 'reload schema';
