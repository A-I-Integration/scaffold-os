-- Phase 207: Notiz beim Erledigen einer Aufgabe ("Was wurde erledigt, wo ist es hinterlegt?")
-- Einmalig im Supabase Dashboard -> SQL Editor ausfuehren (idempotent, mehrfach ausfuehrbar). Je Mandant (Datenbank) einmal.
alter table public.aufgaben add column if not exists erledigt_notiz text;
