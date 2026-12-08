-- ============================================================
-- Phase 160: Unternehmensdokumente – Mitarbeiterzahl (Bescheinigung Lohnbuero)
-- Rein additiv. In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausfuehren (nach phase-159).
-- ============================================================
alter table firmen_dokumente add column if not exists mitarbeiter_anzahl integer check (mitarbeiter_anzahl is null or (mitarbeiter_anzahl >= 0 and mitarbeiter_anzahl <= 100000));
