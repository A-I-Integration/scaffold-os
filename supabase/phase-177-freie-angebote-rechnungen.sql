-- Phase 177: Freie Angebote – Rechnungen merken, die aus dem Angebot erstellt wurden (zeigt in Faktura, was noch abzurechnen ist)
-- Additiv und wiederholbar: kann gefahrlos mehrfach ausgeführt werden.
alter table public.freie_angebote add column if not exists rechnungen jsonb not null default '[]'::jsonb;
