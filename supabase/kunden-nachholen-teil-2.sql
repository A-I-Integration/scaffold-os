-- ============================================================
-- SCAFFOLD OS – Kunden-Instanz auf den aktuellen Stand bringen (Teil 2 von 3)
-- Zweck: Eine neue Kunden-Datenbank (angelegt aus supabase/kunden-schema.sql, Stand Dump
-- Anfang Dezember 2026) bekommt hier alle SQL-Phasen, die danach dazukamen (ab phase-153).
-- Ausfuehren: Supabase Dashboard der KUNDEN-Instanz -> SQL Editor -> alles einfuegen -> Run.
-- Reihenfolge: erst Teil 1, dann Teil 2, dann Teil 3.
-- Mehrfach ausfuehrbar (jede Phase prueft vor dem Anlegen; Fehlerfall: einfach nochmal ausfuehren).
-- NICHT in der Hauptdatenbank (scaffoldos.de) oder bei Spanier & Bichler ausfuehren – dort sind die Phasen schon eingespielt.
-- Enthalten in diesem Teil: phase-186-rwe-termine, phase-187-rwe-ises-rechnung, phase-188-pruefung-termine, phase-189-vorlage-anlage, phase-191-rwe-gutschrift, phase-192-herstellerverkauf, phase-193-herstellerverkauf-texte, phase-194-datenblaetter, phase-195-fahrtgeld, phase-196-katalog-freitext, phase-197-betriebsferien, phase-198-firma-fussangaben, phase-199-fuehrerschein-module, phase-200-freie-angebote-anlage, phase-201-kostenstelle, phase-202-tages-soll, phase-203-kunden-zusatzfelder, phase-204-zeit-kuerzung, phase-205-projekt-archiv, phase-206-gehalt-als-lohnart, phase-207-aufgabe-erledigt-notiz, phase-208-portal-link-ansprechpartner, phase-209-katalog-artikelnummer, phase-210-materialverkauf-ab, phase-210-textbausteine, phase-211-arbeitgeberdarlehen, phase-211-freie-angebote-mengen-ca, phase-212-darlehen-aussetzung, phase-212-freie-angebote-auftragserteilung, phase-212-urlaub-uebertrag, phase-213-angenommene-angebote-beauftragt, phase-213-datenblaetter-art, phase-214-miet-preisliste, phase-214b-miet-preisliste-daten
-- ============================================================

-- ------------------------------------------------------------
-- phase-186-rwe-termine
-- ------------------------------------------------------------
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

-- ------------------------------------------------------------
-- phase-187-rwe-ises-rechnung
-- ------------------------------------------------------------
-- Phase 187: RWE – iSES-Beleg und Rechnungsentwurf am Einsatz. Rein additiv, mehrfaches Ausführen ist unschädlich.
-- NUR in der Datenbank des jeweiligen Kunden ausführen (Spanier & Bichler: Projekt scaffold-os-spanier-bichler).

alter table public.rwe_einsaetze add column if not exists ises_status text;
alter table public.rwe_einsaetze add column if not exists ises_netto numeric(12,2);
alter table public.rwe_einsaetze add column if not exists rechnungs_entwurf_id uuid;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-187-rwe-ises-rechnung', 'RWE: iSES-Status und Netto sowie Rechnungsentwurf am Einsatz')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- phase-188-pruefung-termine
-- ------------------------------------------------------------
-- Prüfungen & Fristen: Termin (Datum, Werkstatt/Prüfstelle, Fahrer) je Frist
-- Rein additiv: nur neue, leere Spalten. Vorhandene Daten bleiben unberührt.
-- Bitte NUR im Supabase-Projekt der jeweiligen Instanz ausführen.

alter table public.fahrzeug_fristen add column if not exists termin_datum date;
alter table public.fahrzeug_fristen add column if not exists termin_uhrzeit text;
alter table public.fahrzeug_fristen add column if not exists termin_ort text;
alter table public.fahrzeug_fristen add column if not exists termin_fahrer_id uuid;
alter table public.fahrzeug_fristen add column if not exists termin_sperre_id uuid;
alter table public.fahrzeug_fristen add column if not exists termin_fahrer_aufgabe_id uuid;

create index if not exists fahrzeug_fristen_termin_idx on public.fahrzeug_fristen (termin_datum);

insert into public.schema_migrationen (name, bemerkung)
values ('phase-188-pruefung-termine', 'Prüfungen & Fristen: Termin mit Werkstatt/Prüfstelle, Fahrer und Disposition-Sperre')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: erwartet 6 Zeilen
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'fahrzeug_fristen' and column_name like 'termin_%' order by column_name;

-- ------------------------------------------------------------
-- phase-189-vorlage-anlage
-- ------------------------------------------------------------
-- Dokumentvorlagen: neue Art "Anlage zum Arbeitsvertrag" und die beiden Texte von Spanier & Bichler (Abmahnung, Alkohol- und Drogenverbot)
-- Mehrfach ausfuehrbar. Bestehende, schon befuellte Vorlagen werden NICHT ueberschrieben.
-- NUR im Supabase-Projekt scaffold-os-spanier-bichler (wyslnsfmoquxvjkkjeds) ausfuehren.

do $$
declare r record;
begin
  for r in
    select conrelid::regclass as t, conname
    from pg_constraint
    where contype = 'c'
      and conrelid in ('public.dokument_vorlagen'::regclass, 'public.employee_erstellte_dokumente'::regclass)
      and pg_get_constraintdef(oid) like '%abmahnung%'
  loop
    execute format('alter table %s drop constraint %I', r.t, r.conname);
  end loop;
end $$;

alter table public.dokument_vorlagen add constraint dokument_vorlagen_art_check
  check (art in ('arbeitsvertrag_befristet', 'arbeitsvertrag_unbefristet', 'unterweisung', 'kuendigung', 'arbeitgeberdarlehen', 'abmahnung', 'anlage_arbeitsvertrag'));
