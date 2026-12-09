// ============================================================
// SCAFFOLD OS – GAEB-Angebot: Leistungsverzeichnis einer Ausschreibung (X83) lesen und als Angebotsdatei (X84) zurückgeben (reine Logik)
//
// leseLv        liest Titel und Positionen (Ordnungszahl, Kurz- und Langtext, Menge, Einheit) in der Reihenfolge der Datei.
// schreibeX84   trägt Einheitspreise (UP) und Gesamtbeträge (IT) bei den Positionen ein, schreibt die Summen je Titel (Totals) und
//               setzt die Austauschphase auf 84. Alles andere in der Datei bleibt Zeichen für Zeichen gleich: Kennungen, Texte,
//               Gliederung und Namensraum der Vergabestelle. So kann deren Programm das Angebot der Ausschreibung wieder zuordnen.
// Es wird bewusst nicht neu aufgebaut (ein Neuschreiben verändert Textformatierung und Reihenfolge), sondern gezielt ergänzt.
// Geprüft mit der Bibliothek pyGAEB (liest die erzeugte Datei als X84 mit denselben Preisen und Summen zurück);
// nicht geprüft gegen die amtlichen Schemadateien des GAEB.
// ============================================================

import { dekodiereGaeb90, gaeb90NachXml, istGaeb90 } from '@/lib/gaeb90'

export interface LvPosition {
  /** laufende Nummer der Position in der Datei (0, 1, 2 …): Schlüssel für die Preise */
  index: number
  /** Ordnungszahl, z. B. 01.02.03.0010 */
  oz: string
  /** Nummer des Titels, zu dem die Position gehört (Index in `titel`), -1 ohne Titel */
  titel: number
  kurztext: string
  langtext: string
  menge: number
  einheit: string
  /** Wahl-/Alternativposition ohne Gesamtbetrag: zählt nicht in die Summe */
  ohneGesamt: boolean
  /** Einheitspreis, der schon in der Datei steht */
  preis: number | null
}
export interface LvTitel { index: number; oz: string; text: string; ebene: number; eltern: number }
export interface Lv { projekt: string; bezeichnung: string; waehrung: string; phase: string; titel: LvTitel[]; positionen: LvPosition[] }

const entschluessle = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&')
/** Text ohne Auszeichnung; Absätze, Zeilenumbrüche und Aufzählungspunkte werden zu Zeilen. */
const klartext = (xml: string | undefined): string => entschluessle((xml ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/<li\b[^>]*>/gi, '\n• ').replace(/<\/(p|li|div)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/[ \t]*\n[ \t]*/g, '\n').replace(/[ \t]{2,}/g, ' ')).replace(/\n{3,}/g, '\n\n').trim()
const inhalt = (xml: string, tag: string): string | undefined => (xml.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`)) || [])[1]
const attr = (tag: string, name: string): string => entschluessle((tag.match(new RegExp(`\\b${name}="([^"]*)"`)) || [])[1] ?? '')
const zahl = (s: string | undefined): number | null => { if (s == null) return null; const n = parseFloat(s.trim().replace(',', '.')); return Number.isFinite(n) ? n : null }
export const runde2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

interface Knoten { i: number; art: 'titel' | 'position'; von: number; bis: number; kopfEnde: number; koerperEnde: number; eltern: number; nr: string; kinder: number[] }

