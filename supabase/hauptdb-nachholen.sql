-- SCAFFOLD OS – Hauptdatenbank nachziehen (Phasen 185, 186, 191, 223, 232, 237, statiker)
-- Alle Teile sind idempotent (mehrfach ausfuehrbar). Reihenfolge nicht aendern: statiker laeuft zuletzt.
-- In phase-statiker ist Schritt 1 (profiles_role_check) bewusst weggelassen, damit die Rolle tagesplan erhalten bleibt.
-- Danach: kunden-nachholen-kontrolle.sql im selben Projekt laufen lassen, erwartet keine Zeilen.

-- ============================================================
-- phase-185-rwe-preisliste.sql
-- ============================================================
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

-- ============================================================
-- phase-186-rwe-termine.sql
-- ============================================================
-- Phase 186: RWE-Terminplan (Termine aus der Excel-Datei, Prüfliste für Änderungen). Rein additiv, mehrfaches Ausführen ist unschädlich.
-- Voraussetzung: Phase 184 (RWE-Modul). Betrifft nur Instanzen, in denen das RWE-Modul freigeschaltet ist.

create table if not exists public.rwe_termine (
  id uuid primary key default gen_random_uuid(),
  lfd_nr integer not null unique,
  aufbau_start date,
  aufbau_ende date,
  nutzerfreigabe date,
  tage numeric(6,2),
  kraftwerk text,
  massnahme text,
  leistungsnr text,
  bezeichnung text,
  geruest_id text,
  bemerkung text,
  status text check (status is null or status in ('puenktlich', 'von_rwe_verschoben', 'vom_geruestbauer_verschoben')),
  verspaetungsgrund text,
  ist_tage numeric(6,2),
  einsatz_id uuid references public.rwe_einsaetze(id) on delete set null,
  stand date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists rwe_termine_start_idx on public.rwe_termine (aufbau_start);

-- Änderungen aus einem neu eingespielten Terminplan, die erst nach Prüfung in den eigenen Kalender übernommen werden.
create table if not exists public.rwe_termin_pruefungen (
  id uuid primary key default gen_random_uuid(),
  lfd_nr integer not null,
  art text not null check (art in ('neu', 'geaendert', 'entfallen')),
  felder text[] not null default '{}',
  alt jsonb,
  neu jsonb,
  markiert boolean not null default false,
  fingerabdruck text not null,
  status text not null default 'offen' check (status in ('offen', 'uebernommen', 'abgelehnt')),
  stand date,
  created_at timestamptz not null default now(),
  entschieden_am timestamptz
);

create index if not exists rwe_termin_pruefungen_status_idx on public.rwe_termin_pruefungen (status, lfd_nr);

alter table public.rwe_termine enable row level security;
alter table public.rwe_termin_pruefungen enable row level security;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-186-rwe-termine', 'RWE-Modul: Terminplan, Kalender, Prüfliste für Änderungen')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: erwartet 0 Termine und 0 Prüfungen (vor dem ersten Einspielen)
select (select count(*) from public.rwe_termine) as termine, (select count(*) from public.rwe_termin_pruefungen) as pruefungen;

-- ============================================================
-- phase-191-rwe-gutschrift.sql
-- ============================================================
-- Phase 191: RWE – Gutschrift von RWE (Gutschriftsverfahren) am Einsatz. Rein additiv, mehrfaches Ausführen ist unschädlich.
-- NUR in der Datenbank des jeweiligen Kunden ausführen (Spanier & Bichler: Projekt scaffold-os-spanier-bichler).

alter table public.rwe_einsaetze add column if not exists gutschrift_nr text;
alter table public.rwe_einsaetze add column if not exists gutschrift_datum date;
alter table public.rwe_einsaetze add column if not exists gutschrift_netto numeric(12,2);
alter table public.rwe_einsaetze add column if not exists gutschrift_brutto numeric(12,2);
alter table public.rwe_einsaetze add column if not exists gutschrift_skonto_prozent numeric(5,2);
alter table public.rwe_einsaetze add column if not exists gutschrift_skonto_bis date;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-191-rwe-gutschrift', 'RWE: Gutschrift (Nummer, Datum, Netto, Brutto, Skonto) am Einsatz')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- ============================================================
-- phase-223-anmeldeschutz.sql
-- ============================================================
-- ============================================================
-- SCAFFOLD OS – Phase 223: Anmeldeschutz und Änderungsprotokoll
--
-- 1. anmeldeprotokoll: wer hat sich wann angemeldet, mit welchem
--    Ergebnis (erfolg, fehler, gesperrt). Grundlage für die Sperre
--    nach mehreren Fehlversuchen (/api/auth/anmelden).
--    Die E-Mail-Adresse wird nur als Hash gespeichert.
-- 2. aenderungsprotokoll: wer hat wann welchen wichtigen Datensatz
--    angelegt, geändert oder gelöscht. Gespeichert werden NUR die
--    Namen der geänderten Felder, keine Inhalte.
--
-- Beides ist nur für Admins lesbar. Geschrieben wird das
-- Anmeldeprotokoll vom Server (Service-Schlüssel), das
-- Änderungsprotokoll von Datenbank-Triggern.
-- Mehrfach ausführbar. Löscht und verändert keine bestehenden Daten.
-- ============================================================

create table if not exists public.anmeldeprotokoll (
  id          bigserial primary key,
  zeit        timestamptz not null default now(),
  user_id     uuid,
  email_hash  text,
  ereignis    text not null check (ereignis in ('erfolg', 'fehler', 'gesperrt')),
  ip          text,
  user_agent  text
);

create index if not exists anmeldeprotokoll_email_zeit_idx on public.anmeldeprotokoll (email_hash, zeit desc);
create index if not exists anmeldeprotokoll_ip_zeit_idx    on public.anmeldeprotokoll (ip, zeit desc);

alter table public.anmeldeprotokoll enable row level security;

drop policy if exists anmeldeprotokoll_admin_lesen on public.anmeldeprotokoll;
create policy anmeldeprotokoll_admin_lesen on public.anmeldeprotokoll
  for select using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));

