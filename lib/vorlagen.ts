// ============================================================
// SCAFFOLD OS – Dokumentvorlagen für die Mitarbeiterakte
// Vorlagen sind freie Texte mit Platzhaltern in doppelten geschweiften Klammern, z. B. {{name}} oder {{eintritt}}.
// Die Texte pflegt der Betrieb selbst. Das System liefert keine rechtlichen Formulierungen.
// ============================================================

export const VORLAGE_ARTEN = [
  { value: 'arbeitsvertrag_befristet', label: 'Arbeitsvertrag befristet' },
  { value: 'arbeitsvertrag_unbefristet', label: 'Arbeitsvertrag unbefristet' },
  { value: 'unterweisung', label: 'Unterweisung' },
  { value: 'kuendigung', label: 'Kündigung' },
  { value: 'arbeitgeberdarlehen', label: 'Arbeitgeberdarlehen' },
  { value: 'abmahnung', label: 'Abmahnung' },
  { value: 'anlage_arbeitsvertrag', label: 'Anlage zum Arbeitsvertrag' },
] as const
export type VorlageArt = (typeof VORLAGE_ARTEN)[number]['value']
export const istVorlageArt = (s: unknown): s is VorlageArt => VORLAGE_ARTEN.some((a) => a.value === s)
export const artLabel = (s: string) => VORLAGE_ARTEN.find((a) => a.value === s)?.label ?? s

export const PLATZHALTER = [
  { key: 'name', label: 'Vor- und Nachname' },
  { key: 'vorname', label: 'Vorname' },
  { key: 'nachname', label: 'Nachname' },
  { key: 'geburtsname', label: 'Geburtsname' },
  { key: 'geburtsdatum', label: 'Geburtsdatum' },
  { key: 'geburtsort', label: 'Geburtsort' },
  { key: 'staatsangehoerigkeit', label: 'Staatsangehörigkeit' },
  { key: 'strasse', label: 'Straße und Hausnummer' },
  { key: 'plz', label: 'PLZ' },
  { key: 'ort', label: 'Ort' },
  { key: 'adresse', label: 'Komplette Anschrift' },
  { key: 'eintritt', label: 'Eintrittsdatum' },
  { key: 'austritt', label: 'Austrittsdatum' },
  { key: 'taetigkeit', label: 'Tätigkeit / Funktion' },
  { key: 'wochenstunden', label: 'Wochenstunden (vertraglich)' },
  { key: 'personalnummer', label: 'Personalnummer' },
  { key: 'heute', label: 'Heutiges Datum' },
  { key: 'darlehen_betrag', label: 'Darlehensbetrag (Restbetrag zum Stichtag)' },
  { key: 'darlehen_datum', label: 'Darlehen: Stichtag / Auszahlung' },
  { key: 'darlehen_rate', label: 'Darlehen: monatliche Rate' },
  { key: 'darlehen_rate_ab', label: 'Darlehen: erste Rate im Monat' },
  { key: 'darlehen_zins', label: 'Darlehen: Zinssatz in % (zinslos = 0,00 %)' },
  { key: 'darlehen_quartalsende', label: 'Darlehen: Monat des Quartalsendes zum Stichtag (z. B. September)' },
] as const
export type PlatzhalterKey = (typeof PLATZHALTER)[number]['key']
export type PlatzhalterWerte = Partial<Record<PlatzhalterKey, string | null | undefined>>

const LUECKE = '________'
const MUSTER = /\{\{\s*([a-z_]+)\s*\}\}/gi

/** ISO-Datum JJJJ-MM-TT → TT.MM.JJJJ; anderes bleibt unverändert. */
export const datumDe = (iso: string | null | undefined): string | null => {
  if (!iso) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso
}

/** Setzt die Werte in die Vorlage ein. Fehlende Werte werden zu einer Lücke ________ und gemeldet,
 *  unbekannte Platzhalter bleiben unverändert stehen und werden gemeldet (zum Ausfüllen von Hand). */
export function fuelleVorlage(inhalt: string, werte: PlatzhalterWerte): { text: string; fehlend: string[]; unbekannt: string[] } {
  const bekannt = new Set<string>(PLATZHALTER.map((p) => p.key))
  const fehlend = new Set<string>(); const unbekannt = new Set<string>()
  const text = inhalt.replace(MUSTER, (voll, roh: string) => {
    const k = roh.toLowerCase()
    if (!bekannt.has(k)) { unbekannt.add(voll.replace(/\s+/g, '')); return voll }
    const v = werte[k as PlatzhalterKey]
    if (v === undefined || v === null || String(v).trim() === '') { fehlend.add(PLATZHALTER.find((p) => p.key === k)!.label); return LUECKE }
    return String(v)
  })
  return { text, fehlend: [...fehlend], unbekannt: [...unbekannt] }
}