/** Zerlegt die Datei in Titel (BoQCtgy) und Positionen (Item) mit ihren Stellen im Text. */
function gliedere(xml: string): Knoten[] {
  const knoten: Knoten[] = []
  const stapel: number[] = []
  // nur der Vergabeteil zählt (Award); Anmerkungen (Remark) enthalten keine Positionen
  const re = /<(\/?)(BoQCtgy|Item|BoQBody|Remark)\b([^>]*?)(\/?)>/g
  let m: RegExpExecArray | null, inRemark = 0
  while ((m = re.exec(xml))) {
    const zu = m[1] === '/', tag = m[2], leer = m[4] === '/'
    if (tag === 'Remark') { if (!leer) inRemark += zu ? -1 : 1; continue }
    if (inRemark) continue
    if (tag === 'BoQBody') {
      // das schließende BoQBody eines Titels: dahinter stehen seine Summen
      if (zu && stapel.length) { const k = knoten[stapel[stapel.length - 1]]; if (k.art === 'titel') k.koerperEnde = m.index + m[0].length }
      continue
    }
    if (!zu) {
      const eltern = stapel.length ? stapel[stapel.length - 1] : -1
      const k: Knoten = { i: knoten.length, art: tag === 'Item' ? 'position' : 'titel', von: m.index, bis: -1, kopfEnde: m.index + m[0].length, koerperEnde: -1, eltern, nr: [attr(m[3], 'RNoPart'), attr(m[3], 'RNoIndex')].filter(Boolean).join(''), kinder: [] }
      knoten.push(k)
      if (eltern >= 0) knoten[eltern].kinder.push(knoten.length - 1)
      if (leer) k.bis = k.kopfEnde; else stapel.push(knoten.length - 1)
    } else {
      const i = stapel.pop()
      if (i !== undefined) knoten[i].bis = m.index + m[0].length
    }
  }
  if (knoten.some((k) => k.bis < 0)) throw new Error('Die GAEB-Datei ist unvollständig oder beschädigt.')
  return knoten
}

/** Liest das Leistungsverzeichnis. Wirft, wenn die Datei keine GAEB-XML-Datei mit Positionen ist. */
export function leseLv(xml: string): Lv {
  if (!/<GAEB\b/.test(xml)) throw new Error('Das ist keine lesbare GAEB-Datei (X83 oder D83).')
  const alle = gliedere(xml)
  // Stellen je Gliederungsebene (BoQBkdn): Titel-Ebenen und Position
  const stufen = [...xml.matchAll(/<BoQBkdn>([\s\S]*?)<\/BoQBkdn>/g)].map((b) => ({ typ: (inhalt(b[1], 'Type') ?? '').trim(), laenge: Number(inhalt(b[1], 'Length')) || 0 }))
  const titelLaengen = stufen.filter((s) => s.typ === 'BoQLevel' || s.typ === 'Lot').map((s) => s.laenge)
  const posLaenge = stufen.find((s) => s.typ === 'Item')?.laenge ?? 0
  const fuell = (nr: string, l: number) => (/^\d+$/.test(nr) && l > nr.length ? nr.padStart(l, '0') : nr)

  const titel: LvTitel[] = [], positionen: LvPosition[] = []
  const titelIndex = new Map<number, number>()
  const ozVon = (k: Knoten): string[] => {
    const teile: string[] = []
    let e = k.eltern
    while (e >= 0) { teile.unshift(alle[e].nr); e = alle[e].eltern }
    return teile.map((t, i) => fuell(t, titelLaengen[i] ?? 0))
  }
  for (const k of alle) {
    const stueck = xml.slice(k.von, k.bis)
    if (k.art === 'titel') {
      const kopf = xml.slice(k.kopfEnde, k.kinder.length ? alle[k.kinder[0]].von : k.bis)
      const eigene = [...ozVon(k), fuell(k.nr, titelLaengen[ozVon(k).length] ?? 0)]
      titelIndex.set(k.i, titel.length)
      titel.push({ index: titel.length, oz: eigene.join('.'), text: klartext(inhalt(kopf, 'LblTx')), ebene: eigene.length, eltern: k.eltern >= 0 ? titelIndex.get(k.eltern) ?? -1 : -1 })
      continue
    }
    const ohneText = stueck.replace(/<Description>[\s\S]*?<\/Description>/g, '')
    const provis = (inhalt(ohneText, 'Provis') ?? '').trim()
    positionen.push({
      index: positionen.length, oz: [...ozVon(k), fuell(k.nr, posLaenge)].join('.'), titel: k.eltern >= 0 ? titelIndex.get(k.eltern) ?? -1 : -1,
      kurztext: klartext(inhalt(stueck, 'OutlineText')), langtext: klartext(inhalt(stueck, 'DetailTxt')),
      menge: zahl(inhalt(ohneText, 'Qty')) ?? 0, einheit: entschluessle((inhalt(ohneText, 'QU') ?? '').trim()),
      ohneGesamt: provis === 'WithoutTotal' || /<NotAppl\b/.test(ohneText), preis: zahl(inhalt(ohneText, 'UP')),
    })
  }
  if (!positionen.length) throw new Error('In der GAEB-Datei wurden keine Positionen gefunden.')
  return {
    projekt: klartext(inhalt(xml, 'LblPrj')) || klartext(inhalt(xml, 'NamePrj')), bezeichnung: [klartext(inhalt(inhalt(xml, 'BoQInfo') ?? '', 'Name')), klartext(inhalt(xml, 'LblBoQ'))].filter(Boolean).join(' – '),
    waehrung: klartext(inhalt(xml, 'Cur')) || 'EUR', phase: (inhalt(xml, 'DP') ?? '').trim(), titel, positionen,
  }
}
export interface Summen { netto: number; jeTitel: number[]; jePosition: (number | null)[]; offen: number }
/** Gesamtbetrag je Position (Menge × Einheitspreis, auf Cent gerundet), Summe je Titel (mit Untertiteln) und Angebotssumme netto. */
export function rechneSummen(lv: Lv, preise: Record<number, number | null | undefined>): Summen {
  const jePosition = lv.positionen.map((p) => { const ep = preise[p.index]; return ep == null || !Number.isFinite(ep) ? null : runde2(p.menge * ep) })
  const jeTitel = lv.titel.map(() => 0)
  let netto = 0, offen = 0
  lv.positionen.forEach((p, i) => {
    const g = jePosition[i]
    if (g == null) { offen++; return }
    if (p.ohneGesamt) return
    netto = runde2(netto + g)
    for (let t = p.titel; t >= 0; t = lv.titel[t].eltern) jeTitel[t] = runde2(jeTitel[t] + g)
  })
  return { netto, jeTitel, jePosition, offen }
}

