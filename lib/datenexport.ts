import { zipSync, strToU8, type Zippable } from 'fflate'

// ============================================================
// SCAFFOLD OS – Datenexport (Phase 224)
//
// Der Kunde kann seine Daten jederzeit selbst aus der Software ziehen:
// je Bereich oder alles auf einmal, als ZIP mit einer CSV-Datei je Tabelle.
// Das ist die Absicherung dafür, dass der Kunde seine Daten behält,
// auch wenn der Anbieter ausfällt (Vertrag § 8 Abs. 5).
//
// Reine Logik (Bereiche, CSV, ZIP). Das Laden der Zeilen kommt von außen
// (Route /api/datenexport), damit alles ohne Datenbank testbar ist.
//
// Bewusst NICHT enthalten: Tabellen mit Zugangsschlüsseln, Links mit
// Zugriffstoken, Postfach-Zugangsdaten und rein technische Tabellen.
// Als PDF enthalten sind die Rechnungen; weitere PDF-Dokumente und der Dateispeicher noch nicht.
// ============================================================

export interface ExportBereich {
  key: string
  label: string
  beschreibung: string
  tabellen: string[]
}

export const EXPORT_BEREICHE: ExportBereich[] = [
  { key: 'kunden', label: 'Kunden', beschreibung: 'Kunden, Ansprechpartner, E-Mails, Unterlagen, Besuche', tabellen: ['customers', 'customer_contacts', 'customer_emails', 'kunden_unterlagen', 'besuche', 'vermittler'] },
  { key: 'angebote', label: 'Anfragen und Angebote', beschreibung: 'Externe Anfragen, freie und fremde Angebote, Ausschreibungen, Leistungskatalog', tabellen: ['externe_anfragen', 'externe_anfragen_protokoll', 'freie_angebote', 'fremd_angebote', 'ausschreibungen', 'leistungskatalog', 'textbausteine', 'lead_termine'] },
  { key: 'rechnungen', label: 'Rechnungen und Zahlungen', beschreibung: 'Rechnungen, Entwürfe, Zahlungen, Versand, Eingangsrechnungen, Buchhaltung', tabellen: ['invoices', 'invoice_drafts', 'invoice_payments', 'invoice_dispatches', 'invoice_attachments', 'invoice_archive', 'invoice_counters', 'eingangsrechnungen', 'abrechnung_historie', 'abrechnung_m2', 'abrechnungsposten', 'buchhaltung_buchungen', 'buchhaltung_konten', 'zahlungswarnung_log', 'steuerberater_pakete', 'number_series'] },
  { key: 'projekte', label: 'Projekte und Baustellen', beschreibung: 'Projekte, Bauphasen, Genehmigungen, Medien, Regieberichte, Nachunternehmer', tabellen: ['projects', 'project_assignments', 'project_events', 'project_freimeldungen', 'project_genehmigungen', 'project_media', 'project_meldungen', 'project_statiker', 'project_versions', 'projekt_lv', 'projekt_vermittler', 'regieberichte', 'subcontractors', 'subcontractor_entries', 'statik_dokumente', 'statik_status', 'geruest_abschnitte', 'geruest_abschnitt_ereignisse', 'delivery_notes'] },
  { key: 'cad', label: 'CAD und Aufmaß', beschreibung: 'CAD-Projekte und -Stände', tabellen: ['cad_projekte', 'cad_projekt_staende', 'cad_projekt_verknuepfung_log', 'cad_projektnummer_log', 'cad_projektnummer_verwendung'] },
  { key: 'material', label: 'Material und Lager', beschreibung: 'Bestand, Lagerorte, Bewegungen, Miete, Verkauf, Katalog', tabellen: ['inventory', 'inventory_transactions', 'site_stock', 'bestand', 'lagerorte', 'bewegungsarten', 'material_kategorien', 'material_abschnitte', 'materialbelege', 'materialbeleg_positionen', 'material_rentals', 'material_rental_abrechnungen', 'material_sales', 'miet_preisliste', 'lieferanten_bestellungen', 'katalog_artikel', 'katalog_artikel_historie', 'hersteller', 'geruestsysteme', 'datenblaetter', 'gewicht_messungen'] },
  { key: 'fahrzeuge', label: 'Fahrzeuge und Touren', beschreibung: 'Fahrzeuge, Fahrer, Touren, Transporte, Disposition, Kolonnen', tabellen: ['fahrzeuge', 'vehicles', 'fahrzeug_dokumente', 'fahrzeug_fristen', 'drivers', 'tours', 'tour_plans', 'tour_assignments', 'tour_stops', 'transport_orders', 'kolonnen', 'taeglicher_einsatz', 'dispo_einsaetze', 'dispo_einsatz_ressourcen', 'dispo_aufgaben', 'dispo_ausnahmen', 'dispo_sperren', 'dispo_materialbewegungen', 'dispo_aenderungen', 'gps_tracking'] },
  { key: 'personal', label: 'Personal und Zeiten', beschreibung: 'Mitarbeiter, Löhne, Urlaub, Abwesenheiten, Zeiterfassung, Spesen', tabellen: ['employees', 'employee_personal', 'employee_akte_info', 'employee_notes', 'employee_skills', 'employee_wages', 'employee_konditionen', 'employee_sonderzahlungen', 'employee_sachbezuege', 'employee_fahrtgeld', 'employee_darlehen', 'employee_darlehen_ereignisse', 'employee_pfaendungen', 'employee_urlaubsanspruch', 'employee_urlaubsuebertrag', 'employee_documents', 'employee_erstellte_dokumente', 'payroll_documents', 'personalfragebogen', 'personal_erinnerungen', 'absences', 'time_entries', 'zeit_abschnitte', 'zeit_lauf', 'spesen_saetze', 'spesen_tage', 'lohn_saetze', 'pfaendung_grenzen', 'pfaendung_monate', 'betriebsferien', 'betriebskalender', 'profiles'] },
  { key: 'organisation', label: 'Organisation und Einstellungen', beschreibung: 'Firmenprofil, Dokumentvorlagen, Aufgaben, Kalender, Firmendokumente', tabellen: ['company_settings', 'dokument_vorlagen', 'firmen_dokumente', 'aufgaben', 'kalender_termine', 'kalender_teilnehmer', 'email_log'] },
]

