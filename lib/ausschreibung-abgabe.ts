// ============================================================
// SCAFFOLD OS – Ausschreibungsmanagement, Paket 4: Vollständigkeitsprüfung und Abgabepaket (reine Logik)
//
// pruefeAbgabe   prüft vor der Abgabe: Frist, Pflichtunterlagen fertig, Formulare ausgefüllt, Leistungsverzeichnis kalkuliert.
// waehleDateien  bestimmt, was abgegeben wird: alles Fertige, das auszufüllen oder zu kalkulieren war. Getrennt hochzuladende
//                Unterlagen (Angebotsschreiben) stehen einzeln, der Rest kommt in eine ZIP-Datei.
// bauePaket      erzeugt die Dateien: Word-Formblätter mit den Eintragungen, das Leistungsverzeichnis als X84, Nachweise dazu.
// Hochgeladen wird auf der Vergabeplattform von Hand; eine Schnittstelle dorthin gibt es nicht.
// Paket 5: Das Abgabepaket gibt es nur ohne Fehler und mit Freigabe (darfAbgeben). Vorher entsteht ein Entwurf zur Ansicht, dessen
// Dateinamen mit „ENTWURF“ beginnen. „Nicht nötig“ bei einer Pflichtunterlage braucht eine Begründung, die in der Prüfung steht.
// ============================================================

import { zipSync, type Zippable } from 'fflate'
import { fristLage, endung, type Abgabe, type Behandlung, type DateiStatus } from '@/lib/ausschreibung'
import { fuelleDocx, leseDocx } from '@/lib/word-formular-datei'
import { dekodiereGaeb, kodiereGaeb, lesePreis, leseLv, rechneSummen, schreibeX84, x84Name } from '@/lib/gaeb-angebot'
import type { FeldWerte } from '@/lib/word-formular'

export interface AbgabeDatei {
  id: string; name: string; behandlung: Behandlung; abgabe: Abgabe; status: DateiStatus; separat: boolean; hochgeladen: boolean
  felder: number; werte: Record<string, string | boolean> | null; summe_netto?: number | string | null
  formblatt?: string | null; nicht_noetig_grund?: string | null
  /** Name der hochgeladenen ausgefüllten Fassung (z. B. außerhalb ausgefülltes PDF); sie ersetzt das Original im Abgabepaket */
  ausgefuellt_name?: string | null
}
export type Schwere = 'fehler' | 'warnung' | 'ok'
export interface Pruefpunkt { schwere: Schwere; text: string; dateiId?: string }
export interface Pruefung { punkte: Pruefpunkt[]; fehler: number; warnungen: number }

const istWord = (d: AbgabeDatei) => endung(d.name) === 'docx'
const istPdf = (d: AbgabeDatei) => endung(d.name) === 'pdf'
const istGaebXml = (d: AbgabeDatei) => /^(x8\d|d8\d|xml)$/.test(endung(d.name))
const hatWerte = (d: AbgabeDatei) => !!d.werte && Object.values(d.werte).some((v) => v === true || (typeof v === 'string' && v.trim() !== ''))

/** Was abgegeben wird: fertige Unterlagen, die auszufüllen oder zu kalkulieren waren. */
export function waehleDateien(dateien: AbgabeDatei[], entwurf = false): { einzeln: AbgabeDatei[]; paket: AbgabeDatei[] } {
  // Entwurf zur Ansicht: auch Begonnenes, damit man den Zwischenstand sieht
  const dabei = dateien.filter((d) => d.behandlung !== 'lesen' && d.hochgeladen && (d.status === 'fertig' || (entwurf && d.status === 'in_arbeit')))
  return { einzeln: dabei.filter((d) => d.separat), paket: dabei.filter((d) => !d.separat) }
}

