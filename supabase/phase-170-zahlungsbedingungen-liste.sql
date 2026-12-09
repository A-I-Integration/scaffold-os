-- Phase 170: mehrere eigene Zahlungsbedingungen. Rein additiv.
--
-- company_settings.zahlungsbedingungen: Liste [{ id, name, zielTage, skontoProzent, skontoTage, text, standard }].
-- Genau eine Bedingung ist der Standard; ihre Werte stehen zusätzlich weiter in den Feldern aus Phase 167.
-- customers.zahlungsbedingung_id: dem Kunden zugeordnete Bedingung (leer = Standard). Neue Rechnungen des Kunden
-- übernehmen Zahlungsziel und Zahlungstext dieser Bedingung.

alter table public.company_settings add column if not exists zahlungsbedingungen jsonb;
alter table public.customers add column if not exists zahlungsbedingung_id text;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-170-zahlungsbedingungen-liste', 'Mehrere Zahlungsbedingungen (company_settings.zahlungsbedingungen) und Zuordnung am Kunden')
on conflict (name) do nothing;