/** Tabellen, die nie exportiert werden: Zugangsschlüssel, Zugriffs-Links, Postfach-Zugangsdaten, rein Technisches. */
export const NICHT_EXPORTIERT = [
  'email_accounts', 'project_access_tokens', 'project_mappe_links', 'project_stand_links', 'project_view_links',
  'anfrage_zugaenge', 'invoice_pruef_links', 'cockpit_zugriff', 'demo_ip_sperre', 'schema_migrationen', 'faktura_idempotenz',
  'faktura_migration_protokoll', 'ki_jobs', 'nwd_jobs', 'subscriptions', 'tenants', 'import_laeufe', 'import_protokolle', 'import_zeilen',
  'delivery_note_counters', 'anmeldeprotokoll', 'aenderungsprotokoll',
]

export function bereichVon(key: string): ExportBereich | null {
  return EXPORT_BEREICHE.find(b => b.key === key) || null
}

/** Tabellen eines Bereichs, oder alle Bereiche bei „alles“. */
export function tabellenFuer(key: string): string[] | null {
  if (key === 'alles') return EXPORT_BEREICHE.flatMap(b => b.tabellen)
  return bereichVon(key)?.tabellen || null
}

// ─── CSV ───

function zelle(v: unknown): string {
  if (v === null || v === undefined) return ''
  if (typeof v === 'number') return Number.isFinite(v) ? String(v).replace('.', ',') : ''
  if (typeof v === 'boolean') return v ? 'ja' : 'nein'
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v)
  // Zeilenumbrüche bleiben erhalten (in Anführungszeichen erlaubt), Anführungszeichen werden verdoppelt.
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** CSV mit Semikolon, Komma-Dezimal, Spalten = Vereinigung aller Schlüssel (erste Zeile zuerst). Ohne BOM. */
export function zeilenZuCsv(zeilen: Record<string, unknown>[]): string {
  const spalten: string[] = []
  const gesehen = new Set<string>()
  for (const z of zeilen) for (const k of Object.keys(z)) if (!gesehen.has(k)) { gesehen.add(k); spalten.push(k) }
  const out = [spalten.map(zelle).join(';')]
  for (const z of zeilen) out.push(spalten.map(k => zelle(z[k])).join(';'))
  return out.join('\r\n')
}

// ─── ZIP ───

export type TabellenErgebnis =
  | { status: 'ok'; zeilen: Record<string, unknown>[]; gekuerzt?: boolean }
  | { status: 'fehlt' }
  | { status: 'fehler'; meldung: string }

