// ============================================================
// SCAFFOLD OS – Ausschreibungsmanagement, Paket 1 (reine Logik, ohne Datenbank)
//
// Eine öffentliche Ausschreibung kommt als Paket von Dateien (ZIP von der Vergabeplattform): Formblätter zum Ausfüllen (Word/PDF),
// das Leistungsverzeichnis als GAEB-Datei, dazu Pläne, Statik, Fotos und Texte nur zur Information.
// Hier: jede Datei einordnen (was ist es, was ist damit zu tun), die Eckdaten aus den Texten lesen (Vergabenummer, Fristen),
// Kennzahlen für die Übersicht. Die Einordnung ist ein Vorschlag nach Dateityp, Name und Formularfeldern und in der Oberfläche änderbar.
// Es ist keine einzelne Ausschreibung fest eingebaut.
// ============================================================

export const KATEGORIEN = ['formular', 'gaeb', 'vergabe', 'plan', 'statik', 'foto', 'termine', 'sonstiges'] as const
export type Kategorie = (typeof KATEGORIEN)[number]
export const KATEGORIE_LABEL: Record<Kategorie, string> = {
  formular: 'Formular', gaeb: 'Leistungsverzeichnis (GAEB)', vergabe: 'Vergabeunterlagen', plan: 'Plan', statik: 'Statik', foto: 'Fotos / Bestand', termine: 'Bauzeitenplan', sonstiges: 'Sonstiges',
}

/** Was mit der Datei zu tun ist */
export const BEHANDLUNGEN = ['ausfuellen', 'gaeb', 'lesen'] as const
export type Behandlung = (typeof BEHANDLUNGEN)[number]
export const BEHANDLUNG_LABEL: Record<Behandlung, string> = { ausfuellen: 'Ausfüllen und zurückgeben', gaeb: 'Kalkulieren und als X84 zurückgeben', lesen: 'Nur Information' }

/** Wann die Datei abzugeben ist */
/** Ausgefüllte Fassung einer Unterlage, die hochgeladen werden darf (z. B. außerhalb ausgefülltes PDF-Formblatt oder Scan). */
export const AUSGEFUELLT_ENDUNGEN = ['pdf', 'png', 'jpg', 'jpeg'] as const
export const AUSGEFUELLT_MAX = 20 * 1024 * 1024

export const ABGABEN = ['pflicht', 'bedarf', 'verlangen', 'keine'] as const
export type Abgabe = (typeof ABGABEN)[number]
export const ABGABE_LABEL: Record<Abgabe, string> = { pflicht: 'mit dem Angebot', bedarf: 'nur bei Bedarf', verlangen: 'erst auf Verlangen der Vergabestelle', keine: 'keine Abgabe' }

export const DATEI_STATUS = ['offen', 'in_arbeit', 'fertig', 'nicht_noetig'] as const
export type DateiStatus = (typeof DATEI_STATUS)[number]
export const DATEI_STATUS_LABEL: Record<DateiStatus, string> = { offen: 'offen', in_arbeit: 'in Arbeit', fertig: 'fertig', nicht_noetig: 'nicht nötig' }

export const AUSSCHREIBUNG_STATUS = ['in_bearbeitung', 'abgegeben', 'beauftragt', 'nicht_erhalten', 'verworfen'] as const
export type AusschreibungStatus = (typeof AUSSCHREIBUNG_STATUS)[number]
/** „Auftrag nicht erhalten“ liegt im Archiv: die Ausschreibung bleibt erhalten, steht aber nicht mehr in der laufenden Liste (dort per „Archiv anzeigen“ erreichbar). */
export const istArchiviert = (status: string | null | undefined): boolean => status === 'nicht_erhalten'

export const AUSSCHREIBUNG_STATUS_LABEL: Record<AusschreibungStatus, string> = { in_bearbeitung: 'in Bearbeitung', abgegeben: 'abgegeben', beauftragt: 'Auftrag erhalten', nicht_erhalten: 'Auftrag nicht erhalten', verworfen: 'nicht teilgenommen' }

export interface Einordnung {
  kategorie: Kategorie
  behandlung: Behandlung
  abgabe: Abgabe
  /** getrennt von den übrigen Unterlagen hochzuladen */
  separat: boolean
  /** Nummer des Formblatts, wenn der Dateiname mit einer beginnt */
  formblatt: string | null
  hinweis: string
}

