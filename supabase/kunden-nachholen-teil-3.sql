-- ============================================================
-- SCAFFOLD OS – Kunden-Instanz auf den aktuellen Stand bringen (Teil 3 von 3)
-- Zweck: Eine neue Kunden-Datenbank (angelegt aus supabase/kunden-schema.sql, Stand Dump
-- Anfang Dezember 2026) bekommt hier alle SQL-Phasen, die danach dazukamen (ab phase-153).
-- Ausfuehren: Supabase Dashboard der KUNDEN-Instanz -> SQL Editor -> alles einfuegen -> Run.
-- Reihenfolge: erst Teil 1, dann Teil 2, dann Teil 3.
-- Mehrfach ausfuehrbar (jede Phase prueft vor dem Anlegen; Fehlerfall: einfach nochmal ausfuehren).
-- NICHT in der Hauptdatenbank (scaffoldos.de) oder bei Spanier & Bichler ausfuehren – dort sind die Phasen schon eingespielt.
-- Enthalten in diesem Teil: phase-215-kunden-unterlagen, phase-216-termin-modus, phase-217-terminplan, phase-214-auftrag-termine, phase-218-terminplan-antworten, phase-219-terminplan-privat, phase-220-projekt-bearbeiter, phase-221-kunden-auftraggeberart, phase-222-kunden-stammdaten, phase-223-anmeldeschutz, phase-224-kunden-bonitaet, phase-225-kunden-notizen, phase-226-angebot-haltefrist, phase-227-branchen-zustaendigkeit, phase-228-ki-schalter, phase-229-aenderungsprotokoll-wer, phase-230-ausschreibung-kunde, phase-231-vermietung-beginn-offen, phase-232-telefon, phase-233-vermietung-pruefung, phase-234-freie-angebote-stand-annahme, phase-235-freie-angebote-mietbedingungen, phase-236-vermietung-ab-nummer, phase-237-kostensaetze, phase-238-vermietung-angebotsstand, phase-239-vorkalkulation, phase-anfrage-nachreichen, phase-anfrage-vermittler, phase-mail-ablegen, phase-projekt-abgabe, phase-projekt-anlage, phase-statiker
-- ============================================================