alter table public.employee_erstellte_dokumente add constraint employee_erstellte_dokumente_art_check
  check (art in ('arbeitsvertrag_befristet', 'arbeitsvertrag_unbefristet', 'unterweisung', 'kuendigung', 'arbeitgeberdarlehen', 'abmahnung', 'anlage_arbeitsvertrag'));

insert into public.dokument_vorlagen (art, inhalt) values
('abmahnung', $vorlage${{name}}
{{strasse}}
{{plz}} {{ort}}

{{heute}}

Betreff: Abmahnung

Sehr geehrte/r {{name}},

wegen des nachfolgend näher dargestellten Verhaltens Ihrerseits und dem daraus resultierenden massiven Verstoßes gegen Ihre arbeitsvertraglichen Verpflichtungen uns gegenüber sprechen wir Ihnen hiermit

eine Abmahnung

aus.

Gegenstand der von uns hier ausgesprochenen Verwarnung ist der Ihnen hinreichend bekannte Sachverhalt wie folgt:

Entsprechend des mit Ihnen geschlossenen Arbeitsvertrages haben Sie die Pflicht, nach Maßgabe von Betriebsanweisungen und unter Berücksichtigung der betriebsüblichen Arbeitszeiten und der Personaleinsatzpläne Ihre Arbeit pünktlich anzutreten.

Am __________ und am __________ sind Sie ohne Rücksprache mit der Geschäftsleitung zu halten, d. h. ohne Genehmigung, von der Arbeit ferngeblieben. Sie haben sich auch in keinster Weise bei der Geschäftsleitung abgemeldet.

In der vergangenen Zeit kam es bereits mehrfach vor, dass Sie Ihre Arbeit nicht pünktlich angetreten haben.

Ein derartiges vertragswidriges Verhalten wird von uns indes nicht hingenommen und kann auch nicht ohne Konsequenzen bleiben. Wir sind zur Aufrechterhaltung und zur reibungslosen Führung unseres Betriebs unbedingt auf zuverlässige und verantwortungsbewusste Mitarbeiter angewiesen, die sich der Tragweite ihres Handelns bewusst sind. Unentschuldigtes Fernbleiben von der Arbeit führt zu einer nachhaltigen Schädigung unseres Unternehmens und kann im schlimmsten Fall sogar zu Auftragsverlusten oder Schadensersatzverpflichtungen gegenüber unseren Kunden führen.

Des Weiteren führte Ihr Verhalten zu großem Unmut bei Ihren Kollegen.

Aufgrund Ihres Verhaltens war bzw. ist es notwendig, die vorstehende Abmahnung auszusprechen und Sie auf diesem Wege anzuhalten, mit sofortiger Wirkung Ihren arbeitsvertraglichen Verpflichtungen uneingeschränkt ordnungsgemäß nachzukommen.

Sollten Sie gegen klare Arbeitsanweisungen und/oder arbeitsvertragliche Verpflichtungen auch nur ein einziges Mal verstoßen, sehen wir uns gezwungen, Ihnen eine fristlose Kündigung auszusprechen.

Mit freundlichen Grüßen

Jeanette Spanier-Stark & Sebastian Bichler$vorlage$),
('anlage_arbeitsvertrag', $vorlage${{name}}
{{strasse}}
{{plz}} {{ort}}

{{heute}}

Betreff: Anlage 1 zum Arbeitsvertrag: Alkohol- und Drogenverbot

Sehr geehrte Mitarbeiter,

Errichtung eines generellen Alkohol- und Drogenverbots

§ 1 Regelungsgegenstand

Gegenstand dieser Betriebsvereinbarung ist die Errichtung eines generellen Alkohol- und Drogenverbots auf dem Betriebsgelände und Baustellen der Firma. Zur Gewährleistung der Sicherheit der Mitarbeiter/innen und der betrieblichen Anlagen ist es erforderlich, eine verbindliche Regelung für alle Mitarbeiter/-innen zu schaffen.

§ 2 Alkohol- und Drogenverbot

1. Um die mit dem Alkohol- und Drogengenuss verbundenen Gefahren für die Sicherheit der Mitarbeiter/-innen und der betrieblichen Anlagen zu vermeiden, ist es verboten,
• im alkoholisierten Zustand oder unter Drogeneinfluss in die Firma zu kommen,
• alkoholische Getränke, zum Beispiel Bier oder Spirituosen, oder Drogen in die Firma mitzubringen, um diese während der Fahrt oder während der Arbeitszeit zu sich zu nehmen,
• Alkohol in der Firma zu trinken oder zu verteilen oder Drogen zu sich zu nehmen während der Arbeitszeit.
2. Das Alkohol- und Drogenverbot besteht von Arbeitsbeginn bis Arbeitsende, einschließlich der Pausen innerhalb und außerhalb des Betriebsgeländes.
3. Mitarbeiter/-innen, die Alkohol oder Drogen zu sich genommen haben, dürfen nicht beschäftigt werden. Für die Zeiten des alkoholbedingten Arbeitsausfalls wird kein Arbeitsentgelt gezahlt.

§ 3 Aufgaben des Arbeitgebers, der Vorgesetzten

1. Der Arbeitgeber sowie alle Mitarbeiter/-innen in Vorgesetztenfunktion sind angewiesen, jeglichen Alkoholgenuss oder Drogenkonsum in der Firma zu unterbinden. Wird ein Mitarbeiter/eine Mitarbeiterin im alkoholisierten Zustand oder unter Drogeneinfluss am Arbeitsplatz oder auf dem Betriebsgelände angetroffen, so ist er/sie von seinem/ihrer Vorgesetzten vom Arbeitsplatz zu entfernen.
2. Die Vorgesetzten haben darauf hinzuwirken, dass auch keine alkoholischen Getränke sowie Drogen am Arbeitsplatz, in den Aufenthaltsräumen oder in Schränken verwahrt werden. Hierzu sind in begründeten Verdachtsfällen Stichproben zulässig.
3. Alle Vorgesetzten haben in den Fällen, in denen ein begründeter Verdacht des Alkohol- oder Drogenkonsums besteht, die Pflicht, den/die unmittelbaren Vorgesetzten des betroffenen Mitarbeiters/der betroffenen Mitarbeiterin zu informieren.

§ 4 Verdachtsfälle und Beschäftigungsverbot

1. Mitarbeiter/-innen, die Alkohol oder Drogen zu sich genommen haben oder bei denen ein begründeter Verdacht des Alkoholkonsums besteht, dürfen nicht beschäftigt werden. Sie sind von ihrem/ihrer Vorgesetzten vom Arbeitsplatz zu entfernen.
2. Ein begründeter Verdacht auf Alkoholkonsum besteht vor allem bei
• starkem Alkoholgeruch (Alkoholfahne),
• unsicherem Gang,
• lallender Sprache,
• oder anderen Verhaltensweisen, die einen Rückschluss auf Alkohol- oder Drogenkonsum zulassen oder dazu führen, dass der/die Mitarbeiter/-in zurzeit nicht uneingeschränkt einsetzbar ist.
3. Sofern der/die Mitarbeiter/-in seine/ihre Arbeit nicht wieder kurzfristig aufnehmen kann, wird er/sie auf seine/ihre Kosten nach Hause befördert.
4. Der/die unmittelbare Vorgesetzte des betroffenen Mitarbeiters/der betroffenen Mitarbeiterin hat dafür Sorge zu tragen, dass sich der/die angetrunkene Mitarbeiter/-in nicht ohne Begleitung auf dem Firmengelände bewegt.

§ 5 Durchführung von Alkohol- oder Drogenkontrollen

1. Bei begründetem Verdacht einer Einschränkung der Arbeitsfähigkeit hat der/die betroffene Mitarbeiter/-in die Pflicht, seinerseits/ihrerseits die Umstände seiner/ihrer Arbeitsfähigkeit bzw. Arbeitsunfähigkeit klären zu helfen.
2. Mitarbeiter/-innen unter Verdacht des Alkohol- oder Drogeneinflusses können sich deshalb einem Alkohol- oder Drogentest unterziehen (Atem-Alkohol-Messgerät oder amtliche Blutentnahme mit Untersuchung auf Blutalkohol oder Drogen).
3. Der/die Mitarbeiter/-in kann verlangen, dass er/sie das Atem-Alkohol-Messgerät nur in Gegenwart eines Beamten/einer Beamtin des Gewerbeaufsichtsamts oder des Amtes für Arbeitsschutz betätigt.
4. Erklärt sich der/die Mitarbeiter/-in zu einem Bluttest bereit, so kann er/sie einen Arzt der eigenen Wahl benennen. Benennt der/die Mitarbeiter/-in keinen eigenen Arzt, der bereit ist, den Bluttest innerhalb von 30 Minuten durchzuführen, ist die Firma berechtigt, einen Arzt/eine Ärztin nach seiner/ihrer Wahl zu bestimmen.

§ 6 Arbeitsrechtliche Konsequenzen

1. Für die Zeit eines Alkohol- oder drogenbedingten Arbeitsausfalls wird kein Arbeitsentgelt gezahlt.
2. Bei einem Verstoß gegen diese Betriebsvereinbarung erhält der/die Mitarbeiter/-in eine Abmahnung.
3. In schweren Fällen oder in Wiederholungsfällen kann dem/der Mitarbeiter/-in ordentlich fristgemäß oder außerordentlich fristlos gekündigt werden.
4. Darüber hinausgehende Schadenersatzansprüche des Arbeitgebers für Schäden, die von dem/der Mitarbeiter/-in im alkoholisierten Zustand verursacht wurden, können daneben geltend gemacht werden.

§ 7 In-Kraft-Treten und Kündigung

1. Diese Betriebsvereinbarung tritt mit der Unterzeichnung in Kraft.
2. Ihre Bestimmungen gelten bis zum Abschluss einer neuen Betriebsvereinbarung weiter. Nach Eingang der Kündigung sind deshalb unverzüglich Verhandlungen über eine neue Betriebsvereinbarung aufzunehmen.

Für die Geschäftsleitung                              Mitarbeiter

______________________                          ________________________
Jeanette Spanier-Stark$vorlage$)
on conflict (art) do update set inhalt = excluded.inhalt, updated_at = now()
  where public.dokument_vorlagen.inhalt = '';

