-- Phase 187: RWE – iSES-Beleg und Rechnungsentwurf am Einsatz. Rein additiv, mehrfaches Ausführen ist unschädlich.
-- NUR in der Datenbank des jeweiligen Kunden ausführen (Spanier & Bichler: Projekt scaffold-os-spanier-bichler).

alter table public.rwe_einsaetze add column if not exists ises_status text;
alter table public.rwe_einsaetze add column if not exists ises_netto numeric(12,2);
alter table public.rwe_einsaetze add column if not exists rechnungs_entwurf_id uuid;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-187-rwe-ises-rechnung', 'RWE: iSES-Status und Netto sowie Rechnungsentwurf am Einsatz')
on conflict (name) do nothing;

notify pgrst, 'reload schema';