/** Baut die Werte aus Stammdaten und Personaldaten (alles optional). */
/** Angaben eines Arbeitgeberdarlehens für die Platzhalter {{darlehen_…}}. */
export interface DarlehenWerte { start_datum: string; start_betrag: number | string; zinssatz: number | string; rate: number | string; rate_ab: string }
const eurTxt = (n: number | string) => Number(n).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']
/** Monatsname des Kalenderquartals-Endes, in dem das Datum liegt (17.12. → Dezember, 05.05. → Juni). */
export function quartalsende(iso: string): string | null {
  const m = /^\d{4}-(\d{2})-\d{2}$/.exec(iso)
  if (!m) return null
  const n = Number(m[1])
  return n >= 1 && n <= 12 ? MONATE[Math.ceil(n / 3) * 3 - 1] : null
}
/** Werte für die Darlehens-Platzhalter; Rate 0 bleibt eine Lücke (noch nicht festgelegt), Zinssatz 0 ergibt 0,00 %. */
export function darlehenPlatzhalter(d: DarlehenWerte | null | undefined): PlatzhalterWerte {
  if (!d) return {}
  const rate = Number(d.rate), zins = Number(d.zinssatz)
  const [j, m] = String(d.rate_ab).split('-')
  return {
    darlehen_betrag: eurTxt(d.start_betrag), darlehen_datum: datumDe(d.start_datum),
    darlehen_rate: rate > 0 ? eurTxt(rate) : null, darlehen_rate_ab: j && m ? `${m}/${j}` : null,
    darlehen_zins: zins.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' %',
    darlehen_quartalsende: quartalsende(d.start_datum),
  }
}

export function baueWerte(ma: { first_name?: string | null; last_name?: string | null; weekly_hours?: number | string | null; personalnummer?: string | null }, p: { geburtsname?: string | null; geburtsdatum?: string | null; geburtsort?: string | null; staatsangehoerigkeit?: string | null; strasse?: string | null; plz?: string | null; ort?: string | null; eintrittsdatum?: string | null; austrittsdatum?: string | null; taetigkeit?: string | null } | null, heuteIso: string, darlehen?: DarlehenWerte | null): PlatzhalterWerte {
  const v = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null)
  const ortZeile = [v(p?.plz), v(p?.ort)].filter(Boolean).join(' ')
  const adresse = [v(p?.strasse), ortZeile || null].filter(Boolean).join(', ')
  const vorname = v(ma.first_name), nachname = v(ma.last_name)
  return {
    name: [vorname, nachname].filter(Boolean).join(' ') || null, vorname, nachname,
    geburtsname: v(p?.geburtsname), geburtsdatum: datumDe(p?.geburtsdatum), geburtsort: v(p?.geburtsort), staatsangehoerigkeit: v(p?.staatsangehoerigkeit),
    strasse: v(p?.strasse), plz: v(p?.plz), ort: v(p?.ort), adresse: adresse || null,
    eintritt: datumDe(p?.eintrittsdatum), austritt: datumDe(p?.austrittsdatum), taetigkeit: v(p?.taetigkeit),
    wochenstunden: ma.weekly_hours === null || ma.weekly_hours === undefined || ma.weekly_hours === '' ? null : String(ma.weekly_hours).replace('.', ','),
    personalnummer: v(ma.personalnummer), heute: datumDe(heuteIso),
    ...darlehenPlatzhalter(darlehen),
  }
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
/** Druckfertiges HTML (A4, Fließtext mit Zeilenumbrüchen). Text wird maskiert. Mit Unterschrift: Bild, Zeitpunkt und Prüfsumme darunter. */
export function druckHtml(titel: string, text: string, unterschrift?: { bild: string; am: string; hash?: string | null }): string {
  const bildOk = unterschrift && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(unterschrift.bild)
  const fuss = unterschrift && bildOk
    ? `<div style="margin-top:24pt"><img src="${unterschrift.bild}" alt="Unterschrift" style="height:60pt"><p style="font-size:9pt;margin:4pt 0 0">Digital unterschrieben am ${esc(unterschrift.am)}${unterschrift.hash ? `<br>Prüfsumme (SHA-256) des Textes: ${esc(unterschrift.hash)}` : ''}</p></div>`
    : ''
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${esc(titel)}</title><style>@page{size:A4;margin:25mm 20mm}body{font:11pt/1.5 Arial,Helvetica,sans-serif;color:#000}pre{white-space:pre-wrap;font:inherit;margin:0}</style></head><body><pre>${esc(text)}</pre>${fuss}</body></html>`
}