create table if not exists public.aenderungsprotokoll (
  id           bigserial primary key,
  zeit         timestamptz not null default now(),
  user_id      uuid default auth.uid(),
  tabelle      text not null,
  aktion       text not null check (aktion in ('angelegt', 'geaendert', 'geloescht')),
  datensatz_id text,
  felder       text[]
);

create index if not exists aenderungsprotokoll_tabelle_zeit_idx on public.aenderungsprotokoll (tabelle, zeit desc);
create index if not exists aenderungsprotokoll_datensatz_idx    on public.aenderungsprotokoll (datensatz_id);

alter table public.aenderungsprotokoll enable row level security;

drop policy if exists aenderungsprotokoll_admin_lesen on public.aenderungsprotokoll;
create policy aenderungsprotokoll_admin_lesen on public.aenderungsprotokoll
  for select using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));

-- Trigger-Funktion: darf das eigentliche Speichern nie verhindern.
create or replace function public.protokolliere_aenderung()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  neu_json  jsonb;
  alt_json  jsonb;
  geaendert text[];
  satz_id   text;
begin
  begin
    if tg_op = 'INSERT' then
      neu_json := to_jsonb(new);
      insert into public.aenderungsprotokoll (tabelle, aktion, datensatz_id)
        values (tg_table_name, 'angelegt', neu_json ->> 'id');
      return new;
    elsif tg_op = 'UPDATE' then
      neu_json := to_jsonb(new);
      alt_json := to_jsonb(old);
      select coalesce(array_agg(k order by k), '{}')
        into geaendert
        from jsonb_object_keys(neu_json) as k
        where neu_json -> k is distinct from alt_json -> k
          and k not in ('updated_at', 'geaendert_am');
      if array_length(geaendert, 1) is not null then
        insert into public.aenderungsprotokoll (tabelle, aktion, datensatz_id, felder)
          values (tg_table_name, 'geaendert', neu_json ->> 'id', geaendert);
      end if;
      return new;
    elsif tg_op = 'DELETE' then
      alt_json := to_jsonb(old);
      insert into public.aenderungsprotokoll (tabelle, aktion, datensatz_id)
        values (tg_table_name, 'geloescht', alt_json ->> 'id');
      return old;
    end if;
  exception when others then
    -- Protokoll darf nie das Speichern blockieren.
    null;
  end;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

