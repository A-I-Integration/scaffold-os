-- ============================================================
-- SCAFFOLD OS – Mail ablegen (Schriftverkehr am Auftrag)
--
-- Mails, die außerhalb der App geschrieben oder empfangen wurden (z. B. Anfrage an einen
-- Nachunternehmer aus Outlook), werden am Auftrag/Projekt abgelegt und stehen im E-Mail-Verlauf.
--
-- ADDITIV: neue Spalten und ein erweiterter Typ-Check. Bestehende Zeilen bleiben unverändert.
-- Je Mandant im Supabase SQL Editor ausführen. Mehrfaches Ausführen ist unschädlich.
-- ============================================================

alter table public.email_log add column if not exists richtung text;      -- 'gesendet' | 'erhalten' (nur bei abgelegten Mails)
alter table public.email_log add column if not exists gegenseite text;     -- Name der Gegenseite, z. B. Nachunternehmer oder Lieferant
alter table public.email_log add column if not exists text_inhalt text;    -- Klartext der Mail (bei abgelegten Mails)

alter table public.email_log drop constraint if exists email_log_type_check;
alter table public.email_log add constraint email_log_type_check
  check (type = any (array['angebot'::text, 'rechnung'::text, 'mahnung'::text, 'frei'::text, 'abgelegt'::text]));

alter table public.email_log drop constraint if exists email_log_richtung_check;
alter table public.email_log add constraint email_log_richtung_check
  check (richtung is null or richtung = any (array['gesendet'::text, 'erhalten'::text]));
