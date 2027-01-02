-- SCAFFOLD OS – Datenbank Spanier & Bichler nachziehen (Phasen 216, 223, 232, 236, 237, statiker)
-- Alle Teile sind additiv und mehrfach ausfuehrbar. Reihenfolge nicht aendern: statiker laeuft zuletzt.
-- In phase-statiker ist Schritt 1 (profiles_role_check) bewusst weggelassen; die Rollenpruefung bleibt unveraendert.
-- Phase 216 ersetzt die Pruefregel dispo_sperre_ziel (drop + add); sie wird gegen die vorhandenen Zeilen geprueft.
-- Danach: kunden-nachholen-kontrolle.sql im selben Projekt laufen lassen, erwartet keine Zeilen.

-- ============================================================
-- phase-216-termin-modus.sql
-- ============================================================
-- ============================================================
-- Phase 216: Prüf-/Werkstatttermine: "Fahrzeug abstellen und später abholen" oder "Fahrer wartet vor Ort".
-- Rein additiv und wiederholbar. In jeder Instanz (Master und Kunden) einmal im Supabase SQL Editor ausführen.
-- Voraussetzung: phase-188 (Termine) und phase-150 (Disposition) sind eingespielt.
-- ============================================================
alter table public.fahrzeug_fristen add column if not exists termin_modus text;
alter table public.fahrzeug_fristen add column if not exists termin_wartezeit_min integer;
alter table public.fahrzeug_fristen add column if not exists termin_abholung date;
alter table public.fahrzeug_fristen add column if not exists termin_fahrer_sperre_id uuid;

-- Sperren in der Disposition: auch für Mitarbeiter und mit optionalem Zeitfenster
alter table public.dispo_sperren add column if not exists employee_id uuid references public.employees(id) on delete cascade;
alter table public.dispo_sperren add column if not exists von_zeit text;
alter table public.dispo_sperren add column if not exists bis_zeit text;
alter table public.dispo_sperren drop constraint if exists dispo_sperre_ziel;
alter table public.dispo_sperren add constraint dispo_sperre_ziel check (vehicle_id is not null or geraet is not null or employee_id is not null);

insert into public.schema_migrationen (name, bemerkung)
values ('phase-216-termin-modus', 'Termine: Fahrzeug abstellen bis Abholung oder Fahrer wartet; Mitarbeiter-Sperren mit Zeitfenster in der Disposition')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: erwartet 4 + 3 = 7 Zeilen
select column_name from information_schema.columns
where table_schema = 'public' and (
  (table_name = 'fahrzeug_fristen' and column_name in ('termin_modus','termin_wartezeit_min','termin_abholung','termin_fahrer_sperre_id'))
  or (table_name = 'dispo_sperren' and column_name in ('employee_id','von_zeit','bis_zeit')));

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
-- phase-236-vermietung-ab-nummer.sql
-- ============================================================
-- Paket BS: Materialvermietung – Auftragsbestätigung mit Mietbedingungen
-- Die Nummer der Auftragsbestätigung wird einmal je Vermietung vergeben und hier gespeichert.
-- Auf BEIDEN Datenbanken ausführen (scaffold-os und spanier-bichler). Gefahrlos mehrfach ausführbar.
alter table material_rentals add column if not exists ab_nummer text;
notify pgrst, 'reload schema';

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

-- 1) (weggelassen: profiles_role_check bleibt unveraendert)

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

select 'Datenbank nachgezogen - jetzt Kontrolle laufen lassen' as hinweis;
