-- ============================================================
-- SCAFFOLD OS – Kunden-Instanz auf den aktuellen Stand bringen (Teil 1 von 3)
-- Zweck: Eine neue Kunden-Datenbank (angelegt aus supabase/kunden-schema.sql, Stand Dump
-- Anfang Dezember 2026) bekommt hier alle SQL-Phasen, die danach dazukamen (ab phase-153).
-- Ausfuehren: Supabase Dashboard der KUNDEN-Instanz -> SQL Editor -> alles einfuegen -> Run.
-- Reihenfolge: erst Teil 1, dann Teil 2, dann Teil 3.
-- Mehrfach ausfuehrbar (jede Phase prueft vor dem Anlegen; Fehlerfall: einfach nochmal ausfuehren).
-- NICHT in der Hauptdatenbank (scaffoldos.de) oder bei Spanier & Bichler ausfuehren – dort sind die Phasen schon eingespielt.
-- Enthalten in diesem Teil: phase-153-lieferantenrechnung-weiterberechnen, phase-154-lieferanten-bestellung, phase-155-firma-zweite-bank-steuer, phase-156-mail-absender, phase-157-kunden-kontakte-mobil, phase-158-personalnummer, phase-159-firmen-dokumente, phase-160-firmen-dokumente-mitarbeiterzahl, phase-161-firmen-dokumente-mindestlohn, phase-162-fremdangebote, phase-163-freimeldungen, phase-164-materialvermietung, phase-165-vermietung-abrechnung, phase-166-nummernkreise-anbindung, phase-167-zahlungsbedingungen, phase-168-belegvorlagen, phase-169-belegvorlagen-maker, phase-170-zahlungsbedingungen-liste, phase-171-ausschreibungen, phase-172-ausschreibung-formulare, phase-173-ausschreibung-gaeb, phase-174-ausschreibung-abgabe, phase-175-freie-angebote, phase-176-freie-angebote-auftrag, phase-177-freie-angebote-rechnungen, phase-178-ausschreibung-ausgefuellte-datei, phase-178-lieferschein-unterschrift, phase-180-fahrerkarte, phase-181-fahrerkarte-nummer, phase-182-fahrzeug-dokument-art, phase-183-a1-bescheinigung, phase-184-rwe-modul, phase-185-rwe-preisliste
-- ============================================================

-- ------------------------------------------------------------
-- phase-153-lieferantenrechnung-weiterberechnen
-- ------------------------------------------------------------
-- Lieferantenrechnung (externe Rechnung im Eingang) an den Kunden weiterberechnen:
-- der Posten in „Noch abzurechnen“ merkt sich, zu welcher externen Rechnung er gehört. Rein additiv, mehrfach ausführbar.
-- Voraussetzung: phase-abzurechnen.sql, phase-eingangsrechnungen.sql und phase-151-genehmigung-abrechnung.sql sind eingespielt.

alter table public.abrechnungsposten
  add column if not exists eingangsrechnung_id uuid references public.eingangsrechnungen(id) on delete set null;

-- neue Kategorie „fremdleistung“ zulassen
alter table public.abrechnungsposten drop constraint if exists abrechnungsposten_kategorie_check;
alter table public.abrechnungsposten
  add constraint abrechnungsposten_kategorie_check
  check (kategorie in ('baulage', 'zusatzleistung', 'material', 'standzeit', 'sonstiges', 'genehmigung', 'fremdleistung'));

-- je externer Rechnung höchstens ein Posten (verworfene zählen nicht) – verhindert doppelte Klicks
create unique index if not exists uq_abrechnungsposten_eingangsrechnung
  on public.abrechnungsposten (eingangsrechnung_id)
  where eingangsrechnung_id is not null and status <> 'verworfen';

notify pgrst, 'reload schema';

insert into public.schema_migrationen (name, bemerkung)
values ('phase-153-lieferantenrechnung-weiterberechnen', 'Externe Rechnung an den Kunden weiterberechnen (Bezug eingangsrechnung_id, Kategorie fremdleistung)')
on conflict (name) do nothing;

-- Prüfung: Spalte vorhanden?
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'abrechnungsposten' and column_name = 'eingangsrechnung_id';

-- ------------------------------------------------------------
-- phase-154-lieferanten-bestellung
-- ------------------------------------------------------------
-- Bestellung von Fremdgeräten (z. B. Bauaufzug) beim Lieferanten je Baustelle.
-- Der Lieferant bestätigt über einen Link ohne Konto und trägt Liefertermin, Gerätenummer und Preis selbst ein.
-- Rein additiv, mehrfach ausführbar. Zugriff nur über den Server (Service-Rolle), wie bei invoice_pruef_links.

create table if not exists public.lieferanten_bestellungen (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  token text not null unique default encode(gen_random_bytes(24), 'hex'),
  lieferant text not null,
  geraet text not null,
  menge integer not null default 1 check (menge > 0),
  wunsch_von date not null,
  wunsch_bis date,
  hinweis text,
  status text not null default 'angefragt' check (status in ('angefragt', 'bestaetigt', 'abgelehnt', 'storniert')),
  antwort_von text,
  antwort_am timestamptz,
  liefertermin date,
  geraete_nr text,
  preis_netto numeric(12,2),
  preis_einheit text check (preis_einheit is null or preis_einheit in ('woche', 'monat', 'tag', 'pauschal')),
  antwort_hinweis text,
  created_at timestamptz not null default now(),
  created_by uuid,
  expires_at timestamptz not null default (now() + interval '60 days')
);
create index if not exists idx_lieferanten_bestellungen_project on public.lieferanten_bestellungen (project_id, created_at desc);
alter table public.lieferanten_bestellungen enable row level security;

