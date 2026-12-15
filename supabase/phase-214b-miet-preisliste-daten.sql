-- ============================================================
-- SCAFFOLD OS – Preislisten-Daten Fahrgerüste Miete (aus der Preisliste „Fahrgerüst Miet- und Verkaufsstation“)
-- Nur für den Mandanten, dessen Preisliste das ist. Setzt phase-214 voraus. Wiederholbar (vorhandene Einträge bleiben unverändert).
-- Tagesmietpreise netto (zzgl. 19 % MwSt.), Staffel: ab 1 / 5 / 15 / 30 Miettage. Anlieferung ab 71 km auf Anfrage (kein Eintrag).
-- Die Werte stammen aus einem Scan; bitte einmal gegen die Preisliste prüfen (Menü Mietpreisliste in der Materialvermietung).
-- ============================================================
insert into public.miet_preisliste (art, gruppe, bezeichnung, staffel, sortierung) values
  ('geruest', 'ZIFA P2', 'max. 0,90 m', '[{"ab": 1, "preis": 24.37}, {"ab": 5, "preis": 16.64}, {"ab": 15, "preis": 12.48}, {"ab": 30, "preis": 10.28}]'::jsonb, 100),
  ('geruest', 'ZIFA P2', 'max. 1,61 m', '[{"ab": 1, "preis": 28.57}, {"ab": 5, "preis": 23.36}, {"ab": 15, "preis": 17.52}, {"ab": 30, "preis": 14.02}]'::jsonb, 101),
  ('geruest', 'ZIFA P2', 'max. 2,76 m', '[{"ab": 1, "preis": 32.77}, {"ab": 5, "preis": 26.72}, {"ab": 15, "preis": 20.04}, {"ab": 30, "preis": 16.03}]'::jsonb, 102),
  ('geruest', 'ZIFA P2', 'max. 3,76 m', '[{"ab": 1, "preis": 36.97}, {"ab": 5, "preis": 30.08}, {"ab": 15, "preis": 22.56}, {"ab": 30, "preis": 18.09}]'::jsonb, 103),
  ('geruest', 'ZIFA P2', 'max. 4,76 m', '[{"ab": 1, "preis": 41.18}, {"ab": 5, "preis": 33.45}, {"ab": 15, "preis": 25.08}, {"ab": 30, "preis": 20.07}]'::jsonb, 104),
  ('geruest', 'ZIFA P2', 'max. 5,76 m', '[{"ab": 1, "preis": 45.38}, {"ab": 5, "preis": 36.61}, {"ab": 15, "preis": 27.61}, {"ab": 30, "preis": 22.08}]'::jsonb, 105),
  ('geruest', 'Uni Standard P2', 'max. 4,35 m', '[{"ab": 1, "preis": 49.58}, {"ab": 5, "preis": 36.81}, {"ab": 15, "preis": 27.61}, {"ab": 30, "preis": 22.08}]'::jsonb, 200),
  ('geruest', 'Uni Standard P2', 'max. 5,35 m', '[{"ab": 1, "preis": 53.78}, {"ab": 5, "preis": 40.17}, {"ab": 15, "preis": 30.13}, {"ab": 30, "preis": 24.1}]'::jsonb, 201),
  ('geruest', 'Uni Standard P2', 'max. 6,35 m', '[{"ab": 1, "preis": 57.98}, {"ab": 5, "preis": 43.53}, {"ab": 15, "preis": 32.65}, {"ab": 30, "preis": 26.12}]'::jsonb, 202),
  ('geruest', 'Uni Standard P2', 'max. 7,38 m', '[{"ab": 1, "preis": 62.18}, {"ab": 5, "preis": 46.89}, {"ab": 15, "preis": 35.17}, {"ab": 30, "preis": 28.13}]'::jsonb, 203),
  ('geruest', 'Uni Standard P2', 'max. 8,38 m', '[{"ab": 1, "preis": 66.39}, {"ab": 5, "preis": 50.25}, {"ab": 15, "preis": 37.69}, {"ab": 30, "preis": 30.15}]'::jsonb, 204),
  ('geruest', 'Uni Standard P2', 'Treppenhaus Kit', '[{"ab": 1, "preis": 66.39}, {"ab": 5, "preis": 50.25}, {"ab": 15, "preis": 37.69}, {"ab": 30, "preis": 30.15}]'::jsonb, 205),
  ('geruest', 'Uni Breit P2', 'max. 4,35 m', '[{"ab": 1, "preis": 62.08}, {"ab": 5, "preis": 51.81}, {"ab": 15, "preis": 42.61}, {"ab": 30, "preis": 39.95}]'::jsonb, 300),
  ('geruest', 'Uni Breit P2', 'max. 5,35 m', '[{"ab": 1, "preis": 68.78}, {"ab": 5, "preis": 55.17}, {"ab": 15, "preis": 45.13}, {"ab": 30, "preis": 38.63}]'::jsonb, 301),
  ('geruest', 'Uni Breit P2', 'max. 6,35 m', '[{"ab": 1, "preis": 72.98}, {"ab": 5, "preis": 58.53}, {"ab": 15, "preis": 47.65}, {"ab": 30, "preis": 40.16}]'::jsonb, 302),
  ('geruest', 'Uni Breit P2', 'max. 7,38 m', '[{"ab": 1, "preis": 77.18}, {"ab": 5, "preis": 61.89}, {"ab": 15, "preis": 50.17}, {"ab": 30, "preis": 43.13}]'::jsonb, 303),
  ('geruest', 'Uni Breit P2', 'max. 8,38 m', '[{"ab": 1, "preis": 81.39}, {"ab": 5, "preis": 65.25}, {"ab": 15, "preis": 52.69}, {"ab": 30, "preis": 45.15}]'::jsonb, 304),
  ('geruest', 'SoloTower', 'max. 2,15 m', '[{"ab": 1, "preis": 25.98}, {"ab": 5, "preis": 19.98}, {"ab": 15, "preis": 14.98}, {"ab": 30, "preis": 10.05}]'::jsonb, 400),
  ('geruest', 'SoloTower', 'max. 3,15 m', '[{"ab": 1, "preis": 29.87}, {"ab": 5, "preis": 22.98}, {"ab": 15, "preis": 17.23}, {"ab": 30, "preis": 11.55}]'::jsonb, 401),
  ('geruest', 'SoloTower', 'max. 4,15 m', '[{"ab": 1, "preis": 34.35}, {"ab": 5, "preis": 26.42}, {"ab": 15, "preis": 20.81}, {"ab": 30, "preis": 13.29}]'::jsonb, 402),
  ('geruest', 'SoloTower', 'Treppenhaus Kit', '[{"ab": 1, "preis": 66.39}, {"ab": 5, "preis": 50.25}, {"ab": 15, "preis": 37.69}, {"ab": 30, "preis": 30.15}]'::jsonb, 403),
  ('anlieferung', 'Anlieferung', 'bis 10 km', '[{"ab": 1, "preis": 57.98}]'::jsonb, 500),
  ('anlieferung', 'Anlieferung', 'bis 30 km', '[{"ab": 1, "preis": 100.0}]'::jsonb, 501),
  ('anlieferung', 'Anlieferung', 'bis 50 km', '[{"ab": 1, "preis": 116.81}]'::jsonb, 502),
  ('anlieferung', 'Anlieferung', 'bis 70 km', '[{"ab": 1, "preis": 142.02}]'::jsonb, 503)
on conflict (art, gruppe, bezeichnung) do nothing;

notify pgrst, 'reload schema';