export const endung = (name: string): string => (name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '')
const GAEB_ENDUNGEN = /^(x8[0-9]|d8[0-9]|p8[0-9]|gaeb)$/
const istFormularDatei = (e: string) => e === 'docx' || e === 'doc' || e === 'pdf' || e === 'xlsx' || e === 'xls'

/** Bekannte Formblätter (Vergabehandbuch): Nummer → Abgabe. Nur ein Vorschlag, in der Oberfläche änderbar. */
const FORMBLATT: Record<string, { abgabe: Abgabe; separat?: boolean; hinweis: string }> = {
  '124': { abgabe: 'pflicht', hinweis: 'Eigenerklärung zur Eignung (entfällt bei gültiger Präqualifikation)' },
  '213': { abgabe: 'pflicht', separat: true, hinweis: 'Angebotsschreiben: getrennt von den übrigen Unterlagen hochladen' },
  '221': { abgabe: 'verlangen', hinweis: 'Preisermittlung bei Zuschlagskalkulation' },
  '222': { abgabe: 'verlangen', hinweis: 'Preisermittlung bei Kalkulation über die Endsumme' },
  '223': { abgabe: 'verlangen', hinweis: 'Aufgliederung der Einheitspreise' },
  '233': { abgabe: 'bedarf', hinweis: 'Nur wenn Nachunternehmer eingesetzt werden' },
  '234': { abgabe: 'bedarf', hinweis: 'Nur bei einer Bietergemeinschaft' },
  '235': { abgabe: 'bedarf', hinweis: 'Nur wenn Leistungen anderer Unternehmen in Anspruch genommen werden' },
  '236': { abgabe: 'bedarf', hinweis: 'Verpflichtungserklärung anderer Unternehmen, nur bei Bedarf' },
}

/**
 * Ordnet eine Datei ein. `ordner` ist der Pfad innerhalb des Pakets (auch der Name einer enthaltenen ZIP-Datei),
 * `felder` die Zahl der ausfüllbaren Formularfelder (bei Word-Formularen gezählt, sonst 0).
 */
export function ordneEin(name: string, ordner = '', felder = 0): Einordnung {
  const e = endung(name)
  const n = name.toLowerCase(), o = ordner.toLowerCase(), alles = `${o}/${n}`
  const nr = (name.match(/^\s*(\d{3})(?=\D)/) || [])[1] ?? null
  const lesen = (kategorie: Kategorie, hinweis = ''): Einordnung => ({ kategorie, behandlung: 'lesen', abgabe: 'keine', separat: false, formblatt: null, hinweis })

  if (GAEB_ENDUNGEN.test(e)) return { kategorie: 'gaeb', behandlung: 'gaeb', abgabe: 'pflicht', separat: false, formblatt: null, hinweis: 'Leistungsverzeichnis: Preise eintragen und als Angebotsdatei (X84) zurückgeben' }

  // Formblatt: Nummer am Anfang und ein Dateityp, den man ausfüllt; oder ein Word-Dokument mit Formularfeldern
  const bekannt = nr ? FORMBLATT[nr] : undefined
  if ((nr && istFormularDatei(e) && (felder > 0 || bekannt || e !== 'pdf')) || ((e === 'docx' || e === 'doc') && felder > 0)) {
    if (bekannt) return { kategorie: 'formular', behandlung: 'ausfuellen', abgabe: bekannt.abgabe, separat: !!bekannt.separat, formblatt: nr, hinweis: bekannt.hinweis }
    const tarif = /tariftreue|mindestentgelt|mindestlohn/.test(n)
    return { kategorie: 'formular', behandlung: 'ausfuellen', abgabe: 'pflicht', separat: false, formblatt: nr, hinweis: tarif ? 'Erklärung zur Tariftreue' : 'Bitte prüfen, ob dieses Formular mit dem Angebot abzugeben ist' }
  }

  // Laserscans (Punktwolken): Grundlage für Aufmaß und Kalkulation, gehören zu den Plänen
  if (/^(e57|las|laz|ptx|pts|xyz)$/.test(e)) return lesen('plan', 'Laserscan (Punktwolke): für Aufmaß und Kalkulation')
  if (/statik|standsicherheit|bewehrung|positionsplan/.test(alles)) return lesen('statik')
  if (/bauzeit|terminplan|bauablauf/.test(alles)) return lesen('termine', 'Termine für die Ausführung')
  if (/drohne|drohen|foto|bestandsaufnahme|bild/.test(alles) || /^(jpe?g|png|heic|tiff?)$/.test(e)) return lesen('foto')
  if (/plan|grundriss|schnitt|ansicht|lageplan|perspektive|skizze|detail/.test(alles) || /^(dwg|dxf|ifc)$/.test(e)) return lesen('plan', 'Für Aufmaß und Kalkulation')
  if (/bekanntmachung|vergabeunterlagen|aufforderung|bewerbungsbedingungen|teilnahmebedingungen|vertragsbedingungen|leistungsbeschreibung|baubeschreibung|vorbemerkung/.test(n)) return lesen('vergabe', 'Bedingungen und Fristen der Ausschreibung')
  return lesen('sonstiges')
}