notify pgrst, 'reload schema';

insert into public.schema_migrationen (name, bemerkung)
values ('phase-154-lieferanten-bestellung', 'Fremdgeräte beim Lieferanten bestellen, Bestätigung über Link ohne Konto')
on conflict (name) do nothing;

-- Prüfung: Tabelle vorhanden?
select table_name from information_schema.tables
where table_schema = 'public' and table_name = 'lieferanten_bestellungen';

-- ------------------------------------------------------------
-- phase-155-firma-zweite-bank-steuer
-- ------------------------------------------------------------
-- Firmenprofil: zweite Bankverbindung und weitere Steuer- bzw. USt-IdNr. (z. B. Luxemburg).
-- Rein additiv, mehrfach ausführbar. Ohne Eintrag bleiben Rechnung und Angebot unverändert.

alter table public.company_settings
  add column if not exists bank2_name text,
  add column if not exists bank2_iban text,
  add column if not exists bank2_bic text,
  add column if not exists steuer_zusatz_label text,
  add column if not exists steuer_zusatz_nr text;

notify pgrst, 'reload schema';

insert into public.schema_migrationen (name, bemerkung)
values ('phase-155-firma-zweite-bank-steuer', 'Firmenprofil: zweite Bank und weitere Steuernummer')
on conflict (name) do nothing;

-- Prüfung: Spalten vorhanden?
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'company_settings'
  and column_name in ('bank2_name', 'bank2_iban', 'bank2_bic', 'steuer_zusatz_label', 'steuer_zusatz_nr')
order by column_name;

-- ------------------------------------------------------------
-- phase-156-mail-absender
-- ------------------------------------------------------------
-- Versand-Zuordnung: welches verbundene Postfach für Rechnungen, Angebote und alles andere sendet.
-- Rein additiv, mehrfach ausführbar. Ohne Eintrag bleibt der Versand wie bisher.

alter table public.company_settings
  add column if not exists mail_absender jsonb;

notify pgrst, 'reload schema';

insert into public.schema_migrationen (name, bemerkung)
values ('phase-156-mail-absender', 'Firmenprofil: Zuordnung Postfach je Versandzweck (mail_absender)')
on conflict (name) do nothing;

-- Prüfung: Spalte vorhanden?
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'company_settings' and column_name = 'mail_absender';

-- ------------------------------------------------------------
-- phase-157-kunden-kontakte-mobil
-- ------------------------------------------------------------
-- ============================================================
-- Phase 157: Ansprechpartner mit Mobilnummer, Anrede und Notiz
-- Rein additiv. In Master UND jeder Kunden-Instanz einmal im
-- Supabase SQL Editor ausfuehren.
-- ============================================================
ALTER TABLE public.customer_contacts ADD COLUMN IF NOT EXISTS mobil text;
ALTER TABLE public.customer_contacts ADD COLUMN IF NOT EXISTS anrede text;
ALTER TABLE public.customer_contacts ADD COLUMN IF NOT EXISTS notiz text;

-- ------------------------------------------------------------
-- phase-158-personalnummer
-- ------------------------------------------------------------
-- ============================================================
-- Phase 158: Personalnummer am Mitarbeiter (fuer den DATEV-Lohn-Export)
-- Rein additiv. In Master UND jeder Kunden-Instanz einmal im
-- Supabase SQL Editor ausfuehren.
-- Leer = der Export nimmt wie bisher ein Kuerzel aus der Mitarbeiter-ID.
-- ============================================================
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS personalnummer text;
CREATE UNIQUE INDEX IF NOT EXISTS employees_personalnummer_eindeutig ON public.employees (personalnummer) WHERE personalnummer IS NOT NULL;

-- ------------------------------------------------------------
-- phase-159-firmen-dokumente
-- ------------------------------------------------------------
-- ============================================================
-- Phase 159: Unternehmensdokumente (Handelsregister, Freistellung, Versicherungen, Gewerbeschein,
-- Handwerkskarte, Erlaubnis Luxemburg, Unbedenklichkeitsbescheinigungen, Lohnbuero ...) mit Ablaufdatum
-- Rein additiv. In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausfuehren.
-- Zugriff nur ueber die API (Admin + Disposition); die Dateien liegen im privaten Bucket company-documents.
-- ============================================================
create table if not exists firmen_dokumente (
  id uuid primary key default gen_random_uuid(),
  kategorie text not null check (kategorie in ('handelsregister','gewerbeschein','handwerkskarte','freistellung','versicherung','krankenkasse','bg','soka','lohnbuero','erlaubnis_luxemburg','sonstiges')),
  bezeichnung text not null,
  aussteller text,
  ausgestellt_am date,
  gueltig_bis date,
  file_path text,
  file_name text,
  notiz text,
  created_by uuid,
  created_at timestamptz not null default now()
);
alter table firmen_dokumente enable row level security;
create index if not exists idx_firmen_dokumente_kategorie on firmen_dokumente(kategorie);
create index if not exists idx_firmen_dokumente_gueltig on firmen_dokumente(gueltig_bis);