insert into public.schema_migrationen (name, bemerkung)
values ('phase-189-vorlage-anlage', 'Dokumentvorlagen: Art Anlage zum Arbeitsvertrag, Texte Abmahnung und Alkohol-/Drogenverbot')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: erwartet 2 Zeilen (abmahnung, anlage_arbeitsvertrag) mit Textlaenge > 0
select art, char_length(inhalt) as zeichen from public.dokument_vorlagen where art in ('abmahnung', 'anlage_arbeitsvertrag') order by art;

-- ------------------------------------------------------------
-- phase-191-rwe-gutschrift
-- ------------------------------------------------------------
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

-- ------------------------------------------------------------
-- phase-192-herstellerverkauf
-- ------------------------------------------------------------
-- ============================================================
-- Phase 192: Herstellerverkauf (Material direkt vom Hersteller) mit Angebotsablauf
-- Angebot -> versendet -> angenommen -> Rechnung. Liegt im Menü unter Abrechnung & Finanzen, nicht im Lager.
-- Rein additiv und wiederholbar. Voraussetzung: phase-147. In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausführen.
-- art              'lager' (bisheriger Materialverkauf im Lager) oder 'hersteller'
-- angebot_status   nur bei 'hersteller': null (noch kein Angebot versendet), 'versendet', 'angenommen', 'abgelehnt'
-- ============================================================
alter table public.material_sales add column if not exists art text not null default 'lager';
alter table public.material_sales add column if not exists angebot_status text;
alter table public.material_sales add column if not exists angebot_versendet_am timestamptz;
alter table public.material_sales add column if not exists angenommen_am timestamptz;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'material_sales_art_check') then
    alter table public.material_sales add constraint material_sales_art_check check (art in ('lager', 'hersteller'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'material_sales_angebot_status_check') then
    alter table public.material_sales add constraint material_sales_angebot_status_check check (angebot_status is null or angebot_status in ('versendet', 'angenommen', 'abgelehnt'));
  end if;
end $$;

create index if not exists idx_material_sales_art on public.material_sales (art, created_at desc);

insert into public.schema_migrationen (name, bemerkung)
values ('phase-192-herstellerverkauf', 'Herstellerverkauf: art und Angebotsstatus an material_sales')
on conflict (name) do nothing;

-- Prüfung: vier neue Spalten müssen erscheinen
select column_name as eintrag from information_schema.columns
where table_schema = 'public' and table_name = 'material_sales' and column_name in ('art', 'angebot_status', 'angebot_versendet_am', 'angenommen_am')
order by column_name;

-- ------------------------------------------------------------
-- phase-193-herstellerverkauf-texte
-- ------------------------------------------------------------
-- ============================================================
-- Phase 193: Herstellerverkauf – Lieferzeit und Hinweise (z. B. Entladung) für das Angebot
-- Rein additiv und wiederholbar. Voraussetzung: phase-147 (und phase-192). In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausführen.
-- ============================================================
alter table public.material_sales add column if not exists lieferzeit text;
alter table public.material_sales add column if not exists hinweise text;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-193-herstellerverkauf-texte', 'Herstellerverkauf: Lieferzeit und Hinweise an material_sales')
on conflict (name) do nothing;

select column_name as eintrag from information_schema.columns
where table_schema = 'public' and table_name = 'material_sales' and column_name in ('lieferzeit', 'hinweise')
order by column_name;

-- ------------------------------------------------------------
-- phase-194-datenblaetter
-- ------------------------------------------------------------
-- ============================================================
-- Phase 194: Datenblaetter / Aufbauanleitungen der Hersteller (z. B. Layher) einmal ablegen und im Angebot als Download-Link mitschicken
-- Rein additiv und wiederholbar. In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausfuehren.
-- Zugriff nur ueber die API (Admin + Disposition). Die Dateien liegen im Bucket datenblaetter (Herstellerunterlagen, oeffentlicher Link mit nicht erratbarem Namen).
-- ============================================================
create table if not exists public.datenblaetter (
  id uuid primary key default gen_random_uuid(),
  bezeichnung text not null,
  file_name text not null,
  storage_path text not null unique,
  groesse_bytes bigint,
  created_by uuid,
  created_at timestamptz not null default now()
);
alter table public.datenblaetter enable row level security;

insert into storage.buckets (id, name, public, file_size_limit)
values ('datenblaetter', 'datenblaetter', true, 52428800)
on conflict (id) do update set public = true, file_size_limit = 52428800;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-194-datenblaetter', 'Datenblaetter-Ablage fuer Herstellerverkauf')
on conflict (name) do nothing;

select 'tabelle datenblaetter' as eintrag where to_regclass('public.datenblaetter') is not null
union all
select 'bucket datenblaetter' where exists (select 1 from storage.buckets where id = 'datenblaetter');

-- ------------------------------------------------------------
-- phase-195-fahrtgeld
-- ------------------------------------------------------------
-- Phase 195: Fahrtgeld Wohnung - Betrieb je Mitarbeiter
--  Je Mitarbeiter: Fahrtgeld an/aus, Entfernung (einfache Strecke in km), Hin- und Rueckweg ja/nein.
--  Der Kilometersatz kommt aus den bestehenden Lohn-Einstellungen (lohn_saetze, Schluessel kilometergeld).
--  Gezaehlt werden nur Tage mit gebuchter Arbeitszeit (time_entries).
-- Mehrfach ausfuehrbar. In beiden Supabase-Projekten ausfuehren (Master und scaffold-os-spanier-bichler).

create table if not exists public.employee_fahrtgeld (
  employee_id uuid primary key references public.employees(id) on delete cascade,
  aktiv boolean not null default false,
  hin_rueck boolean not null default true,
  entfernung_km numeric(7,1) check (entfernung_km is null or (entfernung_km >= 0 and entfernung_km <= 1000)),
  entfernung_manuell boolean not null default false,
  berechnet_aus text,
  berechnet_am timestamptz,
  updated_by uuid,
  updated_at timestamptz not null default now()
);
alter table public.employee_fahrtgeld enable row level security;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-195-fahrtgeld', 'Fahrtgeld je Mitarbeiter: Tabelle employee_fahrtgeld')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: erwartet 1
select count(*) as tabelle from information_schema.tables where table_schema = 'public' and table_name = 'employee_fahrtgeld';

-- ------------------------------------------------------------
-- phase-196-katalog-freitext
-- ------------------------------------------------------------
-- Phase 196: Leistungskatalog - Freitext beim Einfuegen
--  Eintraege mit freitext = true bekommen beim Einfuegen in ein Dokument ein Feld fuer einen individuellen Text
--  (z. B. Sondernutzung Stadt Trier: Strasse, Zeitraum). Das Haeckchen setzt man in Datenpflege -> Leistungskatalog.
-- Mehrfach ausfuehrbar. In beiden Supabase-Projekten ausfuehren.

alter table public.leistungskatalog add column if not exists freitext boolean not null default false;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-196-katalog-freitext', 'Leistungskatalog: Spalte freitext')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: erwartet 1
select count(*) as spalte from information_schema.columns where table_schema = 'public' and table_name = 'leistungskatalog' and column_name = 'freitext';

-- ------------------------------------------------------------
-- phase-197-betriebsferien
-- ------------------------------------------------------------
-- Phase 197: Betriebsferien (Rundmail an Kunden mit laufenden Auftraegen, Text fuer die Outlook-Abwesenheitsnotiz)
-- Eine Zeile je Instanz. Mehrfach ausfuehrbar. In beiden Supabase-Projekten ausfuehren.

create table if not exists public.betriebsferien (
  id uuid primary key default gen_random_uuid(),
  von date not null,
  bis date not null,
  wieder_ab date not null,
  rundmail_betreff text not null,
  rundmail_text text not null,
  abwesenheit_text text not null default '',
  versendet_am timestamptz,
  versendet_anzahl integer,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  check (bis >= von and wieder_ab > bis)
);
alter table public.betriebsferien enable row level security;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-197-betriebsferien', 'Betriebsferien: Tabelle betriebsferien')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: erwartet 1
select count(*) as tabelle from information_schema.tables where table_schema = 'public' and table_name = 'betriebsferien';

-- ------------------------------------------------------------
-- phase-198-firma-fussangaben
-- ------------------------------------------------------------
-- Firmenprofil: Fax, Handelsregister und Geschaeftsfuehrer fuer die Fusszeile (Einstellungen -> Dokumente, Anordnung "Mit Registerzeile").
-- Rein additiv, mehrfach ausfuehrbar. In BEIDEN Supabase-Projekten ausfuehren (Master und Kunde).

alter table public.company_settings add column if not exists fax text;
alter table public.company_settings add column if not exists handelsregister text;
alter table public.company_settings add column if not exists geschaeftsfuehrer text;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-198-firma-fussangaben', 'Firmenprofil: fax, handelsregister, geschaeftsfuehrer fuer die Fusszeile')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: soll 3 liefern
select count(*) from information_schema.columns
where table_schema = 'public' and table_name = 'company_settings' and column_name in ('fax', 'handelsregister', 'geschaeftsfuehrer');

-- ------------------------------------------------------------
-- phase-199-fuehrerschein-module
-- ------------------------------------------------------------
-- Phase 199: LKW-Module (Berufskraftfahrer-Qualifikation, Schlüsselzahl 95) mit eigenem Ablaufdatum beim Mitarbeiter.
-- Das Datum des Führerscheins selbst bleibt in license_expires. Rein additiv, mehrfaches Ausführen ist unschädlich.

alter table public.employees add column if not exists fuehrerschein_module_gueltig_bis date;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-199-fuehrerschein-module', 'Mitarbeiter: LKW-Module (alle 5 Jahre) mit eigenem Ablaufdatum, Frist-Erinnerung wie beim Führerschein')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: muss 1 liefern
select count(*) as spalte_da from information_schema.columns
where table_schema = 'public' and table_name = 'employees' and column_name = 'fuehrerschein_module_gueltig_bis';

-- ------------------------------------------------------------
-- phase-200-freie-angebote-anlage
-- ------------------------------------------------------------
-- Phase 200: Freies Angebot: eine Anlage (PDF, z. B. ein Fremdangebot) beim Angebot ablegen und beim Versand mitschicken.
-- Rein additiv. In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausführen (mehrfaches Ausführen ist unschädlich).
alter table public.freie_angebote add column if not exists anlage_pfad text;
alter table public.freie_angebote add column if not exists anlage_name text;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-200-freie-angebote-anlage', 'Freies Angebot: eine PDF-Anlage ablegen und beim E-Mail-Versand anhängen (keine Wirkung auf die Abrechnung)')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: muss 2 liefern
select count(*) as spalten_da from information_schema.columns
where table_schema = 'public' and table_name = 'freie_angebote' and column_name in ('anlage_pfad', 'anlage_name');

-- ------------------------------------------------------------
-- phase-201-kostenstelle
-- ------------------------------------------------------------
-- Phase 201: Kostenstelle (Büro oder Lager) beim Mitarbeiter im Personalstamm.
-- Rein additiv, mehrfaches Ausführen ist unschädlich. In Master UND jeder Kunden-Instanz ausführen.
alter table public.employee_personal add column if not exists kostenstelle text;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'employee_personal_kostenstelle_check') then
    alter table public.employee_personal add constraint employee_personal_kostenstelle_check check (kostenstelle is null or kostenstelle in ('buero','lager'));
  end if;
