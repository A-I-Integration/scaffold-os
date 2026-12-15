-- Phase 208: Portal-Zugangslink mit eigenem Ansprechpartner (z. B. ein Link je Bauleiter des Kunden)
-- Einmalig im Supabase Dashboard -> SQL Editor ausfuehren (idempotent, mehrfach ausfuehrbar). Je Mandant (Datenbank) einmal.
-- Name, E-Mail und Telefon vom Link ersetzen im Portal-Formular die Angaben aus den Kundenstammdaten.
-- Die Bestaetigung mit der Referenznummer geht an die E-Mail-Adresse, die im Formular steht.
alter table public.anfrage_zugaenge add column if not exists ansprechpartner text;
alter table public.anfrage_zugaenge add column if not exists ansprechpartner_email text;
alter table public.anfrage_zugaenge add column if not exists ansprechpartner_telefon text;