insert into storage.buckets (id, name, public)
values ('company-documents', 'company-documents', false)
on conflict (id) do update set public = false;

-- ------------------------------------------------------------
-- phase-160-firmen-dokumente-mitarbeiterzahl
-- ------------------------------------------------------------
-- ============================================================
-- Phase 160: Unternehmensdokumente – Mitarbeiterzahl (Bescheinigung Lohnbuero)
-- Rein additiv. In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausfuehren (nach phase-159).
-- ============================================================
alter table firmen_dokumente add column if not exists mitarbeiter_anzahl integer check (mitarbeiter_anzahl is null or (mitarbeiter_anzahl >= 0 and mitarbeiter_anzahl <= 100000));

-- ------------------------------------------------------------
-- phase-161-firmen-dokumente-mindestlohn
-- ------------------------------------------------------------
-- ============================================================
-- Phase 161: Unternehmensdokumente – Haekchen "Mindestlohn bestaetigt" (Bescheinigung Lohnbuero)
-- Rein additiv. In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausfuehren (nach phase-160).
-- ============================================================
alter table firmen_dokumente add column if not exists mindestlohn_bestaetigt boolean;

-- ------------------------------------------------------------
-- phase-162-fremdangebote
-- ------------------------------------------------------------
-- ============================================================
-- Phase 162: Angebote von Nachunternehmern (Fremdangebote) je Baustelle
-- Rein additiv. In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausfuehren.
-- Zugriff nur ueber die API (Admin + Disposition); das Original-PDF liegt im privaten Bucket fremdangebote.
-- ============================================================
create table if not exists fremd_angebote (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  bezeichnung text not null,
  positionen jsonb not null default '[]'::jsonb,
  hinweise jsonb not null default '[]'::jsonb,
  aufschlag_prozent numeric(6,2) not null default 0 check (aufschlag_prozent >= 0 and aufschlag_prozent <= 500),
  angebotsnummer text,
  zahlungsbedingung text,
  gueltig_bis date,
  file_path text,
  file_name text,
  status text not null default 'entwurf' check (status in ('entwurf','beauftragt','freigemeldet')),
  beauftragt_am timestamptz,
  freigemeldet_am timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table fremd_angebote enable row level security;
create index if not exists idx_fremd_angebote_project on fremd_angebote(project_id);

insert into storage.buckets (id, name, public)
values ('fremdangebote', 'fremdangebote', false)
on conflict (id) do update set public = false;

-- ------------------------------------------------------------
-- phase-163-freimeldungen
-- ------------------------------------------------------------
-- ============================================================
-- Phase 163: Freimeldung über den QR-Code am Gerüst
-- Der Auftraggeber meldet auf der Seite der Baustellenmappe (QR-Code, ohne Login), ab wann das Gerüst
-- bzw. ein Bereich frei ist. Die Meldung landet beim Betrieb und wird dort bestätigt oder abgelehnt.
-- Nichts wird dadurch automatisch abgebaut oder abgerechnet.
-- Rein additiv. Einmalig im Supabase Dashboard -> SQL Editor ausführen (Master UND Kunden-Instanz).
-- ============================================================

CREATE TABLE IF NOT EXISTS public.project_freimeldungen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  name text NOT NULL,
  bereich text,
  frei_ab date NOT NULL,
  bemerkung text,
  status text NOT NULL DEFAULT 'neu' CHECK (status IN ('neu', 'bestaetigt', 'abgelehnt')),
  created_at timestamptz NOT NULL DEFAULT now(),
  bearbeitet_at timestamptz,
  bearbeitet_von uuid
);

CREATE INDEX IF NOT EXISTS idx_project_freimeldungen_projekt ON public.project_freimeldungen (project_id, status, created_at DESC);

-- Zugriff nur über den Server (Service-Rolle)
ALTER TABLE public.project_freimeldungen ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------
-- phase-164-materialvermietung
-- ------------------------------------------------------------
-- Phase 164: Materialvermietung. Rein additiv. Vor dem Deploy der App im Supabase SQL-Editor ausführen.
--
-- Material aus dem eigenen Lager oder Fremdmaterial an Kunden vermieten: Entwurf mit Kunde, Mietzeit, Positionen und
-- Preismodellen je Position (Woche, Monat, Tag, Pauschale). Bundle 1 legt nur das Datenmodell und den Zugang an;
-- Lager-Reservierung, Rechnung und Nachberechnung kommen in weiteren Phasen.

create sequence if not exists public.materialvermietung_nr_seq;