end $$;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-201-kostenstelle', 'Mitarbeiter: Kostenstelle Büro oder Lager im Personalstamm')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: muss 1 liefern
select count(*) as spalte_da from information_schema.columns
where table_schema = 'public' and table_name = 'employee_personal' and column_name = 'kostenstelle';

-- ------------------------------------------------------------
-- phase-202-tages-soll
-- ------------------------------------------------------------
-- Phase 202: Soll-Stunden je Wochentag beim Mitarbeiter (Tagesübersicht der Zeiterfassung).
-- Beispiel: {"mo":8,"di":8,"mi":8,"do":8,"fr":7}. Leer = es gilt Wochenstunden ÷ 5.
-- Rein additiv, mehrfaches Ausführen ist unschädlich. In Master UND jeder Kunden-Instanz ausführen.
alter table public.employees add column if not exists tages_soll jsonb;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-202-tages-soll', 'Mitarbeiter: Soll-Stunden je Wochentag für die Tagesübersicht')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: muss 1 liefern
select count(*) as spalte_da from information_schema.columns
where table_schema = 'public' and table_name = 'employees' and column_name = 'tages_soll';

-- ------------------------------------------------------------
-- phase-203-kunden-zusatzfelder
-- ------------------------------------------------------------
-- Phase 203: Zusatzfelder beim Kunden: Mobil, Webseite, Branche, Anrede (z. B. aus dem Import der Altsoftware).
-- Rein additiv, mehrfaches Ausführen ist unschädlich. In Master UND jeder Kunden-Instanz ausführen.
alter table public.customers add column if not exists mobil text;
alter table public.customers add column if not exists webseite text;
alter table public.customers add column if not exists branche text;
alter table public.customers add column if not exists anrede text;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-203-kunden-zusatzfelder', 'Kunden: Mobil, Webseite, Branche, Anrede')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: muss 4 liefern
select count(*) as spalten_da from information_schema.columns
where table_schema = 'public' and table_name = 'customers' and column_name in ('mobil', 'webseite', 'branche', 'anrede');