/**
 * Erzeugt die Angebotsdatei (X84) aus der Ausschreibungsdatei und den Einheitspreisen (je Positionsnummer aus leseLv).
 * Positionen ohne Preis bleiben ohne Preisangabe.
 */
export function schreibeX84(xml: string, preise: Record<number, number | null | undefined>): string {
  const lv = leseLv(xml)
  const summen = rechneSummen(lv, preise)
  const alle = gliedere(xml)
  const aenderungen: { von: number; bis: number; neu: string }[] = []
  let pos = 0, tit = 0
  for (const k of alle) {
    if (k.art === 'position') {
      const p = lv.positionen[pos], ep = preise[p.index], gesamt = summen.jePosition[pos]
      pos++
      const stueck = xml.slice(k.von, k.bis)
      // vorhandene Preisangaben der Position entfernen (außerhalb des Beschreibungstextes gibt es sie nur einmal)
      for (const alt of stueck.matchAll(/[ \t]*<(UP|IT)>[^<]*<\/\1>\r?\n?/g)) aenderungen.push({ von: k.von + (alt.index ?? 0), bis: k.von + (alt.index ?? 0) + alt[0].length, neu: '' })
      if (ep == null || !Number.isFinite(ep) || gesamt == null) continue
      // Preis hinter die Einheit (QU), sonst hinter die Menge, sonst an den Anfang der Position
      const anker = stueck.match(/<QU>[^<]*<\/QU>/) || stueck.match(/<Qty>[^<]*<\/Qty>/)
      const stelle = anker ? k.von + (anker.index ?? 0) + anker[0].length : k.kopfEnde
      const einzug = anker ? (xml.slice(0, k.von + (anker.index ?? 0)).match(/\n([ \t]*)$/) || ['', ''])[1] : ''
      const umbruch = anker && /\n[ \t]*$/.test(xml.slice(0, k.von + (anker.index ?? 0))) ? `\n${einzug}` : ''
      aenderungen.push({ von: stelle, bis: stelle, neu: `${umbruch}<UP>${ep.toFixed(2)}</UP>${p.ohneGesamt ? '' : `${umbruch}<IT>${gesamt.toFixed(2)}</IT>`}` })
      continue
    }
    const summe = summen.jeTitel[tit++]
    if (k.koerperEnde < 0) continue
    // vorhandene Summen des Titels (zwischen seinem Körper und seinem Ende) ersetzen
    const rest = xml.slice(k.koerperEnde, k.bis)
    const alt = rest.match(/\s*<Totals>[\s\S]*?<\/Totals>/)
    const einzug = (xml.slice(0, k.koerperEnde).match(/\n([ \t]*)<\/BoQBody>$/) || ['', ''])[1]
    const umbruch = /\n[ \t]*<\/BoQBody>$/.test(xml.slice(0, k.koerperEnde)) ? `\n${einzug}` : ''
    aenderungen.push({ von: k.koerperEnde, bis: k.koerperEnde + (alt && alt.index === 0 ? alt[0].length : 0), neu: `${umbruch}<Totals>${umbruch ? `${umbruch} ` : ''}<Total>${summe.toFixed(2)}</Total>${umbruch}</Totals>` })
  }
  // Austauschphase 84 (Angebotsabgabe)
  const dp = xml.match(/<DP>\s*\d+\s*<\/DP>/)
  if (dp) aenderungen.push({ von: dp.index ?? 0, bis: (dp.index ?? 0) + dp[0].length, neu: '<DP>84</DP>' })
  aenderungen.sort((a, b) => b.von - a.von || b.bis - a.bis)
  let aus = xml
  for (const a of aenderungen) aus = aus.slice(0, a.von) + a.neu + aus.slice(a.bis)
  return aus
}

