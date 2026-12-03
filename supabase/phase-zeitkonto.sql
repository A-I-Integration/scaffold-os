-- Arbeitszeitkonto je Mitarbeiter: Plus/Minusstunden nur ab diesem Datum (leer = kein Konto)
alter table employees add column if not exists zeitkonto_ab date;