-- ------------------------------------------------------------
-- phase-204-zeit-kuerzung
-- ------------------------------------------------------------
-- Phase 204: Stundenkürzung am Tag mit internem Grund
--  time_entries.hours bleibt die gebuchte Zeit NACH der Kürzung (Lohn, Soll, Steuerberater rechnen damit).
--  kuerzung_stunden = abgezogene Stunden, kuerzung_grund = nur für Admin/Disposition sichtbar.
-- Mehrfach ausführbar. In beiden Supabase-Projekten ausführen.

alter table public.time_entries add column if not exists kuerzung_stunden numeric(5,2) not null default 0;
alter table public.time_entries add column if not exists kuerzung_grund text;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-204-zeit-kuerzung', 'Zeiterfassung: Stundenkürzung mit internem Grund')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: erwartet 2
select count(*) as spalten from information_schema.columns where table_schema = 'public' and table_name = 'time_entries' and column_name in ('kuerzung_stunden', 'kuerzung_grund');

-- ------------------------------------------------------------
-- phase-205-projekt-archiv
-- ------------------------------------------------------------
-- Phase 205: Projekte archivieren (nach Schlussrechnung), jederzeit rückgängig machbar.
-- Nur eine Spalte; nichts wird gelöscht. NULL = nicht archiviert.
alter table public.projects add column if not exists archiviert_am timestamptz;
create index if not exists projects_archiviert_am_idx on public.projects (archiviert_am) where archiviert_am is not null;

