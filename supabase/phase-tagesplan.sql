-- ============================================================
-- SCAFFOLD OS – Tagesplan-Login (Monitor im Betrieb)
-- Erlaubt die Rolle "tagesplan" im Profil. Der Login selbst wird über das Flag
-- app_metadata.tagesplan erkannt (wird beim Anlegen unter Mitarbeiter → Zugänge gesetzt).
-- Mehrfach ausführbar.
-- ============================================================
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check
  CHECK (role = ANY (ARRAY['admin'::text, 'disponent'::text, 'bauleiter'::text, 'mitarbeiter'::text, 'lager'::text, 'statiker'::text, 'tagesplan'::text]));