-- ------------------------------------------------------------
-- phase-215-kunden-unterlagen
-- ------------------------------------------------------------
-- ============================================================
-- Phase 215: Unterlagen je Kunde (z. B. Arbeitssicherheits-Vorgaben des Auftraggebers) mit Auswahl,
-- ob Mitarbeiter sie in der Baustellenmappe sehen. Rein additiv und wiederholbar.
-- In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausfuehren.
-- Zugriff nur ueber die API. Die Dateien liegen im PRIVATEN Bucket kunden-unterlagen (Abruf ueber kurzlebige Links).
-- ============================================================
create table if not exists public.kunden_unterlagen (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  bezeichnung text not null,
  file_name text not null,
  storage_path text not null unique,
  groesse_bytes bigint,
  fuer_mitarbeiter boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists kunden_unterlagen_customer_idx on public.kunden_unterlagen (customer_id);
alter table public.kunden_unterlagen enable row level security;

insert into storage.buckets (id, name, public, file_size_limit)
values ('kunden-unterlagen', 'kunden-unterlagen', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-215-kunden-unterlagen', 'Unterlagen je Kunde mit Freigabe fuer Mitarbeiter')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

select 'tabelle kunden_unterlagen' as eintrag where to_regclass('public.kunden_unterlagen') is not null
union all
select 'bucket kunden-unterlagen' where exists (select 1 from storage.buckets where id = 'kunden-unterlagen' and public = false);

-- ------------------------------------------------------------
-- phase-216-termin-modus
-- ------------------------------------------------------------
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

-- ------------------------------------------------------------
-- phase-217-terminplan
-- ------------------------------------------------------------
-- Phase 217: Terminplan (Kalender) – eigene und betriebliche Termine mit Teilnehmern.
-- Je Mandant im Supabase SQL-Editor ausführen. Baustellen und Einsätze werden aus vorhandenen Tabellen gelesen, nichts davon wird geändert.

create table if not exists public.kalender_termine (
  id uuid primary key default gen_random_uuid(),
  titel text not null check (char_length(titel) between 1 and 200),
  beschreibung text check (beschreibung is null or char_length(beschreibung) <= 4000),
  ort text check (ort is null or char_length(ort) <= 200),
  von date not null,
  bis date not null,
  ganztaegig boolean not null default true,
  von_zeit time,
  bis_zeit time,
  art text not null default 'persoenlich' check (art in ('persoenlich', 'betrieblich')),
  project_id uuid references public.projects(id) on delete set null,
  erstellt_von uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint kalender_termine_zeitraum check (bis >= von)
);
create index if not exists kalender_termine_zeitraum_idx on public.kalender_termine (von, bis);
create index if not exists kalender_termine_ersteller_idx on public.kalender_termine (erstellt_von);

create table if not exists public.kalender_teilnehmer (
  termin_id uuid not null references public.kalender_termine(id) on delete cascade,
  user_id uuid not null,
  primary key (termin_id, user_id)
);
create index if not exists kalender_teilnehmer_user_idx on public.kalender_teilnehmer (user_id);

-- Zugriff nur über die API (Dienstschlüssel), nicht direkt aus dem Browser
alter table public.kalender_termine enable row level security;
alter table public.kalender_teilnehmer enable row level security;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-217-terminplan', 'Terminplan: eigene und betriebliche Termine mit Teilnehmern')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: erwartet 2 Zeilen
select table_name from information_schema.tables where table_schema = 'public' and table_name in ('kalender_termine', 'kalender_teilnehmer') order by 1;

-- ------------------------------------------------------------
-- phase-214-auftrag-termine
-- ------------------------------------------------------------
-- Phase 214: Terminplan: Einplanung von Aufträgen (Art, Dauer, Regiearbeit, Subunternehmer) – für die Farben im Kalender.
-- Voraussetzung: phase-217 (Terminplan). Rein additiv. In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausführen.
alter table public.kalender_termine add column if not exists variante text;
alter table public.kalender_termine add column if not exists dauer_wert numeric;
alter table public.kalender_termine add column if not exists dauer_einheit text;
alter table public.kalender_termine add column if not exists regie boolean not null default false;
alter table public.kalender_termine add column if not exists sub_name text;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-214-auftrag-termine', 'Terminplan: Einplanung von Auftraegen mit Variante, Dauer, Regie und Subunternehmer')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- phase-218-terminplan-antworten
-- ------------------------------------------------------------
-- Phase 218: Terminplan – Zusage / Vielleicht / Absage der Eingeladenen. Rein additiv, mehrfaches Ausführen ist unschädlich.
-- Voraussetzung: Phase 217 (Terminplan).

alter table public.kalender_teilnehmer add column if not exists antwort text;
alter table public.kalender_teilnehmer add column if not exists antwort_am timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'kalender_teilnehmer_antwort_check') then
    alter table public.kalender_teilnehmer
      add constraint kalender_teilnehmer_antwort_check check (antwort is null or antwort in ('zugesagt', 'vorbehalt', 'abgesagt'));
  end if;
end $$;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-218-terminplan-antworten', 'Terminplan: Zusage, Vielleicht und Absage der Eingeladenen')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: muss 2 Zeilen liefern (antwort, antwort_am)
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'kalender_teilnehmer' and column_name in ('antwort', 'antwort_am');

-- ------------------------------------------------------------
-- phase-219-terminplan-privat
-- ------------------------------------------------------------
-- Phase 219: Terminplan – private Termine, Gegenvorschlag bei der Antwort. Rein additiv, mehrfaches Ausführen ist unschädlich.
-- Voraussetzung: Phase 217 und 218 (Terminplan, Antworten).

alter table public.kalender_termine add column if not exists privat boolean not null default false;
alter table public.kalender_teilnehmer add column if not exists antwort_text text;

-- Antwort „andere Zeit vorgeschlagen“ zulassen
alter table public.kalender_teilnehmer drop constraint if exists kalender_teilnehmer_antwort_check;
alter table public.kalender_teilnehmer
  add constraint kalender_teilnehmer_antwort_check check (antwort is null or antwort in ('zugesagt', 'vorbehalt', 'abgesagt', 'andere_zeit'));

create index if not exists kalender_teilnehmer_user_idx on public.kalender_teilnehmer (user_id);

insert into public.schema_migrationen (name, bemerkung)
values ('phase-219-terminplan-privat', 'Terminplan: private Termine, andere Zeit vorschlagen, Bemerkung zur Antwort')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: muss 2 Zeilen liefern (privat, antwort_text)
select table_name, column_name from information_schema.columns
where table_schema = 'public' and ((table_name = 'kalender_termine' and column_name = 'privat') or (table_name = 'kalender_teilnehmer' and column_name = 'antwort_text'));

-- ------------------------------------------------------------
-- phase-220-projekt-bearbeiter
-- ------------------------------------------------------------
-- ============================================================
-- Phase 220: Wer hat ein Projekt (eine Anfrage) zuletzt bearbeitet?
-- Zwei Spalten am Projekt. Die App füllt sie beim Speichern. Ohne diese Spalten läuft alles weiter, es wird nur nichts angezeigt.
-- Idempotent.
-- ============================================================
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS zuletzt_bearbeitet_von text;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS zuletzt_bearbeitet_am timestamptz;

-- ------------------------------------------------------------
-- phase-221-kunden-auftraggeberart
-- ------------------------------------------------------------
-- ============================================================
-- Phase 221: Auftraggeberart je Kunde (Unternehmen, Einzelunternehmer, Privatperson, öffentliche Hand/Behörde, sonstiger).
-- Der Kundentyp (gewerblich/privat) bleibt und wird aus der Auftraggeberart abgeleitet.
-- Rein additiv, mehrfach ausführbar. In Master UND jeder Kunden-Instanz einmal im Supabase SQL-Editor ausführen.
-- ============================================================
alter table public.customers add column if not exists auftraggeberart text;
alter table public.customers drop constraint if exists customers_auftraggeberart_check;
alter table public.customers add constraint customers_auftraggeberart_check
  check (auftraggeberart is null or auftraggeberart in ('unternehmen', 'einzelunternehmer', 'privatperson', 'oeffentlich', 'sonstige'));
-- Bestand: Privatkunden werden Privatpersonen, alle anderen Unternehmen (später im Kunden änderbar)
update public.customers set auftraggeberart = case when kundentyp = 'privat' then 'privatperson' else 'unternehmen' end where auftraggeberart is null;
-- Kontrolle: muss 1 liefern
select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'customers' and column_name = 'auftraggeberart';

-- ------------------------------------------------------------
-- phase-222-kunden-stammdaten
-- ------------------------------------------------------------
-- ============================================================
-- Phase 222: Kundenstammdaten erweitert – Hausnummer, Adresszusatz, Bundesland, Rechnungs-E-Mail, Kundenkategorie.
-- `street` bleibt die vollständige Zeile „Straße Hausnummer“ (Rechnung, Angebot, Routen, Export unverändert);
-- `hausnummer` ist die getrennt erfasste Nummer. Rein additiv, mehrfach ausführbar.
-- In Master UND jeder Kunden-Instanz einmal im Supabase SQL-Editor ausführen.
-- ============================================================
alter table public.customers add column if not exists hausnummer text;
alter table public.customers add column if not exists adresszusatz text;
alter table public.customers add column if not exists bundesland text;
alter table public.customers add column if not exists rechnungs_email text;
alter table public.customers add column if not exists kundenkategorie text;
-- Kontrolle: muss 5 liefern
select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'customers'
  and column_name in ('hausnummer', 'adresszusatz', 'bundesland', 'rechnungs_email', 'kundenkategorie');

-- ------------------------------------------------------------
-- phase-223-anmeldeschutz
-- ------------------------------------------------------------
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

-- ------------------------------------------------------------
-- phase-224-kunden-bonitaet
-- ------------------------------------------------------------
-- ============================================================
-- Phase 224: Kundenbewertung, Kreditlimit und Vorkasse am Kunden.
-- • bewertung:  Einstufung AAA, AA, A, B oder C (von Hand gesetzt; leer = nicht bewertet)
-- • kreditlimit: Betrag in Euro, bis zu dem offene Forderungen ohne Hinweis bleiben (leer = kein Limit)
-- • vorkasse:   Kunde liefert nur gegen Vorkasse (Kennzeichen; Hinweis in der Kundenakte)
-- Rein additiv, mehrfach ausführbar. Kein Ablauf wird gesperrt; die App zeigt nur Hinweise.
-- In Master UND jeder Kunden-Instanz einmal im Supabase SQL-Editor ausführen.
-- ============================================================
alter table public.customers add column if not exists bewertung text;
alter table public.customers add column if not exists kreditlimit numeric(12,2);
alter table public.customers add column if not exists vorkasse boolean not null default false;
-- Kontrolle: muss 3 liefern
select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'customers'
  and column_name in ('bewertung', 'kreditlimit', 'vorkasse');

-- ------------------------------------------------------------
-- phase-225-kunden-notizen
-- ------------------------------------------------------------
-- ============================================================
-- Phase 225: Gesprächs- und Telefonnotizen je Kunde als eigene Einträge
-- (Datum, Art, Verfasser, optional Baustelle und Ansprechpartner). Das Notizfeld am Kunden bleibt unverändert.
-- Rein additiv, mehrfach ausführbar. Zugriff nur über die API (Service-Rolle); RLS an, keine Richtlinien für Anon/Auth.
-- In Master UND jeder Kunden-Instanz einmal im Supabase SQL-Editor ausführen.
-- ============================================================
create table if not exists public.kunden_notizen (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  kontakt_id uuid,
  art text not null default 'gespraech' check (art in ('telefon', 'gespraech', 'termin', 'sonstiges')),
  datum timestamptz not null default now(),
  text text not null,
  verfasser_id uuid,
  verfasser_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists kunden_notizen_customer_idx on public.kunden_notizen (customer_id, datum desc);
create index if not exists kunden_notizen_project_idx on public.kunden_notizen (project_id);
alter table public.kunden_notizen enable row level security;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-225-kunden-notizen', 'Gespraechs- und Telefonnotizen je Kunde')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: muss 1 Zeile liefern
select 'tabelle kunden_notizen' as eintrag where to_regclass('public.kunden_notizen') is not null;

-- ------------------------------------------------------------
-- phase-226-angebot-haltefrist
-- ------------------------------------------------------------
-- ============================================================
-- Phase 226: Angebotshaltefrist und eigene Absagegründe im Firmenprofil.
-- • angebot_haltefrist_tage:  Standard „Gültig bis“ = Angebotsdatum + Tage (leer = 30 wie bisher)
-- • angebot_erinnerung_tage:  Erinnerungs-Aufgabe so viele Tage vor Ablauf (leer = 5, 0 = keine)
-- • absagegruende:            eigene Gründe des Betriebs für „nicht beauftragt“ (JSON-Liste von Texten)
-- Je Angebot steht „Gültig bis“ in projects.data.angebotGueltigBis (keine neue Spalte nötig).
-- Rein additiv, mehrfach ausführbar. In Master UND jeder Kunden-Instanz einmal im Supabase SQL-Editor ausführen.
-- ============================================================
alter table public.company_settings add column if not exists angebot_haltefrist_tage integer;
alter table public.company_settings add column if not exists angebot_erinnerung_tage integer;
alter table public.company_settings add column if not exists absagegruende jsonb;
notify pgrst, 'reload schema';
-- Kontrolle: muss 3 liefern
select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'company_settings'
  and column_name in ('angebot_haltefrist_tage', 'angebot_erinnerung_tage', 'absagegruende');

-- ------------------------------------------------------------
-- phase-227-branchen-zustaendigkeit
-- ------------------------------------------------------------
-- ============================================================
-- Phase 227: Branchenliste des Betriebs und Zuständigkeit je Ansprechpartner.
-- • company_settings.branchen: vom Administrator gepflegte Branchen (JSON-Liste von Texten); das Feld Branche am Kunden
--   bleibt Freitext, die Liste liefert die Vorschläge zusätzlich zum Kundenstamm.
-- • customer_contacts.zustaendig_fuer: Vorgangsarten, für die der Ansprechpartner zuständig ist
--   (anfrage, angebot, auftrag, rechnung, mahnung, baustelle). Leer = keine besondere Zuständigkeit.
-- Rein additiv, mehrfach ausführbar. In Master UND jeder Kunden-Instanz einmal im Supabase SQL-Editor ausführen.
-- ============================================================
alter table public.company_settings add column if not exists branchen jsonb;
alter table public.customer_contacts add column if not exists zustaendig_fuer text[] not null default '{}';
notify pgrst, 'reload schema';
-- Kontrolle: muss 2 liefern
select count(*) from (
  select 1 from information_schema.columns where table_schema = 'public' and table_name = 'company_settings' and column_name = 'branchen'
  union all
  select 1 from information_schema.columns where table_schema = 'public' and table_name = 'customer_contacts' and column_name = 'zustaendig_fuer'
) t;

-- ------------------------------------------------------------
-- phase-228-ki-schalter
-- ------------------------------------------------------------
-- ============================================================
-- Phase 228: KI-Schalter je Betrieb (Einstellungen → KI-Funktionen).
-- • company_settings.ki_aktiv: true oder leer = KI-Funktionen an (bisheriges Verhalten), false = aus.
--   Ist der Schalter aus, geht keine Anfrage an einen KI-Dienst.
-- Rein additiv, mehrfach ausführbar. In Master UND jeder Kunden-Instanz einmal im Supabase SQL-Editor ausführen.
-- ============================================================
alter table public.company_settings add column if not exists ki_aktiv boolean;
comment on column public.company_settings.ki_aktiv is 'KI-Funktionen des Betriebs: true oder leer = an, false = aus (keine Anfrage an KI-Dienste).';
notify pgrst, 'reload schema';
-- Kontrolle: muss 1 liefern
select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'company_settings' and column_name = 'ki_aktiv';

-- ------------------------------------------------------------
-- phase-229-aenderungsprotokoll-wer
-- ------------------------------------------------------------
-- ============================================================
-- SCAFFOLD OS – Phase 229: Änderungsprotokoll mit Person und Angeboten
--
-- Phase 223 protokolliert Änderungen an Kunden, Rechnungen, Projekten, Zugängen
-- und Mitarbeitern per Trigger (nur Feldnamen, keine Inhalte). Zwei Lücken:
-- 1. Die meisten Schreibzugriffe laufen über den Service-Schlüssel des Servers.
--    Dort ist auth.uid() leer, also fehlte die Person. Der Server schickt jetzt den
--    Kopf "x-app-user" (Nutzer-ID aus der Sitzung) mit; die Funktion aenderung_wer()
--    nimmt auth.uid() und sonst diesen Kopf.
-- 2. Angebote (freie_angebote, fremd_angebote) waren nicht protokolliert.
-- Gespeichert werden weiterhin NUR Feldnamen, keine Inhalte.
-- Mehrfach ausführbar. Löscht und verändert keine bestehenden Daten.
-- ============================================================

create or replace function public.aenderung_wer()
returns uuid
language plpgsql
stable
set search_path = public
as $$
declare
  h text;
begin
  if auth.uid() is not null then return auth.uid(); end if;
  begin
    h := (current_setting('request.headers', true)::json) ->> 'x-app-user';
    if h is not null and h ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      return h::uuid;
    end if;
  exception when others then
    null;
  end;
  return null;
end;
$$;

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
begin
  begin
    if tg_op = 'INSERT' then
      neu_json := to_jsonb(new);
      insert into public.aenderungsprotokoll (user_id, tabelle, aktion, datensatz_id)
        values (public.aenderung_wer(), tg_table_name, 'angelegt', neu_json ->> 'id');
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
        insert into public.aenderungsprotokoll (user_id, tabelle, aktion, datensatz_id, felder)
          values (public.aenderung_wer(), tg_table_name, 'geaendert', neu_json ->> 'id', geaendert);
      end if;
      return new;
    elsif tg_op = 'DELETE' then
      alt_json := to_jsonb(old);
      insert into public.aenderungsprotokoll (user_id, tabelle, aktion, datensatz_id)
        values (public.aenderung_wer(), tg_table_name, 'geloescht', alt_json ->> 'id');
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

do $$
declare
  t text;
begin
  foreach t in array array['customers', 'invoices', 'profiles', 'projects', 'employees', 'freie_angebote', 'fremd_angebote'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists protokoll_%1$s on public.%1$I', t);
      execute format(
        'create trigger protokoll_%1$s after insert or update or delete on public.%1$I for each row execute function public.protokolliere_aenderung()',
        t
      );
    end if;
  end loop;
end $$;

-- Kontrollabfrage (muss 7 liefern, wenn alle Tabellen existieren):
--   select count(*) from pg_trigger where tgname like 'protokoll\_%' and not tgisinternal;

-- ------------------------------------------------------------
-- phase-230-ausschreibung-kunde
-- ------------------------------------------------------------
-- ============================================================
-- SCAFFOLD OS – Phase 230: Ausschreibung mit einem Kunden verknüpfen
-- Neues Feld customer_id an der Ausschreibung (optional). Wird der Kunde gelöscht, bleibt die Ausschreibung bestehen.
-- Sicher mehrfach ausführbar.
-- ============================================================
alter table public.ausschreibungen
  add column if not exists customer_id uuid references public.customers(id) on delete set null;
create index if not exists ausschreibungen_customer_idx on public.ausschreibungen(customer_id);
notify pgrst, 'reload schema';

-- Kontrollabfrage: muss 1 liefern
select count(*) as kunde_feld_vorhanden from information_schema.columns
 where table_schema = 'public' and table_name = 'ausschreibungen' and column_name = 'customer_id';

-- ------------------------------------------------------------
-- phase-231-vermietung-beginn-offen
-- ------------------------------------------------------------
-- Phase 231: Materialvermietung – Mietbeginn darf zunächst offen sein (nur Mietdauer in Wochen bekannt)
alter table public.material_rentals add column if not exists beginn_offen boolean not null default false;
alter table public.material_rentals add column if not exists mietdauer_wochen integer;
alter table public.material_rentals drop constraint if exists material_rentals_wochen_check;
alter table public.material_rentals add constraint material_rentals_wochen_check check (mietdauer_wochen is null or (mietdauer_wochen between 1 and 520));
notify pgrst, 'reload schema';

-- Kontrolle: muss 2 liefern
select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'material_rentals' and column_name in ('beginn_offen', 'mietdauer_wochen');

-- ------------------------------------------------------------
-- phase-232-telefon
-- ------------------------------------------------------------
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

-- ------------------------------------------------------------
-- phase-233-vermietung-pruefung
-- ------------------------------------------------------------
-- Phase 233: Materialvermietung – Übergabe- und Rückgabeprüfung (Stückzahlen, Zustand, Fotos). Rein additiv.
-- Im Supabase SQL-Editor ausführen (auf BEIDEN Datenbanken). Die Fotos liegen im bestehenden Speicher „project-media“ unter vermietung/<id>/.
alter table public.material_rentals add column if not exists pruefung jsonb not null default '{}'::jsonb;
alter table public.material_rentals drop constraint if exists material_rentals_pruefung_check;
alter table public.material_rentals add constraint material_rentals_pruefung_check check (jsonb_typeof(pruefung) = 'object');
notify pgrst, 'reload schema';

insert into public.schema_migrationen (name, bemerkung)
values ('phase-233-vermietung-pruefung', 'Materialvermietung: Übergabe- und Rückgabeprüfung mit Fotos')
on conflict (name) do nothing;

-- Kontrolle: muss 1 liefern
select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'material_rentals' and column_name = 'pruefung';

-- ------------------------------------------------------------
-- phase-234-freie-angebote-stand-annahme
-- ------------------------------------------------------------
-- Paket BL: Freies Angebot – Stand bei Annahme sichern
-- Ändert das Büro die Positionen nach der Annahme (Kunde hat nachverhandelt), bleibt der Stand bei Annahme hier erhalten.
-- Das Angebots-PDF zeigt weiter diesen Stand; Auftragsbestätigung und Abrechnung nutzen die geänderten Positionen.
-- Auf BEIDEN Datenbanken ausführen (scaffold-os und spanier-bichler). Gefahrlos mehrfach ausführbar.
alter table freie_angebote add column if not exists positionen_angebot jsonb;
notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- phase-235-freie-angebote-mietbedingungen
-- ------------------------------------------------------------
-- Paket BR: Freies Angebot – Mietbedingungen an Angebot und Auftragsbestätigung anhängen
-- Merkt sich je Angebot, ob die Mietbedingungen (Einstellungen → Dokumente) hinter Angebot und AB stehen sollen.
-- Auf BEIDEN Datenbanken ausführen (scaffold-os und spanier-bichler). Gefahrlos mehrfach ausführbar.
alter table freie_angebote add column if not exists mietbedingungen boolean not null default false;
notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- phase-236-vermietung-ab-nummer
-- ------------------------------------------------------------
-- Paket BS: Materialvermietung – Auftragsbestätigung mit Mietbedingungen
-- Die Nummer der Auftragsbestätigung wird einmal je Vermietung vergeben und hier gespeichert.
-- Auf BEIDEN Datenbanken ausführen (scaffold-os und spanier-bichler). Gefahrlos mehrfach ausführbar.
alter table material_rentals add column if not exists ab_nummer text;
notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- phase-237-kostensaetze
-- ------------------------------------------------------------
-- Paket AT: Kostensätze für den Deckungsbeitrag (Lohnnebenkosten %, Fahrzeug €/Std., Gemeinkosten %)
-- Werte trägt der Betrieb selbst ein (Kunde → Reiter „Deckungsbeitrag“); ohne Eintrag gilt überall 0.
-- Auf BEIDEN Datenbanken ausführen (scaffold-os und spanier-bichler). Gefahrlos mehrfach ausführbar.
alter table company_settings add column if not exists kostensaetze jsonb;
notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- phase-238-vermietung-angebotsstand
-- ------------------------------------------------------------
-- Paket BT: Mietangebot – Angebotsstand (angenommen / abgelehnt)
-- Der Status der Vermietung bleibt Entwurf (bearbeitbar); die Entscheidung des Kunden steht in diesen Spalten.
-- Auf BEIDEN Datenbanken ausführen (scaffold-os und spanier-bichler). Gefahrlos mehrfach ausführbar.
alter table material_rentals add column if not exists angebot_entscheidung text;
alter table material_rentals add column if not exists angebot_entschieden_am timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'material_rentals_angebot_entscheidung_check') then
    alter table material_rentals add constraint material_rentals_angebot_entscheidung_check check (angebot_entscheidung is null or angebot_entscheidung in ('angenommen', 'abgelehnt'));
  end if;
end $$;
notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- phase-239-vorkalkulation
-- ------------------------------------------------------------
-- Paket AV: Vorkalkulation je Baustelle (Sollwerte für Stunden, Stundensatz, Spesen, externe Rechnungen)
-- Die Werte trägt das Büro je Baustelle ein; ohne Eintrag gibt es keinen Soll-Ist-Vergleich.
-- Auf BEIDEN Datenbanken ausführen (scaffold-os und spanier-bichler). Gefahrlos mehrfach ausführbar.
alter table projects add column if not exists vorkalkulation jsonb;
notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- phase-240-lv-preisgedaechtnis
-- ------------------------------------------------------------
-- Preisgedächtnis für Leistungsverzeichnisse (Ausschreibung): Einheitspreise je Positionsart, Zugriff nur über die API.
create table if not exists public.lv_preisgedaechtnis (
  schluessel text primary key,
  einheit text not null,
  bezeichnung text not null,
  preis numeric(12,2) not null check (preis > 0),
  aktualisiert timestamptz not null default now()
);
alter table public.lv_preisgedaechtnis enable row level security;
notify pgrst, 'reload schema';

insert into public.schema_migrationen (name, bemerkung)
values ('phase-240-lv-preisgedaechtnis', 'Preisgedächtnis für Leistungsverzeichnisse: Einheitspreise je Positionsart')
on conflict (name) do nothing;

-- ------------------------------------------------------------
-- phase-anfrage-nachreichen
-- ------------------------------------------------------------
-- ============================================================
-- SCAFFOLD OS – Kundenportal: Anfrage nachträglich ergänzen (Dateien, Hinweise)
-- Rein additiv, mehrfach ausführbar. Einmalig im Supabase SQL-Editor ausführen.
-- ============================================================

alter table public.externe_anfragen add column if not exists nachreich_code text;

-- ------------------------------------------------------------
-- phase-anfrage-vermittler
-- ------------------------------------------------------------
-- ============================================================
-- SCAFFOLD OS – Anfrage über Architekt / Behörde / Planer
--
-- Häufiger Fall: Ein Architekt fragt an, Angebotsempfänger ist aber der Bauherr (der Kunde).
-- Kommunikation, Angebotsprüfung und Rechnungsprüfung laufen über den Architekten.
--
-- vermittler          = Stamm der Architekten, Behörden, Planer, Generalunternehmer (einmal anlegen, überall wählbar)
-- projekt_vermittler  = welcher Vermittler zu welcher Anfrage / Baustelle gehört (höchstens einer je Projekt)
--
-- ADDITIV: zwei neue Tabellen, nichts Bestehendes wird verändert. Je Mandant im Supabase SQL Editor ausführen.
-- Mehrfaches Ausführen ist unschädlich. Zugriff nur über den Server (Service-Rolle), keine Policy.
-- ============================================================

create table if not exists public.vermittler (
  id uuid primary key default gen_random_uuid(),
  art text not null default 'architekt',
  name text not null,
  ansprechpartner text,
  email text,
  phone text,
  street text,
  zip text,
  city text,
  notiz text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint vermittler_art_check check (art = any (array['architekt'::text, 'behoerde'::text, 'planer'::text, 'generalunternehmer'::text, 'sonstige'::text]))
);

create table if not exists public.projekt_vermittler (
  project_id uuid primary key references public.projects(id) on delete cascade,
  vermittler_id uuid not null references public.vermittler(id) on delete restrict,
  kommunikation_ueber boolean not null default true,   -- true = Mails, Angebotsprüfung und Rechnungsprüfung gehen an den Vermittler
  created_at timestamptz not null default now()
);

create index if not exists idx_projekt_vermittler_vermittler on public.projekt_vermittler (vermittler_id);

alter table public.vermittler enable row level security;
alter table public.projekt_vermittler enable row level security;

-- ------------------------------------------------------------
-- phase-mail-ablegen
-- ------------------------------------------------------------
-- ============================================================
-- SCAFFOLD OS – Mail ablegen (Schriftverkehr am Auftrag)
--
-- Mails, die außerhalb der App geschrieben oder empfangen wurden (z. B. Anfrage an einen
-- Nachunternehmer aus Outlook), werden am Auftrag/Projekt abgelegt und stehen im E-Mail-Verlauf.
--
-- ADDITIV: neue Spalten und ein erweiterter Typ-Check. Bestehende Zeilen bleiben unverändert.
-- Je Mandant im Supabase SQL Editor ausführen. Mehrfaches Ausführen ist unschädlich.
-- ============================================================

alter table public.email_log add column if not exists richtung text;      -- 'gesendet' | 'erhalten' (nur bei abgelegten Mails)
alter table public.email_log add column if not exists gegenseite text;     -- Name der Gegenseite, z. B. Nachunternehmer oder Lieferant
alter table public.email_log add column if not exists text_inhalt text;    -- Klartext der Mail (bei abgelegten Mails)

alter table public.email_log drop constraint if exists email_log_type_check;
alter table public.email_log add constraint email_log_type_check
  check (type = any (array['angebot'::text, 'rechnung'::text, 'mahnung'::text, 'frei'::text, 'abgelegt'::text]));

alter table public.email_log drop constraint if exists email_log_richtung_check;
alter table public.email_log add constraint email_log_richtung_check
  check (richtung is null or richtung = any (array['gesendet'::text, 'erhalten'::text]));

-- ------------------------------------------------------------
-- phase-projekt-abgabe
-- ------------------------------------------------------------
-- ============================================================
-- SCAFFOLD OS – Abgabetermin bei Anfragen & Angeboten (Projekte), mit Erinnerung
-- Rein additiv, mehrfach ausführbar. Einmalig im Supabase SQL-Editor ausführen.
-- ============================================================

alter table public.projects add column if not exists abgabedatum date;
alter table public.projects add column if not exists abgabe_uhrzeit text;
alter table public.projects add column if not exists abgabe_erinnerungen jsonb not null default '{}'::jsonb;

create index if not exists projects_abgabe_idx on public.projects (abgabedatum) where abgabedatum is not null;

-- ------------------------------------------------------------
-- phase-projekt-anlage
-- ------------------------------------------------------------
-- Anlagen zum Angebot bei Projekten / Anfragen & Angebote: mehrere PDFs (z. B. Fremdangebote) ablegen und beim E-Mail-Versand des Angebots mitschicken.
-- Rein additiv. In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausführen (mehrfaches Ausführen ist unschädlich).
alter table public.projects add column if not exists anlagen jsonb not null default '[]'::jsonb;

notify pgrst, 'reload schema';

-- Kontrolle: muss 1 liefern
select count(*) as spalte_da from information_schema.columns
where table_schema = 'public' and table_name = 'projects' and column_name = 'anlagen';

-- ------------------------------------------------------------
-- phase-statiker
-- ------------------------------------------------------------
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

-- 1) (hier weggelassen) Rollen-Pruefung von profiles: das Kunden-Schema kennt "statiker" und "tagesplan" schon; die Original-Datei wuerde "tagesplan" wieder entfernen.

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


-- ============================================================
-- KONTROLLE (nur lesend): listet, was nach dem Einspielen noch fehlt.
-- Erwartet: keine Zeilen.
-- ============================================================
with erwartet(art, tabelle, name) as (values
  ('tabelle','aenderungsprotokoll',''),
  ('tabelle','anmeldeprotokoll',''),
  ('tabelle','ausschreibung_dateien',''),
  ('tabelle','ausschreibungen',''),
  ('tabelle','betriebsferien',''),
  ('tabelle','datenblaetter',''),
  ('tabelle','employee_darlehen',''),
  ('tabelle','employee_darlehen_ereignisse',''),
  ('tabelle','employee_fahrtgeld',''),
  ('tabelle','employee_urlaubsuebertrag',''),
  ('tabelle','firmen_dokumente',''),
  ('tabelle','freie_angebote',''),
  ('tabelle','fremd_angebote',''),
  ('tabelle','kalender_teilnehmer',''),
  ('tabelle','kalender_termine',''),
  ('tabelle','kunden_notizen',''),
  ('tabelle','kunden_unterlagen',''),
  ('tabelle','lieferanten_bestellungen',''),
  ('tabelle','material_rental_abrechnungen',''),
  ('tabelle','material_rentals',''),
  ('tabelle','miet_preisliste',''),
  ('tabelle','project_freimeldungen',''),
  ('tabelle','project_statiker',''),
  ('tabelle','projekt_vermittler',''),
  ('tabelle','rwe_einsaetze',''),
  ('tabelle','rwe_einsatz_positionen',''),
  ('tabelle','rwe_leistungen',''),
  ('tabelle','rwe_modul',''),
  ('tabelle','rwe_regiezettel',''),
  ('tabelle','rwe_termin_pruefungen',''),
  ('tabelle','rwe_termine',''),
  ('tabelle','telefon_anrufe',''),
  ('tabelle','telefon_einstellungen',''),
  ('tabelle','textbausteine',''),
  ('tabelle','vermittler',''),
  ('spalte','abrechnungsposten','eingangsrechnung_id'),
  ('spalte','anfrage_zugaenge','ansprechpartner'),
  ('spalte','anfrage_zugaenge','ansprechpartner_email'),
  ('spalte','anfrage_zugaenge','ansprechpartner_telefon'),
  ('spalte','aufgaben','erledigt_notiz'),
  ('spalte','ausschreibung_dateien','ausgefuellt_am'),
  ('spalte','ausschreibung_dateien','ausgefuellt_groesse'),
  ('spalte','ausschreibung_dateien','ausgefuellt_name'),
  ('spalte','ausschreibung_dateien','ausgefuellt_pfad'),
  ('spalte','ausschreibung_dateien','nicht_noetig_grund'),
  ('spalte','ausschreibung_dateien','summe_netto'),
  ('spalte','ausschreibung_dateien','werte'),
  ('spalte','ausschreibungen','abgegeben_am'),
  ('spalte','ausschreibungen','beleg_name'),
  ('spalte','ausschreibungen','beleg_pfad'),
  ('spalte','ausschreibungen','customer_id'),
  ('spalte','ausschreibungen','freigabe_am'),
  ('spalte','ausschreibungen','freigabe_von'),
  ('spalte','ausschreibungen','plattform_url'),
  ('spalte','company_settings','ab_begleittext'),
  ('spalte','company_settings','ab_grussformel'),
  ('spalte','company_settings','ab_hinweis_diebstahl'),
  ('spalte','company_settings','ab_hinweis_parabolspiegel'),
  ('spalte','company_settings','absagegruende'),
  ('spalte','company_settings','angebot_erinnerung_tage'),
  ('spalte','company_settings','angebot_haltefrist_tage'),
  ('spalte','company_settings','angebotstext_gewerblich'),
  ('spalte','company_settings','angebotstext_privat'),
  ('spalte','company_settings','bank2_bic'),
  ('spalte','company_settings','bank2_iban'),
  ('spalte','company_settings','bank2_name'),
  ('spalte','company_settings','belegvorlagen'),
  ('spalte','company_settings','bieterprofil'),
  ('spalte','company_settings','branchen'),
  ('spalte','company_settings','default_skonto_prozent'),
  ('spalte','company_settings','default_skonto_tage'),
  ('spalte','company_settings','default_zahlungstext'),
  ('spalte','company_settings','default_zahlungsziel_tage'),
  ('spalte','company_settings','fax'),
  ('spalte','company_settings','geschaeftsfuehrer'),
  ('spalte','company_settings','handelsregister'),
  ('spalte','company_settings','ki_aktiv'),
  ('spalte','company_settings','kostensaetze'),
  ('spalte','company_settings','lieferschein_begleittext'),
  ('spalte','company_settings','mail_absender'),
  ('spalte','company_settings','steuer_zusatz_label'),
  ('spalte','company_settings','steuer_zusatz_nr'),
  ('spalte','company_settings','zahlungsbedingungen'),
  ('spalte','customer_contacts','anrede'),
  ('spalte','customer_contacts','mobil'),
  ('spalte','customer_contacts','notiz'),
  ('spalte','customer_contacts','zustaendig_fuer'),
  ('spalte','customers','adresszusatz'),
  ('spalte','customers','anrede'),
  ('spalte','customers','auftraggeberart'),
  ('spalte','customers','bewertung'),
  ('spalte','customers','branche'),
  ('spalte','customers','bundesland'),
  ('spalte','customers','hausnummer'),
  ('spalte','customers','kreditlimit'),
  ('spalte','customers','kundenkategorie'),
  ('spalte','customers','mobil'),
  ('spalte','customers','rechnungs_email'),
  ('spalte','customers','vorkasse'),
  ('spalte','customers','webseite'),
  ('spalte','customers','zahlungsbedingung_id'),
  ('spalte','datenblaetter','art'),
  ('spalte','delivery_notes','signed_at'),
  ('spalte','dispo_einsaetze','arbeitsauftrags_nr'),
  ('spalte','dispo_sperren','bis_zeit'),
  ('spalte','dispo_sperren','employee_id'),
  ('spalte','dispo_sperren','von_zeit'),
  ('spalte','email_log','gegenseite'),
  ('spalte','email_log','richtung'),
  ('spalte','email_log','text_inhalt'),
  ('spalte','employee_personal','kostenstelle'),
  ('spalte','employee_wages','lohnart'),
  ('spalte','employee_wages','monatsgehalt'),
  ('spalte','employees','fahrerkarte_gueltig_bis'),
  ('spalte','employees','fahrerkarte_nummer'),
  ('spalte','employees','fuehrerschein_module_gueltig_bis'),
  ('spalte','employees','personalnummer'),
  ('spalte','employees','tages_soll'),
  ('spalte','externe_anfragen','nachreich_code'),
  ('spalte','fahrzeug_dokumente','art'),
  ('spalte','fahrzeug_fristen','termin_abholung'),
  ('spalte','fahrzeug_fristen','termin_datum'),
  ('spalte','fahrzeug_fristen','termin_fahrer_aufgabe_id'),
  ('spalte','fahrzeug_fristen','termin_fahrer_id'),
  ('spalte','fahrzeug_fristen','termin_fahrer_sperre_id'),
  ('spalte','fahrzeug_fristen','termin_modus'),
  ('spalte','fahrzeug_fristen','termin_ort'),
  ('spalte','fahrzeug_fristen','termin_sperre_id'),
  ('spalte','fahrzeug_fristen','termin_uhrzeit'),
  ('spalte','fahrzeug_fristen','termin_wartezeit_min'),
  ('spalte','firmen_dokumente','mindestlohn_bestaetigt'),
  ('spalte','firmen_dokumente','mitarbeiter_anzahl'),
  ('spalte','freie_angebote','ab_erstellt_am'),
  ('spalte','freie_angebote','ab_nummer'),
  ('spalte','freie_angebote','angenommen_am'),
  ('spalte','freie_angebote','angenommen_von'),
  ('spalte','freie_angebote','anlage_name'),
  ('spalte','freie_angebote','anlage_pfad'),
  ('spalte','freie_angebote','annahme_ablauf'),
  ('spalte','freie_angebote','annahme_art'),
  ('spalte','freie_angebote','annahme_beleg_name'),
  ('spalte','freie_angebote','annahme_beleg_pfad'),
  ('spalte','freie_angebote','annahme_datum'),
  ('spalte','freie_angebote','annahme_durch'),
  ('spalte','freie_angebote','annahme_notiz'),
  ('spalte','freie_angebote','annahme_token'),
  ('spalte','freie_angebote','antwort_notiz'),
  ('spalte','freie_angebote','bestellnummer'),
  ('spalte','freie_angebote','mengen_ca'),
  ('spalte','freie_angebote','mietbedingungen'),
  ('spalte','freie_angebote','positionen_angebot'),
  ('spalte','freie_angebote','rechnungen'),
  ('spalte','kalender_teilnehmer','antwort'),
  ('spalte','kalender_teilnehmer','antwort_am'),
  ('spalte','kalender_teilnehmer','antwort_text'),
  ('spalte','kalender_termine','dauer_einheit'),
  ('spalte','kalender_termine','dauer_wert'),
  ('spalte','kalender_termine','privat'),
  ('spalte','kalender_termine','regie'),
  ('spalte','kalender_termine','sub_name'),
  ('spalte','kalender_termine','variante'),
  ('spalte','leistungskatalog','artikelnummer'),
  ('spalte','leistungskatalog','freitext'),
  ('spalte','material_rentals','ab_nummer'),
  ('spalte','material_rentals','angebot_entscheidung'),
  ('spalte','material_rentals','angebot_entschieden_am'),
  ('spalte','material_rentals','beginn_offen'),
  ('spalte','material_rentals','mietdauer_wochen'),
  ('spalte','material_rentals','pruefung'),
  ('spalte','material_sales','ab_nummer'),
  ('spalte','material_sales','angebot_status'),
  ('spalte','material_sales','angebot_versendet_am'),
  ('spalte','material_sales','angenommen_am'),
  ('spalte','material_sales','art'),
  ('spalte','material_sales','hinweise'),
  ('spalte','material_sales','lieferzeit'),
  ('spalte','projects','abgabe_erinnerungen'),
  ('spalte','projects','abgabe_uhrzeit'),
  ('spalte','projects','abgabedatum'),
  ('spalte','projects','anlagen'),
  ('spalte','projects','archiviert_am'),
  ('spalte','projects','bestellnummer'),
  ('spalte','projects','vorkalkulation'),
  ('spalte','projects','zuletzt_bearbeitet_am'),
  ('spalte','projects','zuletzt_bearbeitet_von'),
  ('spalte','rwe_einsaetze','angefordert_am'),
  ('spalte','rwe_einsaetze','angefordert_durch'),
  ('spalte','rwe_einsaetze','geruestart'),
  ('spalte','rwe_einsaetze','gutschrift_brutto'),
  ('spalte','rwe_einsaetze','gutschrift_datum'),
  ('spalte','rwe_einsaetze','gutschrift_netto'),
  ('spalte','rwe_einsaetze','gutschrift_nr'),
  ('spalte','rwe_einsaetze','gutschrift_skonto_bis'),
  ('spalte','rwe_einsaetze','gutschrift_skonto_prozent'),
  ('spalte','rwe_einsaetze','ises_netto'),
  ('spalte','rwe_einsaetze','ises_status'),
  ('spalte','rwe_einsaetze','lastklasse'),
  ('spalte','rwe_einsaetze','rechnungs_entwurf_id'),
  ('spalte','rwe_einsaetze','sachkonto'),
  ('spalte','rwe_einsaetze','scaffeye'),
  ('spalte','rwe_einsatz_positionen','ises_nr'),
  ('spalte','rwe_leistungen','ises_nr'),
  ('spalte','time_entries','kuerzung_grund'),
  ('spalte','time_entries','kuerzung_stunden'),
  ('funktion','','aenderung_wer'),
  ('funktion','','is_statiker'),
  ('funktion','','material_rentals_schutz'),
  ('funktion','','protokolliere_aenderung')
)
select e.art, e.tabelle, e.name as fehlt
from erwartet e
where (e.art = 'tabelle' and not exists (select 1 from information_schema.tables x where x.table_schema = 'public' and x.table_name = e.tabelle))
   or (e.art = 'spalte' and not exists (select 1 from information_schema.columns x where x.table_schema = 'public' and x.table_name = e.tabelle and x.column_name = e.name)
       and exists (select 1 from information_schema.tables x where x.table_schema = 'public' and x.table_name = e.tabelle))
   or (e.art = 'funktion' and not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = e.name))
order by 1, 2, 3;