-- ------------------------------------------------------------
-- phase-206-gehalt-als-lohnart
-- ------------------------------------------------------------
-- Phase 206: Monatsgehalt als zweite Lohnart neben dem Stundenlohn (Bereich Personal, Reiter "Lohn & Konditionen")
-- Einmalig im Supabase Dashboard -> SQL Editor ausfuehren (idempotent, mehrfach ausfuehrbar). Je Mandant (Datenbank) einmal.
--
-- Bestehende Eintraege bleiben unveraendert Stundenlohn. Ein Gehalts-Eintrag speichert das Monatsgehalt und keinen Stundenlohn.
-- Fuer die Lohnkosten je Baustelle rechnet die App das Gehalt ueber die Wochenstunden des Mitarbeiters in einen Stundenwert um.
alter table public.employee_wages add column if not exists lohnart text not null default 'stunde';
alter table public.employee_wages add column if not exists monatsgehalt numeric(10,2);
alter table public.employee_wages alter column stundenlohn drop not null;
alter table public.employee_wages drop constraint if exists employee_wages_lohnart_check;
alter table public.employee_wages add constraint employee_wages_lohnart_check check (
  (lohnart = 'stunde' and stundenlohn is not null and monatsgehalt is null)
  or (lohnart = 'gehalt' and monatsgehalt is not null and monatsgehalt > 0 and monatsgehalt <= 100000 and stundenlohn is null)
);

-- ------------------------------------------------------------
-- phase-207-aufgabe-erledigt-notiz
-- ------------------------------------------------------------
-- Phase 207: Notiz beim Erledigen einer Aufgabe ("Was wurde erledigt, wo ist es hinterlegt?")
-- Einmalig im Supabase Dashboard -> SQL Editor ausfuehren (idempotent, mehrfach ausfuehrbar). Je Mandant (Datenbank) einmal.
alter table public.aufgaben add column if not exists erledigt_notiz text;

-- ------------------------------------------------------------
-- phase-208-portal-link-ansprechpartner
-- ------------------------------------------------------------
-- Phase 208: Portal-Zugangslink mit eigenem Ansprechpartner (z. B. ein Link je Bauleiter des Kunden)
-- Einmalig im Supabase Dashboard -> SQL Editor ausfuehren (idempotent, mehrfach ausfuehrbar). Je Mandant (Datenbank) einmal.
-- Name, E-Mail und Telefon vom Link ersetzen im Portal-Formular die Angaben aus den Kundenstammdaten.
-- Die Bestaetigung mit der Referenznummer geht an die E-Mail-Adresse, die im Formular steht.
alter table public.anfrage_zugaenge add column if not exists ansprechpartner text;
alter table public.anfrage_zugaenge add column if not exists ansprechpartner_email text;
alter table public.anfrage_zugaenge add column if not exists ansprechpartner_telefon text;

-- ------------------------------------------------------------
-- phase-209-katalog-artikelnummer
-- ------------------------------------------------------------
-- Phase 209: Leistungskatalog - Artikelnummer
--  Optionale Artikelnummer je Katalogeintrag (z. B. 4917.300). Sie erscheint auf der Rechnung in der Spalte "Art.-Nr.",
--  wenn sie bei der Position steht, und laesst sich je Position loeschen (z. B. bei Verkauf von gebrauchtem Material).
-- Mehrfach ausfuehrbar. In jedem Mandanten-Supabase-Projekt ausfuehren.

