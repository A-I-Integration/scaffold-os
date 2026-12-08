-- ============================================================
-- Phase 161: Unternehmensdokumente – Haekchen "Mindestlohn bestaetigt" (Bescheinigung Lohnbuero)
-- Rein additiv. In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausfuehren (nach phase-160).
-- ============================================================
alter table firmen_dokumente add column if not exists mindestlohn_bestaetigt boolean;