/** Prüfung vor der Abgabe. `jetzt` ist Ortszeit (JJJJ-MM-TTTHH:MM). */
export function pruefeAbgabe(a: { angebotsfrist: string | null; bindefrist?: string | null }, dateien: AbgabeDatei[], jetzt: string): Pruefung {
  const punkte: Pruefpunkt[] = []
  const f = fristLage(a.angebotsfrist, jetzt)
  if (f.lage === 'keine') punkte.push({ schwere: 'warnung', text: 'Die Angebotsfrist ist nicht eingetragen.' })
  else if (f.lage === 'abgelaufen') punkte.push({ schwere: 'fehler', text: 'Die Angebotsfrist ist abgelaufen.' })
  else if (f.lage === 'heute') punkte.push({ schwere: 'warnung', text: 'Die Angebotsfrist läuft heute ab.' })
  else if (f.tage <= 2) punkte.push({ schwere: 'warnung', text: `Die Angebotsfrist läuft in ${f.tage} Tag${f.tage === 1 ? '' : 'en'} ab.` })
  else punkte.push({ schwere: 'ok', text: `Angebotsfrist: noch ${f.tage} Tage.` })

  // Pflichtunterlage als „nicht nötig“ markiert: nur mit Begründung, und die steht sichtbar in der Prüfung
  for (const d of dateien.filter((x) => x.behandlung !== 'lesen' && x.status === 'nicht_noetig' && x.abgabe === 'pflicht')) {
    const grund = (d.nicht_noetig_grund || '').trim()
    if (grund) punkte.push({ schwere: 'warnung', text: `${d.name}: als nicht nötig markiert und wird nicht abgegeben. Begründung: ${grund}`, dateiId: d.id })
    else punkte.push({ schwere: 'fehler', text: `${d.name}: als nicht nötig markiert, aber ohne Begründung.`, dateiId: d.id })
  }
  const arbeit = dateien.filter((d) => d.behandlung !== 'lesen' && d.status !== 'nicht_noetig')
  const pflicht = arbeit.filter((d) => d.abgabe === 'pflicht')
  if (!pflicht.length) punkte.push({ schwere: 'warnung', text: 'Keine Unterlage ist als „mit dem Angebot abzugeben“ markiert.' })
  for (const d of pflicht) {
    if (!d.hochgeladen) { punkte.push({ schwere: 'fehler', text: `${d.name}: wurde beim Import nicht vollständig hochgeladen.`, dateiId: d.id }); continue }
    if (d.behandlung === 'gaeb') {
      const summe = Number(d.summe_netto)
      if (istGaebXml(d) && !(summe > 0)) { punkte.push({ schwere: 'fehler', text: `${d.name}: Das Leistungsverzeichnis ist noch nicht kalkuliert.`, dateiId: d.id }); continue }
    } else if (d.ausgefuellt_name) {
      // ausgefüllte Fassung hochgeladen: sie wird statt des Originals abgegeben
    } else if (istPdf(d) && d.behandlung === 'ausfuellen' && hatWerte(d)) {
      // am Bildschirm ausgefülltes PDF-Formular: die Werte werden beim Erstellen des Pakets ins Original geschrieben
    } else if (d.behandlung === 'ausfuellen' && !istWord(d)) {
      punkte.push({ schwere: 'warnung', text: `${d.name}: Weder am Bildschirm ausgefüllt noch eine ausgefüllte Fassung hochgeladen. Das Original würde unverändert beigelegt.`, dateiId: d.id })
    } else if (istWord(d) && d.felder > 0 && !hatWerte(d)) { punkte.push({ schwere: 'fehler', text: `${d.name}: Das Formular ist noch nicht ausgefüllt.`, dateiId: d.id }); continue }
    if (d.status !== 'fertig') { punkte.push({ schwere: 'fehler', text: `${d.name}: noch nicht als fertig markiert.`, dateiId: d.id }); continue }
    punkte.push({ schwere: 'ok', text: `${d.name}: fertig${d.ausgefuellt_name ? ` (ausgefüllte Fassung: ${d.ausgefuellt_name})` : ''}.`, dateiId: d.id })
  }
  // Unterlagen nur bei Bedarf oder auf Verlangen: begonnen, aber nicht fertig → wird nicht beigelegt
  for (const d of arbeit.filter((x) => x.abgabe !== 'pflicht')) {
    if (d.status === 'fertig') punkte.push({ schwere: 'ok', text: `${d.name}: fertig und wird beigelegt.`, dateiId: d.id })
    else if (d.status === 'in_arbeit') punkte.push({ schwere: 'warnung', text: `${d.name}: begonnen, aber nicht fertig. Wird nicht beigelegt.`, dateiId: d.id })
  }
  const { einzeln, paket } = waehleDateien(dateien)
  if (!einzeln.length && !paket.length) punkte.push({ schwere: 'fehler', text: 'Es ist noch keine Unterlage fertig. Das Abgabepaket wäre leer.' })
  return { punkte, fehler: punkte.filter((p) => p.schwere === 'fehler').length, warnungen: punkte.filter((p) => p.schwere === 'warnung').length }
}