alter table public.leistungskatalog add column if not exists artikelnummer text;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-209-katalog-artikelnummer', 'Leistungskatalog: Spalte artikelnummer')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- phase-210-materialverkauf-ab
-- ------------------------------------------------------------
-- Materialverkauf: Nummer der Auftragsbestätigung (Nummernkreis order_confirm). Je Mandant ausführen.
alter table public.material_sales add column if not exists ab_nummer text;

-- ------------------------------------------------------------
-- phase-210-textbausteine
-- ------------------------------------------------------------
-- Phase 210: Textbausteine fuer Angebotstexte
--  Eine Liste fertiger Absaetze (z. B. Hinweis zu qm-Angaben und Aufmass), die im Freien Angebot in Einleitung oder
--  Schlusstext eingefuegt werden. Pflege unter Datenpflege -> Textbausteine. Zugriff nur ueber die API-Route
--  /api/textbausteine (RLS aktiv, bewusst ohne Policies).
-- Mehrfach ausfuehrbar. In jedem Mandanten-Supabase-Projekt ausfuehren.

create table if not exists public.textbausteine (
  id uuid default gen_random_uuid() not null primary key,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  titel text not null,
  text text not null,
  sortierung integer not null default 0,
  is_active boolean not null default true
);

alter table public.textbausteine enable row level security;

-- Ein Startbaustein, nur wenn die Liste noch leer ist
insert into public.textbausteine (titel, text, sortierung)
select 'Aufmaß vor Ort (ATV 18451)', 'Die m²-Angaben sind ca.-Angaben. Ein genaues Aufmaß erfolgt vor Ort, welches zur Abrechnung dient (lt. neuer ATV 18451).', 1
where not exists (select 1 from public.textbausteine);

insert into public.schema_migrationen (name, bemerkung)
values ('phase-210-textbausteine', 'Textbausteine fuer Angebotstexte')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- phase-211-arbeitgeberdarlehen
-- ------------------------------------------------------------
-- Phase 211: Arbeitgeberdarlehen je Mitarbeiter (Bereich Personal, Reiter "Lohn & Konditionen")
-- Einmalig im Supabase Dashboard -> SQL Editor ausfuehren (idempotent, mehrfach ausfuehrbar). Je Mandant (Datenbank) einmal.
-- Zugriff nur ueber die API-Route /api/mitarbeiter-darlehen (nur Chef); RLS aktiv, bewusst ohne Policies.
--
-- employee_darlehen: das Darlehen mit Restbetrag zum Stichtag, Zinssatz (0 = zinslos), monatlicher Rate und erstem Raten-Monat.
-- employee_darlehen_ereignisse: Verlauf danach: Aufstockung, Sondertilgung, neue Rate, neuer Zinssatz (jeweils ab Datum).
-- Den aktuellen Restbetrag rechnet die App aus diesen Angaben, sie speichert ihn nicht.

