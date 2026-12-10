-- Phase 185: RWE-Modul Paket 2: iSES-Nummer je Leistung, weitere Felder der Anforderung, Rahmenpreisliste (45 Positionen).
-- Rein additiv, mehrfaches Ausführen ist unschädlich. Voraussetzung: phase-184.

alter table public.rwe_leistungen add column if not exists ises_nr text;
alter table public.rwe_einsatz_positionen add column if not exists ises_nr text;
alter table public.rwe_einsaetze add column if not exists scaffeye text;
alter table public.rwe_einsaetze add column if not exists sachkonto text;
alter table public.rwe_einsaetze add column if not exists geruestart text;
alter table public.rwe_einsaetze add column if not exists lastklasse text;
alter table public.rwe_einsaetze add column if not exists angefordert_durch text;
alter table public.rwe_einsaetze add column if not exists angefordert_am date;

-- Die zwei Startwerte aus phase-184 tragen die iSES-Nummer als Leistungsnummer; sie bekommen die Nummer der Rahmenpreisliste, die iSES-Nummer wird separat geführt.
update public.rwe_leistungen set ises_nr = leistungsnr, leistungsnr = '8451000' where leistungsnr = '3108451000' and not exists (select 1 from public.rwe_leistungen where leistungsnr = '8451000');
update public.rwe_leistungen set ises_nr = leistungsnr, leistungsnr = '8451058' where leistungsnr = '3108451058' and not exists (select 1 from public.rwe_leistungen where leistungsnr = '8451058');

insert into public.rwe_leistungen (leistungsnr, leistungstext, einheit, einzelpreis, art, ises_nr) values
  ('21151892', 'Gerüste <= 15 cbm', 'ST', 2152.75, 'sonstige', null),
  ('21151893', 'Gerüste > 15 cbm <= 25 cbm', 'ST', 2479.75, 'sonstige', null),
  ('21151894', 'Gerüste > 25 cbm <= 50 cbm', 'ST', 3659.50, 'sonstige', null),
  ('21151895', 'Gerüste > 50 cbm <= 75 cbm', 'ST', 4497.00, 'sonstige', null),
  ('21152066', 'Gerüste > 75 cbm <= 100 cbm', 'ST', 5411.00, 'sonstige', null),
  ('21054758', 'Stahlrohr', 'M', 2.00, 'sonstige', null),
  ('21054759', 'Arbeits- o. Schutzbelag Holz', 'M2', 27.08, 'sonstige', null),
  ('21054760', 'Arbeits- o. Schutzbelag Alu/St', 'M2', 47.40, 'sonstige', null),
  ('21054761', 'Seitenschutz', 'M', 29.21, 'sonstige', null),
  ('21054762', 'Leiter incl. Handlauf o. Umweh', 'M', 105.94, 'sonstige', null),
  ('21054763', 'Etagenleiter zum Einhängen/Klappleiter', 'M', 11.71, 'sonstige', null),
  ('21054764', 'Gitterträger h =250- 450 mm Stahl-o.Alu', 'M', 65.00, 'sonstige', null),
  ('21054765', 'Fahrrollen', 'ST', 19.30, 'sonstige', null),
  ('21054766', 'Absperrung 1 m h. (Schutzgel.)', 'M', 31.33, 'sonstige', null),
  ('21152079', 'Separate Bohlenlage', 'M2', 41.09, 'sonstige', null),
  ('21152080', 'Gest. Planen (B1) einschl. An-/Abn.', 'M2', 7.90, 'sonstige', null),
  ('21152081', 'Verlegen gestellt. Glasgewebe', 'M2', 2.50, 'sonstige', null),
  ('21152082', 'Vertikalrahmengerüst b = 700-1000mm', 'M2', 12.48, 'sonstige', null),
  ('21166606', 'Gest. Schutznetze einschl. An-/Abn.', 'M2', 4.94, 'sonstige', null),
  ('21166607', 'Gest. Planen (Delta) einschl. An-/Abn.', 'M2', 3.25, 'sonstige', null),
  ('21152226', 'Wetterschutzdach - Kassettendach', 'M2', 65.00, 'sonstige', null),
  ('21166766', 'Gerüst Leitschaufellager aussen erst.', 'PAU', 1798.50, 'sonstige', null),
  ('21166608', 'Gerüst Leitschaufellager innen erst.', 'PAU', 1971.36, 'sonstige', null),
  ('21166609', 'Gerüst Laufrad erstellen', 'PAU', 3362.65, 'sonstige', null),
  ('21166610', 'Gerüst Korro Unter/Oberwa.mauerring erst', 'PAU', 2960.00, 'sonstige', null),
  ('21166611', 'Gerüst Korro Turbinengehäuse erstellen', 'PAU', 12960.00, 'sonstige', null),
  ('21166612', 'Gerüst Dammbalkenschlitz erstellen.', 'PAU', 2273.30, 'sonstige', null),
  ('21094070', 'Hängegerüst fahrbar erstellen erstellen', 'PAU', 4278.50, 'sonstige', null),
  ('21094071', 'Hängegerüst stationär erstellen', 'PAU', 2806.75, 'sonstige', null),
  ('21094072', 'Montagegerüst, fahrbar erstellen', 'PAU', 1471.50, 'sonstige', null),
  ('21094073', 'Treppenturm-Gerüst erstellen', 'M', 317.19, 'sonstige', null),
  ('21094074', 'Zus. Gerüstlage Hängegerüst erstellen', 'PAU', 488.00, 'sonstige', null),
  ('21094075', 'Gerüst Laufradrückführung demontieren', 'PAU', 4845.05, 'sonstige', null),
  ('21094076', 'Strahlzelt Traufhöhe 200 b. 400cm erst', 'M3', 16.87, 'sonstige', null),
  ('21094077', 'Bohlenlage Dammbalkennische erstellen', 'PAU', 1471.50, 'sonstige', null),
  ('21094078', 'Geländer am Rechenpodium erstellen', 'M', 30.30, 'sonstige', null),
  ('21166613', 'Zusätzlich erforderliche Statik', 'LE', 1500.00, 'sonstige', null),
  ('21136082', 'Beschädigtes Material', 'LE', 1.00, 'sonstige', null),
  ('8451000', 'LV-Mischstundensatz -BW', 'STD', 48.00, 'stunden', '3108451000'),
  ('8451020', 'LV-Mischstundensatz-Nachtzul. -BW', 'STD', 8.72, 'sonstige', null),
  ('8451003', 'LV-Mischstundensatz-Sonntagszul. -BW', 'STD', 21.80, 'sonstige', null),
  ('8451006', 'LV-Mischstundensatz-Feiertagszul. -BW', 'STD', 21.80, 'sonstige', null),
  ('8451007', 'LV-Mischstundensatz-Bes.Feiertage -BW', 'STD', 54.50, 'sonstige', null),
  ('8451058', 'LV-Mischstds.-An/Abreis-P VI -BW', 'ST', 99.00, 'anfahrt', '3108451058'),
  ('8451036', 'LV-Mischstundensatz-Wartezeit Regiel.-BW', 'STD', 48.00, 'sonstige', null)
on conflict (leistungsnr) do nothing;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-185-rwe-preisliste', 'RWE-Modul: iSES-Nummer, Anforderungsfelder, Rahmenpreisliste')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: erwartet 45 Leistungen, zwei davon mit iSES-Nummer
select count(*) as leistungen, count(ises_nr) as mit_ises_nr from public.rwe_leistungen;