-- Trigger auf die wichtigen Tabellen (nur wenn die Tabelle existiert).
do $$
declare
  t text;
begin
  foreach t in array array['customers', 'invoices', 'profiles', 'projects', 'employees'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists protokoll_%1$s on public.%1$I', t);
      execute format(
        'create trigger protokoll_%1$s after insert or update or delete on public.%1$I for each row execute function public.protokolliere_aenderung()',
        t
      );
    end if;
  end loop;
end $$;

-- Kontrollabfrage (muss 2 liefern):
--   select count(*) from information_schema.tables
--   where table_schema = 'public' and table_name in ('anmeldeprotokoll', 'aenderungsprotokoll');

-- ============================================================
-- phase-232-telefon.sql
-- ============================================================
-- ============================================================
-- Phase 232: Telefon (AI PHONE) – Anrufe und Telefon-Einstellungen.
-- Rein additiv, mehrfach ausführbar. Zugriff nur über die API (Service-Rolle); RLS an, keine Richtlinien.
-- In Master UND jeder Kunden-Instanz einmal im Supabase SQL-Editor ausführen.
-- ============================================================
create table if not exists public.telefon_anrufe (
  id uuid primary key default gen_random_uuid(),
  extern_id text not null unique,
  begonnen_am timestamptz not null default now(),
  dauer_sek integer,
  nummer text,
  anrufer_name text,
  firma text,
  anliegen text not null default 'sonstiges' check (anliegen in ('anfrage','rueckruf','baustelle','lieferant','mitarbeiter','sonstiges')),
  dringlichkeit text not null default 'normal' check (dringlichkeit in ('normal','dringend','notfall')),
  zusammenfassung text,
  baustelle_adresse text,
  wunschtermin text,
  status text not null default 'zu_pruefen' check (status in ('offen','zu_pruefen','erledigt')),
  zuordnung text not null default 'unbekannt' check (zuordnung in ('kunde','neu','mehrere','aehnlich','unbekannt','ohne_nummer')),
  customer_id uuid references public.customers(id) on delete set null,
  kontakt_id uuid,
  project_id uuid references public.projects(id) on delete set null,
  anfrage_id uuid,
  aufgabe_id uuid,
  notiz_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists telefon_anrufe_zeit_idx on public.telefon_anrufe (begonnen_am desc);
create index if not exists telefon_anrufe_customer_idx on public.telefon_anrufe (customer_id);
alter table public.telefon_anrufe enable row level security;

create table if not exists public.telefon_einstellungen (
  id boolean primary key default true check (id),
  rueckruf_an uuid,
  updated_at timestamptz not null default now()
);
alter table public.telefon_einstellungen enable row level security;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-232-telefon', 'Telefon: Anrufe und Einstellungen')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: muss 2 Zeilen liefern
select t as tabelle from (values ('telefon_anrufe'), ('telefon_einstellungen')) v(t) where to_regclass('public.' || t) is not null;

-- ============================================================
-- phase-237-kostensaetze.sql
-- ============================================================
-- Paket AT: Kostensätze für den Deckungsbeitrag (Lohnnebenkosten %, Fahrzeug €/Std., Gemeinkosten %)
-- Werte trägt der Betrieb selbst ein (Kunde → Reiter „Deckungsbeitrag“); ohne Eintrag gilt überall 0.
-- Auf BEIDEN Datenbanken ausführen (scaffold-os und spanier-bichler). Gefahrlos mehrfach ausführbar.
alter table company_settings add column if not exists kostensaetze jsonb;
notify pgrst, 'reload schema';

-- ============================================================
-- phase-statiker.sql
-- ============================================================
-- ============================================================
-- SCAFFOLD OS – Statiker-Rolle (externe Ingenieurbüros)
--
-- Im Supabase SQL Editor ausführen (einmal). Kann gefahrlos wiederholt
-- werden. Es wird nichts gelöscht, außer dass die Rollen-Prüfung der
-- Tabelle "profiles" durch eine Version ersetzt wird, die zusätzlich
-- die Rolle "statiker" erlaubt.
--
-- Was das SQL macht:
--  1) Rolle "statiker" in der Rollen-Prüfung von profiles erlauben
--  2) Tabelle project_statiker: welcher Statiker darf welches Projekt sehen
--  3) Hilfsfunktion is_statiker() (liest das Flag aus dem Login-Token)
--  4) Für ALLE Tabellen mit aktivem Zeilenschutz (RLS): eine zusätzliche
--     "restriktive" Regel, die Statiker-Logins den direkten Datenbank-
--     Zugriff aus dem Browser verbietet. Normale Logins bleiben unberührt.
--     Auf "profiles" darf ein Statiker nur die eigene Zeile lesen.
--
-- Wichtig: Die App sperrt Statiker zusätzlich selbst (proxy.ts). Die
-- Regeln hier sind die zweite Sicherung, falls jemand die Datenbank
-- direkt mit dem öffentlichen Schlüssel anspricht.
-- ============================================================

