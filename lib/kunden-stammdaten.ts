// ============================================================
// SCAFFOLD OS – Kundenstammdaten: Prüfungen und Normalisierung (reine Logik, ohne Datenbank)
//
// • Straße und Hausnummer getrennt erfassen; gespeichert wird weiterhin `street` = „Straße Hausnummer“,
//   damit Rechnung, Angebot, Routen und Export unverändert weiterlaufen. Alte Datensätze werden beim Laden aufgeteilt.
// • Telefonnummern einheitlich mit Ländervorwahl („+49 2564 12345“), Prüfung auf Ziffernanzahl.
// • E-Mail formal prüfen (für Hinweis schon bei der Eingabe).
// • PLZ je Land auf Form prüfen.
// • Bundesländer als feste Liste.
// ============================================================

export const BUNDESLAENDER = [
  'Baden-Württemberg', 'Bayern', 'Berlin', 'Brandenburg', 'Bremen', 'Hamburg', 'Hessen', 'Mecklenburg-Vorpommern',
  'Niedersachsen', 'Nordrhein-Westfalen', 'Rheinland-Pfalz', 'Saarland', 'Sachsen', 'Sachsen-Anhalt', 'Schleswig-Holstein', 'Thüringen',
] as const

/** Vorgaben für die Kundenkategorie; die Liste wächst um alles, was im Kundenstamm schon eingetragen ist. */
export const KUNDENKATEGORIEN_VORGABE = ['Interessent', 'Kunde', 'Stammkunde', 'Partner', 'Generalunternehmer', 'Architekt / Planer', 'Hausverwaltung', 'Öffentlicher Auftraggeber']

// ─── Straße / Hausnummer ───

/** „Hauptstraße 12 a“ → { strasse: 'Hauptstraße', hausnummer: '12 a' }; ohne Nummer bleibt alles Straße. */
export function trenneStrasse(street: unknown): { strasse: string; hausnummer: string } {
  const s = String(street ?? '').replace(/\s+/g, ' ').trim()
  if (!s) return { strasse: '', hausnummer: '' }
  // Nummer am Ende: Ziffern, optional Buchstabe/Zusatz („12“, „12a“, „12 a“, „12-14“, „12/1“, „3b-5“)
  // Nummer = Ziffern, höchstens ein Buchstabe, optional Bereich („7-9“, „3/1“); „Straße des 17. Juni“ bleibt ganz
  const m = s.match(/^(.*?[^\d\s])\s+(\d+(?:\s?[a-zA-Z])?(?:\s?[\/\-–]\s?\d+(?:\s?[a-zA-Z])?)?)$/)
  if (!m) return { strasse: s, hausnummer: '' }
  return { strasse: m[1].trim(), hausnummer: m[2].trim() }
}

export function verbindeStrasse(strasse: unknown, hausnummer: unknown): string {
  const a = String(strasse ?? '').replace(/\s+/g, ' ').trim()
  const b = String(hausnummer ?? '').replace(/\s+/g, ' ').trim()
  return [a, b].filter(Boolean).join(' ')
}

// ─── Telefon ───

const VORWAHL_JE_LAND: Record<string, string> = {
  deutschland: '49', österreich: '43', oesterreich: '43', schweiz: '41', niederlande: '31', belgien: '32', luxemburg: '352',
  frankreich: '33', polen: '48', tschechien: '420', dänemark: '45', daenemark: '45', bulgarien: '359', italien: '39', spanien: '34',
}

export const laendervorwahl = (land: unknown): string => VORWAHL_JE_LAND[String(land ?? 'Deutschland').trim().toLowerCase()] ?? '49'

/**
 * Telefonnummer in die Form „+49 2564 12345“ bringen. Erhalten bleibt die Gruppierung des Eingebers (Leerzeichen),
 * Trennzeichen wie „/“ und „-“ werden zu Leerzeichen, „(0)“ fällt weg, führende 0 oder 00 wird zur Ländervorwahl.
 * Durchwahlen wie „-12“ am Ende bleiben als eigene Gruppe. Unbrauchbare Eingaben kommen unverändert zurück.
 */