/** Preis aus deutscher Eingabe („1.234,56“, „12,5“, „12.5“); leer oder ungültig → null. */
export function lesePreis(eingabe: string | null | undefined): number | null {
  const t = String(eingabe ?? '').replace(/[€\s]/g, '')
  if (!t) return null
  const n = /,/.test(t) ? Number(t.replace(/\./g, '').replace(',', '.')) : Number(t)
  return Number.isFinite(n) && n >= 0 ? runde2(n) : null
}
export const preisText = (n: number | null | undefined): string => (n == null ? '' : n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))

/** Zeichensatz einer GAEB-Datei aus der XML-Kopfzeile (Standard UTF-8). */
export function zeichensatzVon(anfang: Uint8Array): string {
  const kopf = String.fromCharCode(...anfang.slice(0, 200))
  const e = (kopf.match(/encoding=["']([A-Za-z0-9._-]+)["']/) || [])[1]
  return e ? e.toLowerCase() : 'utf-8'
}
/** Bytes → Text und zurück. Die Angebotsdatei wird immer als UTF-8 geschrieben; die Kopfzeile wird dazu angepasst. */
export function dekodiereGaeb(daten: Uint8Array): string {
  // GAEB 90 (D83): zeilenorientiertes Altformat, wird in GAEB-XML umgewandelt (siehe lib/gaeb90.ts)
  const kopf = String.fromCharCode(...daten.slice(0, 200))
  if (!/<\?xml|<GAEB\b/.test(kopf) && istGaeb90(daten)) return gaeb90NachXml(dekodiereGaeb90(daten))
  let satz = zeichensatzVon(daten)
  try { return new TextDecoder(satz).decode(daten) } catch { satz = 'windows-1252'; return new TextDecoder(satz).decode(daten) }
}
export function kodiereGaeb(xml: string): Uint8Array {
  return new TextEncoder().encode(xml.replace(/^(﻿?<\?xml[^>]*encoding=["'])[A-Za-z0-9._-]+(["'])/, '$1UTF-8$2'))
}
export const x84Name = (name: string): string => name.replace(/\.(x8\d|d8\d|xml)$/i, '') + '.X84'
