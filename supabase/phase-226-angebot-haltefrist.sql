-- ============================================================
-- Phase 226: Angebotshaltefrist und eigene Absagegründe im Firmenprofil.
-- • angebot_haltefrist_tage:  Standard „Gültig bis“ = Angebotsdatum + Tage (leer = 30 wie bisher)
-- • angebot_erinnerung_tage:  Erinnerungs-Aufgabe so viele Tage vor Ablauf (leer = 5, 0 = keine)
-- • absagegruende:            eigene Gründe des Betriebs für „nicht beauftragt“ (JSON-Liste von Texten)
-- Je Angebot steht „Gültig bis“ in projects.data.angebotGueltigBis (keine neue Spalte nötig).
-- Rein additiv, mehrfach ausführbar. In Master UND jeder Kunden-Instanz einmal im Supabase SQL-Editor ausführen.
-- ============================================================
alter table public.company_settings add column if not exists angebot_haltefrist_tage integer;
alter table public.company_settings add column if not exists angebot_erinnerung_tage integer;
alter table public.company_settings add column if not exists absagegruende jsonb;
notify pgrst, 'reload schema';
-- Kontrolle: muss 3 liefern
select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'company_settings'
  and column_name in ('angebot_haltefrist_tage', 'angebot_erinnerung_tage', 'absagegruende');