export function formatiereTelefon(roh: unknown, land: unknown = 'Deutschland'): string {
  let s = String(roh ?? '').trim()
  if (!s) return ''
  s = s.replace(/\(0\)/g, '').replace(/[()]/g, ' ')
  s = s.replace(/[\/\-–.]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!/^\+?\d[\d ]*$/.test(s)) return String(roh ?? '').trim()
  let intl: string
  if (s.startsWith('+')) intl = s.slice(1).trim()
  else if (s.startsWith('00')) intl = s.slice(2).trim()
  else if (s.startsWith('0')) intl = `${laendervorwahl(land)} ${s.slice(1).trim()}`
  else intl = `${laendervorwahl(land)} ${s}`
  intl = intl.replace(/\s+/g, ' ').trim()
  // Ländervorwahl als eigene Gruppe abtrennen, falls sie zusammenklebt („492564…“ → „49 2564…“); längste passende zuerst
  const code = ['352', '420', '359', '49', '43', '41', '31', '32', '33', '48', '45', '39', '34'].find((c) => intl.startsWith(c) && /\d/.test(intl[c.length] ?? ''))
  if (code) intl = `${code} ${intl.slice(code.length)}`
  return `+${intl}`
}

/** Plausibel = 6 bis 15 Ziffern (ohne Ländervorwahl-Plus); leer gilt als in Ordnung. */
export function telefonGueltig(roh: unknown): boolean {
  const z = String(roh ?? '').replace(/\D+/g, '')
  if (!z) return true
  return z.length >= 6 && z.length <= 15
}

// ─── E-Mail ───

export const emailGueltig = (roh: unknown): boolean => {
  const s = String(roh ?? '').trim()
  if (!s) return true
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)
}

// ─── PLZ ───

/** Form der PLZ je Land; unbekannte Länder werden nicht geprüft. Leer gilt als in Ordnung. */
export function plzGueltig(plz: unknown, land: unknown = 'Deutschland'): boolean {
  const p = String(plz ?? '').trim()
  if (!p) return true
  const l = String(land ?? 'Deutschland').trim().toLowerCase()
  if (l === 'deutschland') return /^\d{5}$/.test(p)
  if (l === 'luxemburg' || l === 'luxembourg') return /^(L-?)?\d{4}$/i.test(p)
  if (l === 'österreich' || l === 'oesterreich' || l === 'schweiz' || l === 'belgien' || l === 'dänemark' || l === 'daenemark' || l === 'bulgarien') return /^\d{4}$/.test(p)
  if (l === 'niederlande') return /^\d{4}\s?[A-Z]{2}$/i.test(p)
  if (l === 'frankreich' || l === 'italien' || l === 'spanien') return /^\d{5}$/.test(p)
  if (l === 'polen') return /^\d{2}-?\d{3}$/.test(p)
  if (l === 'tschechien') return /^\d{3}\s?\d{2}$/.test(p)
  return true
}

/** Hinweistext zur erwarteten PLZ-Form, für den Platzhalter. */
export function plzBeispiel(land: unknown = 'Deutschland'): string {
  const l = String(land ?? 'Deutschland').trim().toLowerCase()
  if (l === 'luxemburg' || l === 'luxembourg') return 'L-1234'
  if (l === 'niederlande') return '1234 AB'
  if (l === 'polen') return '12-345'
  if (l === 'tschechien') return '123 45'
  if (['österreich', 'oesterreich', 'schweiz', 'belgien', 'dänemark', 'daenemark', 'bulgarien'].includes(l)) return '1234'
  return '12345'
}

/** Eindeutige, sortierte Werte für Vorschlagslisten (Kategorie, Branche) aus dem Kundenstamm. */
export function vorschlagsliste(vorgabe: readonly string[], werte: ReadonlyArray<unknown>): string[] {
  const set = new Map<string, string>()
  for (const v of [...vorgabe, ...werte]) {
    const t = String(v ?? '').replace(/\s+/g, ' ').trim()
    if (t && !set.has(t.toLowerCase())) set.set(t.toLowerCase(), t)
  }
  return [...set.values()].sort((a, b) => a.localeCompare(b, 'de'))
}

/** Adresse für Rechnungen und Mahnungen: Rechnungs-E-Mail, sonst die allgemeine E-Mail. */
export const rechnungsEmail = (k: { rechnungs_email?: string | null; email?: string | null } | null | undefined): string =>
  String(k?.rechnungs_email ?? '').trim() || String(k?.email ?? '').trim()