-- Status der Vermietung:
--   entwurf      – in Bearbeitung
--   angeboten    – Mietangebot ist an den Kunden raus (PDF)
--   aktiv        – Material ist raus, Mietzeit läuft
--   zurueckgegeben – Material ist wieder im Lager (Rückgabe erfasst), Rechnung noch offen
--   abgerechnet  – Rechnung ist erstellt
create table if not exists public.material_rentals (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  nummer text not null unique default ('MR-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.materialvermietung_nr_seq')::text, 5, '0')),
  status text not null default 'entwurf' check (status in ('entwurf', 'angeboten', 'aktiv', 'zurueckgegeben', 'abgerechnet')),
  customer_id uuid references public.customers(id),
  customer_name text not null check (length(btrim(customer_name)) > 0),
  customer_address text,
  ansprechpartner text,
  -- Mietzeit (vorgesehen). Beginn ist Pflicht, Ende ist Vorplanung; die Rechnung fußt später auf dem tatsächlichen Ende.
  mietbeginn date not null default current_date,
  mietende_vorgesehen date,
  mietende_tatsaechlich date,
  lagerort_id uuid references public.lagerorte(id),
  uebergabe text not null default 'abholung' check (uebergabe in ('abholung', 'lieferung')),
  zahlungsziel_tage integer not null default 14 check (zahlungsziel_tage between 0 and 120),
  bemerkung text,
  tax_rate numeric(5,2) not null default 19 check (tax_rate in (0, 7, 19)),
  -- Positionen:
  -- [{"kategorie":"lager|fremd","inventory_id":"…?","sku":"…","bezeichnung":"…","einheit":"Stk.","menge":20,
  --   "preismodell":"woche|monat|tag|pauschale","preis":1.20}]
  -- preis = Preis je Einheit und Zeiteinheit (bzw. Pauschale für die gesamte Mietzeit).
  positions jsonb not null default '[]'::jsonb check (jsonb_typeof(positions) = 'array'),
  -- Zwischenstand bei „vorgesehener“ Mietzeit; die endgültige Summe steht später auf der Rechnung.
  netto_vorschau numeric(12,2) not null default 0,
  invoice_id uuid references public.invoices(id),
  invoice_number text,
  angebot_path text, -- Mietangebot als PDF (Bundle 2)
  angeboten_am timestamptz,
  aktiviert_am timestamptz,
  zurueckgegeben_am timestamptz,
  abgerechnet_am timestamptz
);
create index if not exists idx_material_rentals_status on public.material_rentals (status, created_at desc);
create index if not exists idx_material_rentals_kunde on public.material_rentals (customer_id);

create or replace function public.material_rentals_schutz() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'entwurf' then raise exception 'Nur Entwürfe einer Materialvermietung können gelöscht werden.'; end if;
    return old;
  end if;
  if old.status = 'abgerechnet' and (
       new.positions is distinct from old.positions or new.customer_name is distinct from old.customer_name or new.customer_id is distinct from old.customer_id
       or new.netto_vorschau is distinct from old.netto_vorschau or new.tax_rate is distinct from old.tax_rate
       or new.lagerort_id is distinct from old.lagerort_id or new.mietbeginn is distinct from old.mietbeginn
       or new.mietende_tatsaechlich is distinct from old.mietende_tatsaechlich) then
    raise exception 'Eine abgerechnete Materialvermietung kann nicht mehr geändert werden.';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_material_rentals_schutz on public.material_rentals;
create trigger trg_material_rentals_schutz before update or delete on public.material_rentals for each row execute function public.material_rentals_schutz();

alter table public.material_rentals enable row level security;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-164-materialvermietung', 'Materialvermietung: material_rentals (Bundle 1 von 5)')
on conflict (name) do nothing;

-- Prüfung
select table_name as eintrag from information_schema.tables where table_schema = 'public' and table_name = 'material_rentals';

-- ------------------------------------------------------------
-- phase-165-vermietung-abrechnung
-- ------------------------------------------------------------
-- Phase 165: Mietrechnungen zur Materialvermietung (je Abrechnungszeitraum eine Rechnung, Bis-Datum frei wählbar). Rein additiv.
-- Vor dem Deploy der App im Supabase SQL-Editor ausführen (je Mandant). Voraussetzung: phase-164-materialvermietung.

create table if not exists public.material_rental_abrechnungen (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid,
  rental_id uuid not null references public.material_rentals(id),
  von date not null,
  bis date not null,
  wochen integer not null check (wochen >= 0),
  netto numeric(12,2) not null,
  invoice_id uuid references public.invoices(id),
  invoice_number text,
  check (bis >= von)
);
create index if not exists idx_material_rental_abrechnungen_rental on public.material_rental_abrechnungen (rental_id, bis);
alter table public.material_rental_abrechnungen enable row level security;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-165-vermietung-abrechnung', 'Materialvermietung: Mietrechnungen je Zeitraum (material_rental_abrechnungen)')
on conflict (name) do nothing;

select table_name as eintrag from information_schema.tables where table_schema = 'public' and table_name = 'material_rental_abrechnungen';

-- ------------------------------------------------------------
-- phase-166-nummernkreise-anbindung
-- ------------------------------------------------------------
-- Phase 166: Nummernkreise – Felder für Baustelle (BV), Angebot (AN), Auftragsbestätigung (AB) in projects.data,
-- und eigene Spalte arbeitsauftrags_nr an dispo_einsaetze. Rein additiv.