create table if not exists public.employee_darlehen (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  bezeichnung text,
  start_datum date not null,
  start_betrag numeric(10,2) not null check (start_betrag > 0 and start_betrag <= 1000000),
  zinssatz numeric(5,2) not null default 0 check (zinssatz >= 0 and zinssatz <= 25),
  rate numeric(10,2) not null default 0 check (rate >= 0 and rate <= 1000000),
  rate_ab text not null check (rate_ab ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  notiz text,
  created_by uuid,
  created_at timestamptz not null default now()
);
alter table public.employee_darlehen enable row level security;
create index if not exists idx_employee_darlehen_employee on public.employee_darlehen(employee_id);

create table if not exists public.employee_darlehen_ereignisse (
  id uuid primary key default gen_random_uuid(),
  darlehen_id uuid not null references public.employee_darlehen(id) on delete cascade,
  art text not null check (art in ('aufstockung', 'sondertilgung', 'rate', 'zinssatz')),
  datum date not null,
  wert numeric(10,2) not null check (wert >= 0 and wert <= 1000000),
  notiz text,
  created_by uuid,
  created_at timestamptz not null default now()
);
alter table public.employee_darlehen_ereignisse enable row level security;
create index if not exists idx_employee_darlehen_ereignisse_darlehen on public.employee_darlehen_ereignisse(darlehen_id, datum);

insert into public.schema_migrationen (name, bemerkung)
values ('phase-211-arbeitgeberdarlehen', 'Arbeitgeberdarlehen je Mitarbeiter mit Verlauf')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- phase-211-freie-angebote-mengen-ca
-- ------------------------------------------------------------
-- Freies Angebot: Mengen sind ca.-Angaben, genaues Aufmaß folgt vor Ort. Je Mandant ausführen.
alter table public.freie_angebote add column if not exists mengen_ca boolean not null default false;

-- ------------------------------------------------------------
-- phase-212-darlehen-aussetzung
-- ------------------------------------------------------------
-- Arbeitgeberdarlehen: Rate für einen Monat aussetzen (neue Art „aussetzung“ im Verlauf).
-- Je Mandant einmal ausführen (Demo und Spanier & Bichler). Mehrfaches Ausführen schadet nicht.
do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where contype = 'c' and conrelid = 'public.employee_darlehen_ereignisse'::regclass
      and pg_get_constraintdef(oid) like '%sondertilgung%'
  loop
    execute format('alter table public.employee_darlehen_ereignisse drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.employee_darlehen_ereignisse add constraint employee_darlehen_ereignisse_art_check
  check (art in ('aufstockung', 'sondertilgung', 'rate', 'zinssatz', 'aussetzung'));

insert into public.schema_migrationen (name, bemerkung)
values ('phase-212-darlehen-aussetzung', 'Arbeitgeberdarlehen: Rate aussetzen')
on conflict (name) do nothing;

select conname, pg_get_constraintdef(oid) from pg_constraint
where conrelid = 'public.employee_darlehen_ereignisse'::regclass and contype = 'c';

-- ------------------------------------------------------------
-- phase-212-freie-angebote-auftragserteilung
-- ------------------------------------------------------------
-- Phase 212: Freies Angebot: Auftragserteilung festhalten (wie, durch wen, wann, Notiz) und die Kunden-Mail als Beleg ablegen.
-- Rein additiv. In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausführen (mehrfaches Ausführen ist unschädlich).
alter table public.freie_angebote add column if not exists annahme_art text;
alter table public.freie_angebote add column if not exists annahme_durch text;
alter table public.freie_angebote add column if not exists annahme_datum date;
alter table public.freie_angebote add column if not exists annahme_notiz text;
alter table public.freie_angebote add column if not exists annahme_beleg_pfad text;
alter table public.freie_angebote add column if not exists annahme_beleg_name text;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-212-freie-angebote-auftragserteilung', 'Freies Angebot: Auftragserteilung (Art, durch wen, Datum, Notiz) und Beleg zur Annahme')
on conflict (name) do nothing;

-- ------------------------------------------------------------
-- phase-212-urlaub-uebertrag
-- ------------------------------------------------------------
-- ============================================================
-- SCAFFOLD OS – Phase 212: Resturlaub (Übertrag aus dem Vorjahr) je Mitarbeiter
-- Pro Mitarbeiter und Jahr ein Wert: die Resttage, die am 1. Januar des Jahres zusätzlich zur Verfügung stehen.
-- Die Rundung des anteiligen Anspruchs (halbe oder ganze Tage) liegt in lohn_saetze (Schlüssel urlaub_rundung_ganz, 1 = ganze Tage).
-- Idempotent. Je Mandant einmal im SQL-Editor ausführen.
-- ============================================================
CREATE TABLE IF NOT EXISTS public.employee_urlaubsuebertrag (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  jahr        integer NOT NULL CHECK (jahr BETWEEN 2000 AND 2100),
  tage        numeric(5,1) NOT NULL CHECK (tage >= 0 AND tage <= 90),
  notiz       text,
  created_by  uuid,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (employee_id, jahr)
);
ALTER TABLE public.employee_urlaubsuebertrag ENABLE ROW LEVEL SECURITY; -- ohne Policy: nur über die API (Service Role)

insert into public.schema_migrationen (name, bemerkung)
values ('phase-212-urlaub-uebertrag', 'Resturlaub (Uebertrag) je Mitarbeiter und Jahr')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- phase-213-angenommene-angebote-beauftragt
-- ------------------------------------------------------------
-- Phase 213: Bereits angenommene freie Angebote: die zugehörige Baustelle auf Phase „Beauftragt“ setzen.
-- Bisher blieb die Baustelle bei „Anfrage“ stehen und erschien nicht unter den Projekten. Neu angenommene Angebote werden automatisch umgestellt.
-- Nur Baustellen, die noch in „Anfrage“ oder „Angebot“ stehen. In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausführen (mehrfaches Ausführen ist unschädlich).
update public.projects
set dispo_phase = 'beauftragt'
where dispo_phase in ('anfrage', 'angebot')
  and id in (select project_id from public.freie_angebote where status = 'angenommen' and project_id is not null);

insert into public.schema_migrationen (name, bemerkung)
values ('phase-213-angenommene-angebote-beauftragt', 'Angenommene freie Angebote: Baustelle auf Phase Beauftragt gesetzt')
on conflict (name) do nothing;

-- ------------------------------------------------------------
-- phase-213-datenblaetter-art
-- ------------------------------------------------------------
-- ============================================================
-- SCAFFOLD OS – Phase 213: Ablage unterscheidet Datenblätter und Aufbau- und Verwendungsanleitungen
-- Datenblätter gehen mit dem Angebot an den Kunden, die Aufbau- und Verwendungsanleitung im Auftragsfall.
-- Rein additiv und wiederholbar. Je Mandant einmal im SQL-Editor ausführen (setzt phase-194 voraus).
-- ============================================================
alter table public.datenblaetter add column if not exists art text not null default 'datenblatt';
alter table public.datenblaetter drop constraint if exists datenblaetter_art_check;
alter table public.datenblaetter add constraint datenblaetter_art_check check (art in ('datenblatt', 'anleitung'));

insert into public.schema_migrationen (name, bemerkung)
values ('phase-213-datenblaetter-art', 'Ablage: Datenblatt oder Aufbau- und Verwendungsanleitung')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- phase-214-miet-preisliste
-- ------------------------------------------------------------
-- ============================================================
-- SCAFFOLD OS – Phase 214: Mietpreisliste (Gerüste nach Standhöhe mit Staffelpreisen, Anlieferung nach Entfernung)
-- Rein additiv und wiederholbar. Je Mandant einmal im SQL-Editor ausführen. Zugriff nur über die API (Chef, Disposition).
-- ============================================================
create table if not exists public.miet_preisliste (
  id          uuid primary key default gen_random_uuid(),
  art         text not null check (art in ('geruest', 'anlieferung')),
  gruppe      text not null,
  bezeichnung text not null,
  staffel     jsonb not null default '[]'::jsonb,
  sortierung  integer not null default 0,
  created_by  uuid,
  created_at  timestamptz not null default now(),
  unique (art, gruppe, bezeichnung)
);
alter table public.miet_preisliste enable row level security;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-214-miet-preisliste', 'Mietpreisliste mit Staffelpreisen und Anlieferungszonen')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- phase-214b-miet-preisliste-daten
-- ------------------------------------------------------------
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


select 'Teil 2 fertig – jetzt Teil 3 einfuegen' as hinweis;
