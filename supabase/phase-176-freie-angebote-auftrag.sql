-- ============================================================
-- Phase 176: Freies Angebot – Annahme per Link, Auftragsbestätigung, Übergabe an die Rechnung
-- Rein additiv. In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausfuehren.
-- annahme_token/_ablauf  unerratbarer Link, mit dem der Kunde das Angebot ohne Login ansehen, annehmen oder ablehnen kann
-- angenommen_am/_von     Zeitpunkt und Name bei der Annahme („von Hand“ = im Büro gesetzt)
-- antwort_notiz          Bemerkung des Kunden bei Annahme oder Ablehnung
-- ab_nummer, bestellnummer, ab_erstellt_am   Auftragsbestätigung zum angenommenen Angebot
-- ============================================================
alter table freie_angebote add column if not exists annahme_token text;
alter table freie_angebote add column if not exists annahme_ablauf timestamptz;
alter table freie_angebote add column if not exists angenommen_am timestamptz;
alter table freie_angebote add column if not exists angenommen_von text;
alter table freie_angebote add column if not exists antwort_notiz text;
alter table freie_angebote add column if not exists ab_nummer text;
alter table freie_angebote add column if not exists bestellnummer text;
alter table freie_angebote add column if not exists ab_erstellt_am timestamptz;
create unique index if not exists idx_freie_angebote_token on freie_angebote(annahme_token) where annahme_token is not null;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-176-freie-angebote-auftrag', 'Freies Angebot: Annahme per Link, Auftragsbestätigung, Übergabe an die Rechnung')
on conflict (name) do nothing;