/** Zählt die ausfüllbaren Felder eines Word-Dokuments (word/document.xml): Textfelder und Ankreuzfelder, alte und neue Feldart. */
export function zaehleFormularFelder(documentXml: string): { text: number; kreuz: number; gesamt: number } {
  const zahl = (re: RegExp) => (documentXml.match(re) || []).length
  const altKreuz = zahl(/<w:checkBox[\s>/]/g), altText = zahl(/<w:textInput[\s>/]/g), altListe = zahl(/<w:ddList[\s>/]/g)
  const neuKreuz = zahl(/<w14:checkbox[\s>/]/g)
  const neuGesamt = zahl(/<w:sdt[\s>]/g)
  const text = altText + altListe + Math.max(0, neuGesamt - neuKreuz), kreuz = altKreuz + neuKreuz
  return { text, kreuz, gesamt: text + kreuz }
}

export interface Eckdaten {
  vergabenummer: string
  massnahme: string
  leistung: string
  auftraggeber: string
  /** Ortszeit ohne Zeitzone, z. B. 2027-01-19T10:00 */
  angebotsfrist: string
  bindefrist: string
}
export const LEERE_ECKDATEN: Eckdaten = { vergabenummer: '', massnahme: '', leistung: '', auftraggeber: '', angebotsfrist: '', bindefrist: '' }

const iso = (tt: string, mm: string, jjjj: string): string => {
  const j = jjjj.length === 2 ? `20${jjjj}` : jjjj, s = `${j}-${mm.padStart(2, '0')}-${tt.padStart(2, '0')}`
  return new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s ? s : ''
}
const DATUM = String.raw`(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})`
const sauber = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim()

/**
 * Liest die Eckdaten aus den Texten der Vergabeunterlagen (Bekanntmachung, Aufforderung zur Angebotsabgabe).
 * Gefunden wird nur, was dort so steht; alles Übrige bleibt leer und wird von Hand ergänzt.
 */
export function leseEckdaten(texte: string[]): Eckdaten {
  const e: Eckdaten = { ...LEERE_ECKDATEN }
  for (const roh of texte) {
    const t = roh.replace(/ /g, ' ')
    // Vergabenummer: muss eine Ziffer enthalten (sonst wäre es das nächste Wort einer Tabelle)
    if (!e.vergabenummer) e.vergabenummer = sauber((t.match(/Vergabe(?:nummer|-Nr\.?|nr\.?)[ \t]*:?[ \t]*((?=[A-Za-z0-9./_-]*\d)[A-Za-z0-9][A-Za-z0-9./_-]{2,40})/) || [])[1])
    if (!e.massnahme) e.massnahme = sauber((t.match(/(?:^|\n)[ \t]*Bauma(?:ß|ss)nahme[ \t]*:[ \t]*([^\n]{3,200})/) || [])[1])
    if (!e.leistung) e.leistung = sauber((t.match(/(?:^|\n)[ \t]*Leistung[ \t]*:[ \t]*([^\n]{3,200})/) || [])[1])
    if (!e.auftraggeber) e.auftraggeber = sauber((t.match(/Auftraggeber[^\n]*\n(?:[ \t]*\n)*[ \t]*Name[ \t]+([^\n]{3,160})/) || [])[1])
    if (!e.angebotsfrist) {
      const m = t.match(new RegExp(String.raw`Ablauf der Angebotsfrist[\s\S]{0,120}?${DATUM}(?:[\s\S]{0,60}?(\d{1,2})[:.](\d{2})\s*Uhr)?`))
      if (m) { const d = iso(m[1], m[2], m[3]); if (d) e.angebotsfrist = `${d}T${m[4] ? `${m[4].padStart(2, '0')}:${m[5]}` : '00:00'}` }
    }
    if (!e.bindefrist) {
      const m = t.match(new RegExp(String.raw`Bindefrist[\s\S]{0,120}?${DATUM}`))
      if (m) e.bindefrist = iso(m[1], m[2], m[3])
    }
  }
  return e
}

