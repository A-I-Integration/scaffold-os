-- Phase 212: Freies Angebot: Auftragserteilung festhalten (wie, durch wen, wann, Notiz) und die Kunden-Mail als Beleg ablegen.
-- Rein additiv. In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausführen (mehrfaches Ausführen ist unschädlich).
alter table public.freie_angebote add column if not exists annahme_art text;
alter table public.freie_angebote add column if not exists annahme_durch text;
alter table public.freie_angebote add column if not exists annahme_datum date;
alter table public.freie_angebote add column if not exists annahme_notiz text;
alter table public.freie_angebote add column if not exists annahme_beleg_pfad text;
alter table public.freie_angebote add column if not exists annahme_beleg_name text;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-212-freie-angebote-auftragserteilung', 'Freies Angebot: Auftragserteilung (Art, durch wen, Datum, Notiz) und Beleg zur Annahme')
on conflict (name) do nothing;
