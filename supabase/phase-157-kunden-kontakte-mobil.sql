-- ============================================================
-- Phase 157: Ansprechpartner mit Mobilnummer, Anrede und Notiz
-- Rein additiv. In Master UND jeder Kunden-Instanz einmal im
-- Supabase SQL Editor ausfuehren.
-- ============================================================
ALTER TABLE public.customer_contacts ADD COLUMN IF NOT EXISTS mobil text;
ALTER TABLE public.customer_contacts ADD COLUMN IF NOT EXISTS anrede text;
ALTER TABLE public.customer_contacts ADD COLUMN IF NOT EXISTS notiz text;
