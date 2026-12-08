-- ============================================================
-- Phase 157: Ansprechpartner mit Mobilnummer
-- Rein additiv. In Master UND jeder Kunden-Instanz einmal im
-- Supabase SQL Editor ausfuehren.
-- ============================================================
ALTER TABLE public.customer_contacts ADD COLUMN IF NOT EXISTS mobil text;