-- Arbeitsauftrag (AR): eine eigene Spalte je Einsatz, damit die Nummer in der Disposition sichtbar ist.
alter table public.dispo_einsaetze add column if not exists arbeitsauftrags_nr text;
create index if not exists idx_dispo_einsaetze_arbeitsauftrag on public.dispo_einsaetze (arbeitsauftrags_nr) where arbeitsauftrags_nr is not null;

-- Baustelle (BV), Angebot (AN), Auftragsbestätigung (AB) liegen in projects.data (bauvorhabenNr, angebotNr, auftragsbestaetigungNr).
-- Dort muss nichts hinzugefügt werden, weil data bereits ein jsonb ist.

insert into public.schema_migrationen (name, bemerkung)
values ('phase-166-nummernkreise-anbindung', 'Nummernkreise angebunden: AR an dispo_einsaetze, BV/AN/AB in projects.data')
on conflict (name) do nothing;

-- ------------------------------------------------------------
-- phase-167-zahlungsbedingungen
-- ------------------------------------------------------------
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

-- ------------------------------------------------------------
-- phase-168-belegvorlagen
-- ------------------------------------------------------------
-- Phase 168: Belegvorlagen – zentrale Textbausteine für Angebot, Auftragsbestätigung und Lieferschein.
--
-- Rein additiv. Angebots-Vortext wird nach Kundenart (gewerblich/privat) ausgewählt. Die Auftragsbestätigung
-- bekommt eigene Textblöcke (Begleittext, Diebstahl-Hinweis, Parabolspiegel-Hinweis, Grußformel). Der
-- Lieferschein bekommt einen Begleittext.
--
-- Zusätzlich: bestellnummer (Kunden-Bestellnummer) am Projekt, damit sie bei der Auftragsannahme hinterlegt
-- und bei der Auftragsbestätigung ausgegeben werden kann.

alter table public.company_settings add column if not exists angebotstext_gewerblich text;
alter table public.company_settings add column if not exists angebotstext_privat     text;
alter table public.company_settings add column if not exists ab_begleittext          text;
alter table public.company_settings add column if not exists ab_hinweis_diebstahl    text;
alter table public.company_settings add column if not exists ab_hinweis_parabolspiegel text;
alter table public.company_settings add column if not exists ab_grussformel          text;
alter table public.company_settings add column if not exists lieferschein_begleittext text;

alter table public.projects add column if not exists bestellnummer text;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-168-belegvorlagen', 'Belegvorlagen – Angebots-/AB-/Lieferschein-Vortexte zentral; Bestellnummer am Projekt')
on conflict (name) do nothing;

-- ------------------------------------------------------------
-- phase-169-belegvorlagen-maker
-- ------------------------------------------------------------
-- Phase 169: Belegvorlagen-Maker. Rein additiv.
--
-- Je Dokumentart (Angebot gewerblich/privat, Auftragsbestätigung mit/ohne Bestellnummer, Lieferschein, Rechnung)
-- wird eine Vorlage als JSON gespeichert: Einleitung, Hinweisblöcke, Schlusstext, hervorgehobener Satz, Fußhinweis,
-- Sachbearbeiter-Zeilen und Schalter für feste Abschnitte (Auf-/Abschläge, Abzüglich Rechnungen,
-- Rechnungs- und Zahlungsaufstellung, Unterschriftszeile).
-- Die Vorlage kann aus einer hochgeladenen Datei übernommen und danach frei bearbeitet werden.
-- Ohne gespeicherte Vorlage gelten weiter die Textfelder aus Phase 168.

alter table public.company_settings add column if not exists belegvorlagen jsonb;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-169-belegvorlagen-maker', 'Belegvorlagen je Dokumentart als JSON (company_settings.belegvorlagen)')
on conflict (name) do nothing;

-- ------------------------------------------------------------
-- phase-170-zahlungsbedingungen-liste
-- ------------------------------------------------------------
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