/** Fasst Prüfpunkte zusammen (z. B. Vollständigkeit + Inhalt + Nachweise). */
export function fasseZusammen(...listen: Pruefpunkt[][]): Pruefung {
  const punkte = listen.flat()
  return { punkte, fehler: punkte.filter((p) => p.schwere === 'fehler').length, warnungen: punkte.filter((p) => p.schwere === 'warnung').length }
}
/** Formblatt-Nummer einer Datei: aus der Einordnung, sonst aus dem Dateinamen („213 Angebotsschreiben.docx“ → 213). */
export const formblattNr = (d: { name: string; formblatt?: string | null }): string | null => (d.formblatt || '').trim() || /^\s*(\d{3})(?!\d)/.exec(d.name)?.[1] || null
/**
 * Das Abgabepaket gibt es nur, wenn die Prüfung keinen Fehler meldet und das Angebot freigegeben ist.
 * Sonst entsteht nur ein Entwurf zur Ansicht.
 */
export function darfAbgeben(pruefung: { fehler: number }, freigabeAm: string | null | undefined): { ok: boolean; grund: string } {
  if (pruefung.fehler > 0) return { ok: false, grund: `Die Prüfung meldet ${pruefung.fehler} Fehler.` }
  if (!freigabeAm) return { ok: false, grund: 'Das Angebot ist noch nicht freigegeben.' }
  return { ok: true, grund: '' }
}
export const ENTWURF = 'ENTWURF - '

/** Dateiname ohne Zeichen, die in ZIP-Dateien und auf Vergabeplattformen Ärger machen. */
export const sichererName = (name: string): string => name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 150) || 'Datei'
/** Vergibt eindeutige Namen (zweite Datei gleichen Namens bekommt „ (2)“ vor der Endung). */
export function eindeutigeNamen(namen: string[]): string[] {
  const gesehen = new Map<string, number>()
  return namen.map((roh) => {
    const n = sichererName(roh), k = n.toLowerCase(), anzahl = (gesehen.get(k) ?? 0) + 1
    gesehen.set(k, anzahl)
    if (anzahl === 1) return n
    const punkt = n.lastIndexOf('.')
    return punkt > 0 ? `${n.slice(0, punkt)} (${anzahl})${n.slice(punkt)}` : `${n} (${anzahl})`
  })
}
export const paketName = (a: { vergabenummer?: string | null; titel?: string | null }): string => `Angebot ${sichererName(a.vergabenummer || a.titel || 'Ausschreibung').slice(0, 60)}.zip`

export interface FertigeDatei { name: string; daten: Uint8Array; hinweis?: string }
export interface Abgabepaket { einzeln: FertigeDatei[]; zip: FertigeDatei | null; inhalt: string[]; hinweise: string[] }

