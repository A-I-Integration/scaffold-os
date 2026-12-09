-- Phase 167: Zahlungsbedingungen zentral im Firmenprofil. Rein additiv.
--
-- Zwei Felder:
--   default_zahlungsziel_tage  – vorbelegt bei neuen Rechnungen (Fälligkeit = Rechnungsdatum + Tage)
--   default_zahlungstext       – freier Text für PDFs. Platzhalter:
--                                  {faelligkeit}        – Zieldatum, z. B. 23.12.2026
--                                  {rechnungsnummer}    – Belegnummer
--                                  {betrag}             – Rechnungsbetrag mit Einheit
--                                  {skonto_prozent}     – Prozentwert, wenn befüllt
--                                  {skonto_tage}        – Skonto-Frist in Tagen
-- Beide sind optional. Ist der Text leer, bleibt der bisherige Satz („Bitte überweisen Sie den Rechnungsbetrag bis zum …")

alter table public.company_settings add column if not exists default_zahlungsziel_tage integer default 14 check (default_zahlungsziel_tage between 0 and 120);
alter table public.company_settings add column if not exists default_zahlungstext text;
alter table public.company_settings add column if not exists default_skonto_prozent numeric(5,2) default 0 check (default_skonto_prozent between 0 and 20);
alter table public.company_settings add column if not exists default_skonto_tage integer default 0 check (default_skonto_tage between 0 and 60);

insert into public.schema_migrationen (name, bemerkung)
values ('phase-167-zahlungsbedingungen', 'Zahlungsbedingungen zentral im Firmenprofil (company_settings)')
on conflict (name) do nothing;