-- ------------------------------------------------------------
-- phase-171-ausschreibungen
-- ------------------------------------------------------------
-- ============================================================
-- Phase 171: Ausschreibungsmanagement, Paket 1 (Import und Übersicht). Rein additiv.
-- Eine Ausschreibung mit ihren Dateien (Formblätter, GAEB, Pläne, Statik, Texte). Die Dateien liegen im privaten Bucket
-- „ausschreibungen“. Zugriff nur über die API (Admin + Disposition).
-- ============================================================
create table if not exists public.ausschreibungen (
  id uuid primary key default gen_random_uuid(),
  titel text not null,
  vergabenummer text,
  auftraggeber text,
  massnahme text,
  leistung text,
  angebotsfrist timestamp,
  bindefrist date,
  status text not null default 'in_bearbeitung' check (status in ('in_bearbeitung','abgegeben','beauftragt','nicht_erhalten','verworfen')),
  notiz text,
  paket_name text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.ausschreibungen enable row level security;

create table if not exists public.ausschreibung_dateien (
  id uuid primary key default gen_random_uuid(),
  ausschreibung_id uuid not null references public.ausschreibungen(id) on delete cascade,
  name text not null,
  ordner text not null default '',
  groesse bigint not null default 0,
  pfad text not null,
  hochgeladen boolean not null default false,
  kategorie text not null default 'sonstiges' check (kategorie in ('formular','gaeb','vergabe','plan','statik','foto','termine','sonstiges')),
  behandlung text not null default 'lesen' check (behandlung in ('ausfuellen','gaeb','lesen')),
  abgabe text not null default 'keine' check (abgabe in ('pflicht','bedarf','verlangen','keine')),
  separat boolean not null default false,
  formblatt text,
  felder integer not null default 0,
  hinweis text,
  status text not null default 'offen' check (status in ('offen','in_arbeit','fertig','nicht_noetig')),
  sortierung integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.ausschreibung_dateien enable row level security;
create index if not exists idx_ausschreibung_dateien_ausschreibung on public.ausschreibung_dateien(ausschreibung_id);
create index if not exists idx_ausschreibungen_frist on public.ausschreibungen(angebotsfrist);

insert into storage.buckets (id, name, public)
values ('ausschreibungen', 'ausschreibungen', false)
on conflict (id) do update set public = false;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-171-ausschreibungen', 'Ausschreibungsmanagement Paket 1: Ausschreibungen, Dateien, privater Bucket')
on conflict (name) do nothing;

-- ------------------------------------------------------------
-- phase-172-ausschreibung-formulare
-- ------------------------------------------------------------
-- Phase 172: Ausschreibungsmanagement, Paket 2 (Formulare ausfüllen). Rein additiv.
-- ausschreibung_dateien.werte:     eingetragene Werte eines Word-Formulars (Feldnummer → Text bzw. angekreuzt)
-- company_settings.bieterprofil:   Angaben des Betriebs, die nur Ausschreibungen brauchen (Handelsregister, Registergericht, Fax, …)

alter table public.ausschreibung_dateien add column if not exists werte jsonb;
alter table public.company_settings add column if not exists bieterprofil jsonb;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-172-ausschreibung-formulare', 'Ausschreibungsmanagement Paket 2: Formularwerte je Datei, Bieterprofil')
on conflict (name) do nothing;

-- ------------------------------------------------------------
-- phase-173-ausschreibung-gaeb
-- ------------------------------------------------------------
-- Phase 173: Ausschreibungsmanagement, Paket 3 (GAEB kalkulieren). Rein additiv.
-- ausschreibung_dateien.summe_netto: Angebotssumme netto des kalkulierten Leistungsverzeichnisses (für Übersicht und Angebotsschreiben).
-- Die Einheitspreise je Position liegen in ausschreibung_dateien.werte (Phase 172).

alter table public.ausschreibung_dateien add column if not exists werte jsonb;
alter table public.ausschreibung_dateien add column if not exists summe_netto numeric(14,2);

insert into public.schema_migrationen (name, bemerkung)
values ('phase-173-ausschreibung-gaeb', 'Ausschreibungsmanagement Paket 3: Angebotssumme des Leistungsverzeichnisses')
on conflict (name) do nothing;

-- ------------------------------------------------------------
-- phase-174-ausschreibung-abgabe
-- ------------------------------------------------------------
-- Phase 174: Ausschreibungsmanagement, Paket 5 (strenge Abgabe, Freigabe, Vergabeplattform, Abgabebeleg). Rein additiv.
-- ausschreibungen.plattform_url     Adresse der Ausschreibung auf der Vergabeplattform (zum direkten Öffnen)
-- ausschreibungen.freigabe_von/_am  Freigabe des Angebots durch die Geschäftsführung; wird bei jeder späteren Änderung an den Unterlagen aufgehoben
-- ausschreibungen.beleg_pfad/_name  Abgabebeleg (Eingangsbestätigung der Vergabeplattform) im privaten Speicher „ausschreibungen“
-- ausschreibungen.abgegeben_am      Zeitpunkt der Abgabe
-- ausschreibung_dateien.nicht_noetig_grund  Begründung, wenn eine Unterlage als „nicht nötig“ markiert wird

alter table public.ausschreibungen add column if not exists plattform_url text;
alter table public.ausschreibungen add column if not exists freigabe_von text;
alter table public.ausschreibungen add column if not exists freigabe_am timestamptz;
alter table public.ausschreibungen add column if not exists beleg_pfad text;
alter table public.ausschreibungen add column if not exists beleg_name text;
alter table public.ausschreibungen add column if not exists abgegeben_am timestamptz;
alter table public.ausschreibung_dateien add column if not exists nicht_noetig_grund text;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-174-ausschreibung-abgabe', 'Ausschreibungsmanagement Paket 5: strenge Abgabe, Freigabe, Vergabeplattform, Abgabebeleg')
on conflict (name) do nothing;

-- ------------------------------------------------------------
-- phase-175-freie-angebote
-- ------------------------------------------------------------
-- ============================================================
-- Phase 175: Freies Angebot (Angebot ohne Aufmaß: frei geschriebene Positionen, Pauschalen, Miete als Eventualposition)
-- Rein additiv. In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausfuehren.
-- Zugriff nur ueber die API (Admin + Disposition).
-- ============================================================
create table if not exists freie_angebote (
  id uuid primary key default gen_random_uuid(),
  nummer text not null,
  customer_id uuid references customers(id) on delete set null,
  project_id uuid references projects(id) on delete set null,
  objekt text,
  datum date not null default current_date,
  gueltig_bis date,
  sachbearbeiter text,
  einleitung text,
  positionen jsonb not null default '[]'::jsonb,
  schlusstext text,
  zahlungsbedingung text,
  ust_satz numeric(5,2) not null default 19 check (ust_satz >= 0 and ust_satz <= 30),
  netto numeric(14,2) not null default 0,
  status text not null default 'entwurf' check (status in ('entwurf','versendet','angenommen','abgelehnt')),
  versendet_am timestamptz,
  versendet_an text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table freie_angebote enable row level security;
create index if not exists idx_freie_angebote_customer on freie_angebote(customer_id);
create index if not exists idx_freie_angebote_project on freie_angebote(project_id);
create index if not exists idx_freie_angebote_nummer on freie_angebote(nummer);

insert into public.schema_migrationen (name, bemerkung)
values ('phase-175-freie-angebote', 'Freies Angebot: Positionen frei schreiben, Eventualpositionen, Umsatzsteuersatz, Versand')
on conflict (name) do nothing;

-- ------------------------------------------------------------
-- phase-176-freie-angebote-auftrag
-- ------------------------------------------------------------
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

-- ------------------------------------------------------------
-- phase-177-freie-angebote-rechnungen
-- ------------------------------------------------------------
-- Phase 177: Freie Angebote – Rechnungen merken, die aus dem Angebot erstellt wurden (zeigt in Faktura, was noch abzurechnen ist)
-- Additiv und wiederholbar: kann gefahrlos mehrfach ausgeführt werden.
alter table public.freie_angebote add column if not exists rechnungen jsonb not null default '[]'::jsonb;

-- ------------------------------------------------------------
-- phase-178-ausschreibung-ausgefuellte-datei
-- ------------------------------------------------------------
-- Phase 178: Ausschreibungsmanagement – ausgefüllte Fassung einer Unterlage hochladen (z. B. ein außerhalb ausgefülltes PDF-Formblatt).
-- Rein additiv. Das Original bleibt erhalten; im Abgabepaket wird die ausgefüllte Fassung verwendet.
-- ausschreibung_dateien.ausgefuellt_pfad/_name/_groesse/_am  die hochgeladene Fassung im privaten Speicher „ausschreibungen“

alter table public.ausschreibung_dateien add column if not exists ausgefuellt_pfad text;
alter table public.ausschreibung_dateien add column if not exists ausgefuellt_name text;
alter table public.ausschreibung_dateien add column if not exists ausgefuellt_groesse bigint;
alter table public.ausschreibung_dateien add column if not exists ausgefuellt_am timestamptz;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-178-ausschreibung-ausgefuellte-datei', 'Ausschreibungsmanagement: ausgefüllte Fassung einer Unterlage hochladen')
on conflict (name) do nothing;

-- ------------------------------------------------------------
-- phase-178-lieferschein-unterschrift
-- ------------------------------------------------------------
-- ============================================================
-- Phase 178: Lieferschein vor Ort unterschreiben
--
-- Zeitpunkt der Unterschrift am Lieferschein. Die Unterschrift selbst (signature_data_url) und der Name
-- (signed_by_name) gibt es seit Phase 37. Rein additiv, mehrfach ausführbar.
-- Einmalig im Supabase Dashboard -> SQL Editor ausführen.
-- ============================================================

ALTER TABLE delivery_notes ADD COLUMN IF NOT EXISTS signed_at timestamptz;

-- Bereits unterschriebene Lieferscheine bekommen als Zeitpunkt ihr Erstellungsdatum
UPDATE delivery_notes SET signed_at = created_at WHERE signature_data_url IS NOT NULL AND signed_at IS NULL;

-- ------------------------------------------------------------
-- phase-180-fahrerkarte
-- ------------------------------------------------------------
-- Phase 180: Fahrerkarte (digitaler Tachograf) mit Ablaufdatum beim Mitarbeiter, neben dem Führerschein.
-- Rein additiv. Im Supabase SQL Editor ausführen (mehrfaches Ausführen ist unschädlich).

alter table public.employees add column if not exists fahrerkarte_gueltig_bis date;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-180-fahrerkarte', 'Mitarbeiter: Fahrerkarte mit Ablaufdatum (Frist-Erinnerung wie beim Führerschein)')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- phase-181-fahrerkarte-nummer
-- ------------------------------------------------------------
-- Phase 181: Fahrerkarte – Kartennummer beim Mitarbeiter (neben dem Ablaufdatum aus phase-180).
-- Rein additiv. Im Supabase SQL Editor ausführen (mehrfaches Ausführen ist unschädlich).

alter table public.employees add column if not exists fahrerkarte_nummer text;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-181-fahrerkarte-nummer', 'Mitarbeiter: Kartennummer der Fahrerkarte')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- phase-182-fahrzeug-dokument-art
-- ------------------------------------------------------------
-- Phase 182: Prüfungen & Fristen – Dokumente nach Art ablegen (Vertrag/Leasing, Versicherung).
-- Rein additiv. Leer = „Weitere Dokumente“ wie bisher. Im Supabase SQL Editor ausführen (mehrfaches Ausführen ist unschädlich).

alter table public.fahrzeug_dokumente add column if not exists art text;
alter table public.fahrzeug_dokumente drop constraint if exists fahrzeug_dokumente_art_check;
alter table public.fahrzeug_dokumente add constraint fahrzeug_dokumente_art_check check (art is null or art in ('vertrag', 'versicherung'));

insert into public.schema_migrationen (name, bemerkung)
values ('phase-182-fahrzeug-dokument-art', 'Prüfungen & Fristen: Dokumente als Vertrag/Leasing oder Versicherung ablegen')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- phase-183-a1-bescheinigung
-- ------------------------------------------------------------
-- Phase 183: Mitarbeiter-Dokumente – neue Kategorie „a1“ (A1-Bescheinigung mit Ablaufdatum).
-- Rein additiv. Im Supabase SQL Editor ausführen (mehrfaches Ausführen ist unschädlich).

alter table public.employee_documents drop constraint if exists employee_documents_kategorie_check;
alter table public.employee_documents add constraint employee_documents_kategorie_check
  check (kategorie in ('personalien','lehrgang','g_untersuchung','fuehrerschein','sonstiges','vertrag','unterweisung','geschenk','a1'));

insert into public.schema_migrationen (name, bemerkung)
values ('phase-183-a1-bescheinigung', 'Mitarbeiter-Dokumente: Kategorie A1-Bescheinigung')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- phase-184-rwe-modul
-- ------------------------------------------------------------
-- Phase 184: RWE-Modul (Rahmenpreisliste, Einsätze mit SES-Daten, Regiezettel). Rein additiv, mehrfaches Ausführen ist unschädlich.
-- Das Modul bleibt unsichtbar, bis es mit dem Freischalt-Befehl am Ende aktiviert wird (nur in der Datenbank des jeweiligen Kunden).

create table if not exists public.rwe_modul (
  id boolean primary key default true check (id),
  aktiv boolean not null default false
);

create table if not exists public.rwe_leistungen (
  id uuid primary key default gen_random_uuid(),
  leistungsnr text not null unique,
  leistungstext text not null,
  einheit text not null default 'STD',
  einzelpreis numeric(12,2) not null default 0 check (einzelpreis >= 0),
  art text not null default 'sonstige' check (art in ('stunden', 'anfahrt', 'sonstige')),
  aktiv boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.rwe_einsaetze (
  id uuid primary key default gen_random_uuid(),
  projekt_id uuid references public.projects(id) on delete set null,
  ses_nr text,
  bestellposition text,
  werk text,
  zeitraum_von date,
  zeitraum_bis date,
  kontierung text,
  bemerkung text,
  status text not null default 'offen' check (status in ('offen', 'erfasst', 'abgerechnet')),
  created_at timestamptz not null default now()
);

create table if not exists public.rwe_einsatz_positionen (
  id uuid primary key default gen_random_uuid(),
  einsatz_id uuid not null references public.rwe_einsaetze(id) on delete cascade,
  sort integer not null default 0,
  leistungsnr text not null,
  leistungstext text not null,
  einheit text not null default 'STD',
  einzelpreis numeric(12,2) not null default 0,
  art text not null default 'sonstige' check (art in ('stunden', 'anfahrt', 'sonstige')),
  menge_manuell numeric(12,2) check (menge_manuell is null or menge_manuell >= 0)
);

create table if not exists public.rwe_regiezettel (
  id uuid primary key default gen_random_uuid(),
  einsatz_id uuid not null references public.rwe_einsaetze(id) on delete cascade,
  datum date not null default current_date,
  mitarbeiter text,
  stunden numeric(8,2) not null default 0 check (stunden >= 0),
  anfahrten numeric(6,2) not null default 0 check (anfahrten >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_rwe_positionen_einsatz on public.rwe_einsatz_positionen (einsatz_id, sort);
create index if not exists idx_rwe_regiezettel_einsatz on public.rwe_regiezettel (einsatz_id, datum);

alter table public.rwe_modul enable row level security;
alter table public.rwe_leistungen enable row level security;
alter table public.rwe_einsaetze enable row level security;
alter table public.rwe_einsatz_positionen enable row level security;
alter table public.rwe_regiezettel enable row level security;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-184-rwe-modul', 'RWE-Modul: Rahmenpreisliste, Einsätze, Regiezettel')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Startwerte aus dem ersten LAB (nur falls noch nicht vorhanden):
insert into public.rwe_leistungen (leistungsnr, leistungstext, einheit, einzelpreis, art) values
  ('3108451000', 'LV-Mischstundensatz -BW', 'STD', 48.00, 'stunden'),
  ('3108451058', 'LV-Mischstds.-An/Abreis-P VI -BW', 'ST', 99.00, 'anfahrt')
on conflict (leistungsnr) do nothing;

-- Freischalten (nur dort ausführen, wo das Modul sichtbar sein soll):
-- insert into public.rwe_modul (id, aktiv) values (true, true) on conflict (id) do update set aktiv = true;

-- ------------------------------------------------------------
-- phase-185-rwe-preisliste
-- ------------------------------------------------------------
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


select 'Teil 1 fertig – jetzt Teil 2 einfuegen' as hinweis;