/** Erzeugt die abzugebende Fassung einer Datei: Formblatt mit Eintragungen, Leistungsverzeichnis als X84, sonst unverändert. */
export function fertigeFassung(d: AbgabeDatei, original: Uint8Array): FertigeDatei {
  if (d.behandlung === 'ausfuellen' && istWord(d) && d.werte) {
    const werte: FeldWerte = {}
    for (const [k, v] of Object.entries(d.werte)) werte[Number(k)] = v
    const daten = fuelleDocx(original, werte)
    const f = leseDocx(daten).felder.filter((x) => x.art === 'text')
    const leer = f.filter((x) => !x.wert).length
    return { name: d.name, daten, hinweis: leer ? `${leer} von ${f.length} Textfeldern sind leer` : undefined }
  }
  if (d.behandlung === 'gaeb' && istGaebXml(d)) {
    const xml = dekodiereGaeb(original)
    const preise: Record<number, number | null> = {}
    for (const [k, v] of Object.entries(d.werte ?? {})) preise[Number(k)] = typeof v === 'string' ? lesePreis(v) : null
    const lv = leseLv(xml), offen = rechneSummen(lv, preise).offen
    return { name: x84Name(d.name), daten: kodiereGaeb(schreibeX84(xml, preise)), hinweis: offen ? `${offen} von ${lv.positionen.length} Positionen ohne Preis` : undefined }
  }
  return { name: d.name, daten: original, hinweis: 'unverändert beigelegt (in SCAFFOLD OS nicht bearbeitbar): bitte die außerhalb ausgefüllte Fassung verwenden' }
}

/**
 * Baut das Abgabepaket. `lade` liefert die Originaldatei zu einer Datei-Kennung. `nachweise` sind zusätzliche Dateien (Unternehmensdokumente),
 * die in den Ordner „Nachweise“ der ZIP-Datei kommen. `entwurf`: Zwischenstand zur Ansicht, auch mit Begonnenem; die Namen beginnen mit „ENTWURF“.
 */
export async function bauePaket(a: { vergabenummer?: string | null; titel?: string | null }, dateien: AbgabeDatei[], lade: (id: string, ausgefuellt?: boolean) => Promise<Uint8Array>, nachweise: { name: string; daten: Uint8Array }[] = [], entwurf = false): Promise<Abgabepaket> {
  const { einzeln, paket } = waehleDateien(dateien, entwurf)
  const hinweise: string[] = []
  const baue = async (d: AbgabeDatei): Promise<FertigeDatei> => {
    // eine hochgeladene ausgefüllte Fassung ersetzt das Original unverändert
    if (d.ausgefuellt_name) return { name: d.ausgefuellt_name, daten: await lade(d.id, true) }
    // am Bildschirm ausgefülltes PDF-Formular: Werte ins Original schreiben
    if (d.behandlung === 'ausfuellen' && istPdf(d) && hatWerte(d)) {
      const { fuellePdf } = await import('@/lib/pdf-formular')
      const { daten, fehlgeschlagen } = await fuellePdf(await lade(d.id), d.werte as Record<string, string | boolean>)
      if (fehlgeschlagen.length) hinweise.push(`${d.name}: ${fehlgeschlagen.length} Feld(er) ließen sich nicht schreiben (${fehlgeschlagen.slice(0, 3).join(', ')}).`)
      return { name: d.name, daten }
    }
    const f = fertigeFassung(d, await lade(d.id)); if (f.hinweis) hinweise.push(`${f.name}: ${f.hinweis}.`); return f }
  const einzelDateien: FertigeDatei[] = []
  for (const d of einzeln) einzelDateien.push(await baue(d))
  const imPaket: FertigeDatei[] = []
  for (const d of paket) imPaket.push(await baue(d))
  const einzelNamen = eindeutigeNamen(einzelDateien.map((f) => f.name))
  einzelDateien.forEach((f, i) => { f.name = (entwurf ? ENTWURF : '') + einzelNamen[i] })
  let zip: FertigeDatei | null = null
  const inhalt: string[] = []
  if (imPaket.length || nachweise.length) {
    const namen = eindeutigeNamen(imPaket.map((f) => f.name)), nNamen = eindeutigeNamen(nachweise.map((n) => n.name))
    const teile: Zippable = {}
    imPaket.forEach((f, i) => { teile[namen[i]] = f.daten; inhalt.push(namen[i]) })
    nachweise.forEach((n, i) => { teile[`Nachweise/${nNamen[i]}`] = n.daten; inhalt.push(`Nachweise/${nNamen[i]}`) })
    zip = { name: (entwurf ? ENTWURF : '') + paketName(a), daten: zipSync(teile, { level: 6 }) }
  }
  return { einzeln: einzelDateien, zip, inhalt, hinweise }
}
