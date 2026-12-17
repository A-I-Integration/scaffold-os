// ============================================================
// SCAFFOLD OS – Outlook-Mails zum Auftrag finden und ablegen: reine Hilfsfunktionen
// (Suchtext, Bewertung der Treffer, Richtung, Umwandlung der Graph-Antwort). Kein Netzwerk.
// ============================================================

import type { Richtung } from './mail-ablegen'

export const ABLAGE_KATEGORIE = 'In SCAFFOLD OS abgelegt'

export interface OutlookMail {
  id: string
  betreff: string
  vonName: string
  vonAdresse: string
  an: { name: string; adresse: string }[]
  datum: string | null
  hatAnhang: boolean
  vorschau: string
  abgelegt: boolean
}

export interface AuftragsKontext {
  kundeEmail?: string | null
  kundeName?: string | null
  projektName?: string | null
  adresse?: string | null
}

const nurText = (v: unknown, max = 200) => String(v ?? '').replace(/["\\\r\n\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)

/** Wörter, die zu allgemein sind, um eine Mail einem Auftrag zuzuordnen. */
const ALLGEMEIN = new Set(['gmbh', 'und', 'der', 'die', 'das', 'str', 'straße', 'strasse', 'weg', 'platz', 'umbau', 'neubau', 'sanierung', 'gerüst', 'geruest', 'anfrage', 'angebot', 'projekt', 'haus', 'familie', 'fam'])

export function bedeutsameWoerter(text: string | null | undefined): string[] {
  return Array.from(new Set(
    nurText(text).toLowerCase().split(/[^\p{L}\p{N}@._-]+/u).map((w) => w.replace(/^[._-]+|[._-]+$/g, '')).filter((w) => w.length >= 4 && !ALLGEMEIN.has(w) && !/^\d+$/.test(w)),
  ))
}

/** Suchtext für Microsoft Graph ($search). Die Anführungszeichen setzt der Aufrufer. */
export function suchtextFuer(k: AuftragsKontext): string {
  const teile: string[] = []
  const mail = nurText(k.kundeEmail).toLowerCase()
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) teile.push(mail)
  for (const w of bedeutsameWoerter(k.projektName).slice(0, 3)) teile.push(w)
  for (const w of bedeutsameWoerter(k.adresse).slice(0, 2)) teile.push(w)
  return Array.from(new Set(teile)).join(' OR ')
}

/** Freitext des Büros für die Suche: nur Zeichen, die in einer Graph-Suche sicher sind. */
export function freitextSuche(q: unknown): string {
  return nurText(q, 120).replace(/[()*:]/g, ' ').replace(/\s+/g, ' ').trim()
}

export function bewerte(m: OutlookMail, k: AuftragsKontext): number {
  const mail = nurText(k.kundeEmail).toLowerCase()
  const beteiligte = [m.vonAdresse, ...m.an.map((a) => a.adresse)].map((a) => a.toLowerCase())
  const heu = `${m.betreff} ${m.vorschau}`.toLowerCase()
  let p = 0
  if (mail && beteiligte.includes(mail)) p += 5
  for (const w of bedeutsameWoerter(k.projektName)) if (heu.includes(w)) p += 3
  for (const w of bedeutsameWoerter(k.adresse)) if (heu.includes(w)) p += 2
  for (const w of bedeutsameWoerter(k.kundeName)) if (heu.includes(w) || m.vonName.toLowerCase().includes(w)) p += 1
  return p
}

/** Sortiert nach Punkten, dann nach Datum (neueste zuerst). Bereits abgelegte Mails nach hinten. */
export function sortiere(mails: OutlookMail[], k: AuftragsKontext): (OutlookMail & { punkte: number })[] {
  return mails
    .map((m) => ({ ...m, punkte: bewerte(m, k) }))
    .sort((a, b) => Number(a.abgelegt) - Number(b.abgelegt) || b.punkte - a.punkte || String(b.datum || '').localeCompare(String(a.datum || '')))
}

export function normalisiere(g: any, eigeneKategorie = ABLAGE_KATEGORIE): OutlookMail {
  const adr = (x: any) => ({ name: String(x?.emailAddress?.name || ''), adresse: String(x?.emailAddress?.address || '') })
  return {
    id: String(g?.id || ''),
    betreff: String(g?.subject || '(ohne Betreff)'),
    vonName: adr(g?.from).name,
    vonAdresse: adr(g?.from).adresse,
    an: (Array.isArray(g?.toRecipients) ? g.toRecipients : []).map(adr),
    datum: g?.receivedDateTime || g?.sentDateTime || null,
    hatAnhang: !!g?.hasAttachments,
    vorschau: String(g?.bodyPreview || '').slice(0, 240),
    abgelegt: Array.isArray(g?.categories) && g.categories.includes(eigeneKategorie),
  }
}

/** Gesendet, wenn die Mail von der eigenen (verbundenen) Adresse kommt, sonst erhalten. */
export function richtungVon(m: Pick<OutlookMail, 'vonAdresse'>, eigeneAdresse: string): Richtung {
  return m.vonAdresse.trim().toLowerCase() === eigeneAdresse.trim().toLowerCase() ? 'gesendet' : 'erhalten'
}

/** Die Gegenseite: bei „gesendet“ der erste Empfänger, bei „erhalten“ der Absender. */
export function gegenseiteVon(m: OutlookMail, richtung: Richtung): { name: string; adresse: string } {
  return richtung === 'gesendet' ? (m.an[0] || { name: '', adresse: '' }) : { name: m.vonName, adresse: m.vonAdresse }
}

export function graphIdGueltig(id: unknown): id is string {
  return typeof id === 'string' && id.length >= 20 && id.length <= 400 && /^[A-Za-z0-9_=+\-]+$/.test(id)
}