-- 1) (weggelassen: profiles_role_check bleibt unveraendert, damit tagesplan erlaubt bleibt)

-- 2) Freigaben: Statiker <-> Projekt ------------------------------------
CREATE TABLE IF NOT EXISTS public.project_statiker (
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  PRIMARY KEY (project_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_project_statiker_user ON public.project_statiker (user_id);
ALTER TABLE public.project_statiker ENABLE ROW LEVEL SECURITY;
-- Bewusst KEINE Regel für normale Logins: nur der Server (Service-Schlüssel) liest/schreibt hier.
COMMENT ON TABLE public.project_statiker IS 'Freigabe: welcher Statiker-Login darf welches CAD-Projekt (nur lesend, ohne Preise) sehen.';

-- 3) Hilfsfunktion ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_statiker()
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE((auth.jwt() -> 'app_metadata' ->> 'statiker')::boolean, false)
$$;

-- 4) Direkten Datenbank-Zugriff für Statiker sperren -------------------
DO $$
DECLARE
  t record;
BEGIN
  FOR t IN
    SELECT c.relname AS tabelle
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
      AND c.relrowsecurity
      AND c.relname NOT IN ('profiles', 'project_statiker')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS no_statiker ON public.%I', t.tabelle);
    EXECUTE format(
      'CREATE POLICY no_statiker ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (NOT public.is_statiker()) WITH CHECK (NOT public.is_statiker())',
      t.tabelle
    );
  END LOOP;
END $$;

-- profiles: Statiker darf nur die eigene Zeile lesen (die App braucht das beim Login)
DROP POLICY IF EXISTS no_statiker ON public.profiles;
CREATE POLICY no_statiker ON public.profiles AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT public.is_statiker() OR id = auth.uid())
  WITH CHECK (NOT public.is_statiker());

-- Dateispeicher (Fotos, Dokumente): gleiche Sperre. Falls die Datenbank das
-- Ändern dieser Tabelle nicht erlaubt, läuft der Rest trotzdem durch.
DO $$
BEGIN
  EXECUTE 'DROP POLICY IF EXISTS no_statiker ON storage.objects';
  EXECUTE 'CREATE POLICY no_statiker ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated USING (NOT public.is_statiker()) WITH CHECK (NOT public.is_statiker())';
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'storage.objects konnte nicht angepasst werden: %', SQLERRM;
END $$;

-- Hinweis: Tabellen, die NACH diesem Lauf neu angelegt werden, bekommen die
-- Sperre nicht automatisch. Dann dieses SQL einfach noch einmal ausführen.

select 'Hauptdatenbank nachgezogen - jetzt Kontrolle laufen lassen' as hinweis;