export interface ExportErgebnis { zip: Uint8Array; berichte: { tabelle: string; status: string; zeilen: number }[] }

/** Zusätzliche Dateien (z. B. Rechnungs-PDFs). Pfad im ZIP → Inhalt. `hinweise` landen in der LIESMICH. */
export interface ZusatzErgebnis { dateien: Record<string, Uint8Array>; hinweise: string[] }
export type ZusatzLader = (bereichKey: string) => Promise<ZusatzErgebnis>

/**
 * Baut das ZIP. ladeTabelle liefert die Zeilen einer Tabelle (oder „fehlt“, wenn es sie in dieser Datenbank nicht gibt).
 * Leere Tabellen kommen nicht ins ZIP, stehen aber in der LIESMICH.
 */
export async function baueExportZip(
  bereichKey: string,
  ladeTabelle: (tabelle: string) => Promise<TabellenErgebnis>,
  jetzt: Date = new Date(),
  ladeZusatz?: ZusatzLader,
): Promise<ExportErgebnis | null> {
  const tabellen = tabellenFuer(bereichKey)
  if (!tabellen) return null
  const dateien: Zippable = {}
  const berichte: ExportErgebnis['berichte'] = []
  const BOM = '\uFEFF'

  for (const t of [...new Set(tabellen)]) {
    if (NICHT_EXPORTIERT.includes(t)) continue
    const r = await ladeTabelle(t)
    if (r.status === 'fehlt') { berichte.push({ tabelle: t, status: 'nicht vorhanden', zeilen: 0 }); continue }
    if (r.status === 'fehler') { berichte.push({ tabelle: t, status: `Fehler: ${r.meldung}`, zeilen: 0 }); continue }
    if (r.zeilen.length === 0) { berichte.push({ tabelle: t, status: 'leer', zeilen: 0 }); continue }
    dateien[`${t}.csv`] = strToU8(BOM + zeilenZuCsv(r.zeilen))
    berichte.push({ tabelle: t, status: r.gekuerzt ? 'gekürzt (Zeilengrenze erreicht)' : 'ok', zeilen: r.zeilen.length })
  }

  let zusatzHinweise: string[] = []
  if (ladeZusatz) {
    try {
      const z = await ladeZusatz(bereichKey)
      for (const [pfad, inhalt] of Object.entries(z.dateien)) dateien[pfad] = inhalt
      zusatzHinweise = z.hinweise
    } catch (e) {
      zusatzHinweise = [`Zusätzliche Dateien konnten nicht erstellt werden: ${e instanceof Error ? e.message : 'Fehler'}`]
    }
  }

  const stand = jetzt.toLocaleString('de-DE', { timeZone: 'Europe/Berlin' })
  const liesmich = [
    'SCAFFOLD OS – Datenexport',
    `Stand: ${stand}`,
    `Bereich: ${bereichKey === 'alles' ? 'alle Bereiche' : bereichVon(bereichKey)?.label}`,
    '',
    'Format: eine CSV-Datei je Tabelle, Trennzeichen Semikolon, Zeichensatz UTF-8 mit BOM (Excel öffnet sie direkt),',
    'Dezimalzahlen mit Komma, Datumsangaben im Format JJJJ-MM-TT, Listen und Verschachteltes als JSON-Text.',
    'Die Spaltennamen sind die Feldnamen der Datenbank.',
    '',
    'Nicht enthalten: Zugangsschlüssel, Zugriffs-Links, Postfach-Zugangsdaten und technische Hilfstabellen.',
    'Rechnungen liegen zusätzlich als PDF-Dateien im Ordner rechnungen-pdf (Bereich Rechnungen und Zahlungen bzw. alle Daten).',
    'Nicht enthalten: im Dateispeicher abgelegte Dateien (Fotos, hochgeladene Dokumente, Mitarbeiter- und Firmendokumente) sowie',
    'weitere PDF-Dokumente (z. B. Angebote, Lieferscheine). Diese sind nicht Teil dieses Exports.',
    ...zusatzHinweise,
    '',
    'Tabellen:',
    ...berichte.map(b => `- ${b.tabelle}: ${b.status}${b.zeilen ? ` (${b.zeilen} Zeilen)` : ''}`),
  ].join('\r\n')
  dateien['LIESMICH.txt'] = strToU8(liesmich)

  return { zip: zipSync(dateien, { level: 6 }), berichte }
}