export interface DateiKurz { behandlung: Behandlung; abgabe: Abgabe; status: DateiStatus; hochgeladen?: boolean }
export interface Kennzahlen { gesamt: number; zuBearbeiten: number; nurInformation: number; fertig: number; offen: number; fortschritt: number }

/**
 * Kennzahlen der Übersicht. „Zu bearbeiten“ sind Dateien, die mit dem Angebot abzugeben sind (Formulare und GAEB),
 * ohne die als „nicht nötig“ markierten. Formulare nur bei Bedarf oder auf Verlangen zählen erst mit, wenn sie in Arbeit oder fertig sind.
 */
export function kennzahlen(dateien: DateiKurz[]): Kennzahlen {
  const arbeit = dateien.filter((d) => d.behandlung !== 'lesen' && d.status !== 'nicht_noetig' && (d.abgabe === 'pflicht' || d.status === 'in_arbeit' || d.status === 'fertig'))
  const fertig = arbeit.filter((d) => d.status === 'fertig').length
  return {
    gesamt: dateien.length, zuBearbeiten: arbeit.length, nurInformation: dateien.filter((d) => d.behandlung === 'lesen').length,
    fertig, offen: arbeit.length - fertig, fortschritt: arbeit.length ? Math.round((fertig / arbeit.length) * 100) : 0,
  }
}

export type FristLage = 'keine' | 'offen' | 'bald' | 'heute' | 'abgelaufen'
/** Lage der Angebotsfrist: „bald“ ab 7 Tagen vorher. `jetzt` und die Frist sind Ortszeit (JJJJ-MM-TTTHH:MM). */
export function fristLage(angebotsfrist: string | null | undefined, jetzt: string): { lage: FristLage; tage: number } {
  if (!angebotsfrist || !/^\d{4}-\d{2}-\d{2}/.test(angebotsfrist)) return { lage: 'keine', tage: 0 }
  const tag = (s: string) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)))
  const tage = Math.round((tag(angebotsfrist) - tag(jetzt)) / 86400000)
  const f = angebotsfrist.length >= 16 ? angebotsfrist.slice(0, 16) : `${angebotsfrist.slice(0, 10)}T23:59`
  if (jetzt.slice(0, 16) > f) return { lage: 'abgelaufen', tage }
  return { lage: tage === 0 ? 'heute' : tage <= 7 ? 'bald' : 'offen', tage }
}

export const LIMITS = { dateien: 300, dateiBytes: 50 * 1024 * 1024, gesamtBytes: 400 * 1024 * 1024, name: 200 } as const
export const groesseText = (b: number): string => (b >= 1048576 ? `${(b / 1048576).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(b / 1024)).toLocaleString('de-DE')} KB`)
/** Titel einer Ausschreibung aus den Eckdaten, sonst aus dem Dateinamen des Pakets */
export const titelAus = (e: Eckdaten, paketName: string): string => [e.massnahme, e.leistung].filter(Boolean).join(' – ').slice(0, 200) || paketName.replace(/\.zip$/i, '').slice(0, 200) || 'Ausschreibung'
/** Frist lesbar: 19.01.2027, 10:00 Uhr (ohne Uhrzeit, wenn keine angegeben ist) */
export const fristText = (f: string | null | undefined): string => (f ? `${f.slice(8, 10)}.${f.slice(5, 7)}.${f.slice(0, 4)}${f.length >= 16 && f.slice(11, 16) !== '00:00' ? `, ${f.slice(11, 16)} Uhr` : ''}` : '—')
