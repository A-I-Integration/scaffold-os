// ============================================================
// SCAFFOLD OS – Angebot eines Nachunternehmers einlesen (reine Logik, keine KI)
//
// Eingabe sind die Textzeilen der PDF mit ihrer Lage (holePdfZeilen im Browser, pdf.js). Gelesen wird nur, was wörtlich dort steht:
// Positionsnummer, Menge, Einheit, Einzelpreis, Gesamt oder „eventual“ und der Text. Überschriften erkennt die Funktion am Abstand
// (kurzer Block mit Abstand davor und danach, direkt über einer Position). Kopfdaten des Anbieters (Briefkopf, Nummern, Ansprechpartner,
// USt-ID, Unterschrift) werden NICHT gelesen und nie übernommen. Zahlungsbedingung und Bindungsfrist des Anbieters werden nicht übernommen.
// Es ist kein fester Firmenname im Code; der Name des Anbieters wird nur aus der Grußformel erkannt, um Sätze zum Prüfen zu markieren.
// ============================================================

export interface PdfZelle { x: number; s: string }
export interface PdfZeile { y: number; zellen: PdfZelle[] }

export interface FremdPosition {
  pos: string
  ueberschrift: string | null
  menge: number
  einheit: string
  text: string
  /** Einzelpreis des Anbieters in Euro (Einkauf) */
  ep: number
  /** „eventual“: wird nicht in die Summe gerechnet */
  eventual: boolean
  /** Gesamt laut Anbieter (null bei Eventualposition) – nur zur Kontrolle */
  gesamt: number | null
  /** eigener Aufschlag in Prozent für diese Position; null = der allgemeine gilt */
  prozent?: number | null
}
export interface FremdHinweis { art: 'ueberschrift' | 'punkt'; text: string }
export interface FremdLeseErgebnis {
  positionen: FremdPosition[]
  hinweise: FremdHinweis[]
  /** Nettosumme laut Anbieter (zur Kontrolle) */
  summeNetto: number | null
  summeStimmt: boolean | null
  /** nur zur Prüfung/Markierung; steht nie im Ergebnis-Angebot */
  anbieterName: string | null
  nichtUebernommen: string[]
  warnungen: string[]
}

const ABSTAND_NEUER_BLOCK = 15
const ABSTAND_ENG = 12.5
const PREIS = /^\d{1,3}(?:\.\d{3})*,\d{2}$/

export const deZahl = (s: string): number => Number(s.replace(/\./g, '').replace(',', '.'))
const roh = (z: PdfZeile) => z.zellen.map((c) => c.s.trim()).filter(Boolean).join(' ')

interface Spalten { posX: number; mengeX: number; textX: number }
const istKopf = (z: PdfZeile) => { const t = roh(z); return /\bPos\.?\b/.test(t) && /Bezeichnung/.test(t) && /Menge/.test(t) }
const istSeitenKopf = (z: PdfZeile) => { const t = roh(z); return /\bBlatt\b/.test(t) && /Angebot/.test(t) }
const spaltenAusKopf = (z: PdfZeile): Spalten | null => {
  const x = (re: RegExp) => z.zellen.find((c) => re.test(c.s))?.x
  const posX = x(/^Pos/), mengeX = x(/^Menge/), textX = x(/^Bezeichnung/)
  return posX !== undefined && mengeX !== undefined && textX !== undefined ? { posX, mengeX, textX } : null
}

/** Enthält die Zeile eine Position? Gibt die Teile zurück, sonst null. */
function leseZeile(z: PdfZeile, sp: Spalten): { pos: string; menge: number; einheit: string; text: string; ep: number; gesamt: number | null; eventual: boolean } | null {
  const posZelle = z.zellen.find((c) => c.x < sp.mengeX - 10 && /^\d+(?:\.\d+)*$/.test(c.s.trim()))
  if (!posZelle) return null
  const mengeTeile = z.zellen.filter((c) => c.x >= sp.mengeX - 10 && c.x < sp.textX - 8).map((c) => c.s.trim()).join(' ').trim()
  const m = mengeTeile.match(/^(\d+(?:\.\d{3})*(?:,\d+)?)\s*(\S+)?$/)
  if (!m) return null
  const zahlen = z.zellen.filter((c) => c.x >= sp.textX && (PREIS.test(c.s.trim()) || /^-?eventual-?$/i.test(c.s.trim()))).sort((a, b) => a.x - b.x)
  if (zahlen.length === 0) return null
  const eventual = /eventual/i.test(zahlen[zahlen.length - 1].s)
  const text = z.zellen.filter((c) => c.x >= sp.textX - 8 && !zahlen.includes(c)).sort((a, b) => a.x - b.x).map((c) => c.s.trim()).join(' ').trim()
  if (eventual) return { pos: posZelle.s.trim(), menge: deZahl(m[1]), einheit: m[2] || '', text, ep: deZahl(zahlen[0].s), gesamt: null, eventual: true }
  if (zahlen.length < 2) return null // ein einzelner Preis ist nicht eindeutig (Einzelpreis oder Gesamt) → nicht raten
  return { pos: posZelle.s.trim(), menge: deZahl(m[1]), einheit: m[2] || '', text, ep: deZahl(zahlen[0].s), gesamt: deZahl(zahlen[zahlen.length - 1].s), eventual: false }
}

interface TextZeile { text: string; abstand: number | null }
const verbinde = (zeilen: TextZeile[]): string => {
  let out = ''
  zeilen.forEach((z, i) => { out += i === 0 ? z.text : ((z.abstand ?? 0) >= ABSTAND_NEUER_BLOCK ? '\n' : ' ') + z.text })
  return out.trim()
}

export function leseFremdangebot(seiten: PdfZeile[][]): FremdLeseErgebnis {
  const positionen: FremdPosition[] = []
  const warnungen: string[] = []
  const nichtUebernommen: string[] = []
  let summeNetto: number | null = null
  let spalten: Spalten | null = null
  let modus: 'kopf' | 'tabelle' | 'hinweise' | 'ende' = 'kopf'
  let aktuell: { pos: Omit<FremdPosition, 'text' | 'ueberschrift'> & { ueberschrift: string | null }; zeilen: TextZeile[] } | null = null
  let ausstehend: TextZeile[] = [] // Textzeilen vor der ersten Position (Überschrift der ersten)
  const hinweise: FremdHinweis[] = []
  const absaetze: { text: string; bullet: boolean; seitenanfang: boolean }[] = []
  let anbieterName: string | null = null
  let grussGesehen = false

  const abschliessen = () => {
    if (!aktuell) return
    positionen.push({ ...aktuell.pos, text: verbinde(aktuell.zeilen), ueberschrift: aktuell.pos.ueberschrift })
    aktuell = null
  }

  for (const seite of seiten) {
    let vorherY: number | null = null
    let seitenStart = true
    for (const z of seite) {
      const abstand = vorherY === null ? null : vorherY - z.y
      vorherY = z.y
      const t = roh(z)
      if (!t) continue
      if (modus === 'ende') break
      if (istKopf(z)) { const sp = spaltenAusKopf(z); if (sp) { spalten = sp; if (modus === 'kopf') modus = 'tabelle' } seitenStart = true; continue }
      if (istSeitenKopf(z)) { seitenStart = true; continue }
      if (modus === 'kopf') continue

      if (modus === 'tabelle') {
        if (/Rechnungsaufstellung|Gesamtbetrag/i.test(t)) { abschliessen(); modus = 'hinweise'; seitenStart = true; continue }
        if (/Übertrag/i.test(t)) continue
        const zeile = spalten ? leseZeile(z, spalten) : null
        if (zeile) {
          // Überschrift der neuen Position: kurzer Block unmittelbar davor (Abstand davor und danach, höchstens 2 Zeilen, kein Satzende)
          const quelle: TextZeile[] = aktuell ? aktuell.zeilen : ausstehend
          let ueberschrift: string | null = null
          if ((abstand ?? 0) >= ABSTAND_NEUER_BLOCK && quelle.length > 0) {
            let k = quelle.length - 1
            while (k > 0 && (quelle[k].abstand ?? 0) <= ABSTAND_ENG) k--
            const block = quelle.slice(k)
            const t0 = verbinde(block)
            if (block.length <= 2 && (block[0].abstand ?? 0) >= ABSTAND_NEUER_BLOCK && !/[.,;]$/.test(t0) && (aktuell ? k > 0 : true)) {
              ueberschrift = t0
              quelle.splice(k)
            }
          }
          abschliessen()
          ausstehend = []
          aktuell = { pos: { pos: zeile.pos, ueberschrift, menge: zeile.menge, einheit: zeile.einheit, ep: zeile.ep, eventual: zeile.eventual, gesamt: zeile.gesamt }, zeilen: zeile.text ? [{ text: zeile.text, abstand }] : [] }
        } else if (z.zellen.length === 1 && PREIS.test(t) && z.zellen[0].x >= (spalten?.textX ?? 0)) {
          summeNetto = deZahl(t) // alleinstehende Summe am Tabellenende
        } else {
          const text = z.zellen.filter((c) => c.x >= (spalten?.textX ?? 0) - 8).map((c) => c.s.trim()).filter(Boolean).join(' ')
          if (text) (aktuell ? aktuell.zeilen : ausstehend).push({ text, abstand })
        }
        seitenStart = false
        continue
      }

      // Hinweise und Bedingungen (bis zur Grußformel)
      if (/^Gesamtbetrag\b|Netto\/EUR/.test(t)) continue // Summenzeile unter der Tabelle, kein Hinweis
      if (grussGesehen) { if (!anbieterName) anbieterName = t; modus = 'ende'; break }
      if (/^Mit freundlichen Gr/i.test(t)) { grussGesehen = true; continue }
      const bullet = /^[•·▪\-–]\s*/.test(t)
      const klartext = t.replace(/^[•·▪]\s*/, '')
      const letzter = absaetze[absaetze.length - 1]
      const fortsetzung = !bullet && !!letzter && (seitenStart ? !/[.:!?]$/.test(letzter.text) : (abstand ?? ABSTAND_NEUER_BLOCK) < ABSTAND_NEUER_BLOCK)
      if (fortsetzung) letzter.text += ' ' + klartext
      else absaetze.push({ text: klartext, bullet, seitenanfang: seitenStart })
      seitenStart = false
    }
  }
  abschliessen()

  for (const a of absaetze) {
    if (/^Zahlungsbedingung|^Bindungsfrist/i.test(a.text)) { nichtUebernommen.push(a.text); continue }
    if (a.bullet) hinweise.push({ art: 'punkt', text: a.text })
    else if (/:$/.test(a.text)) hinweise.push({ art: 'ueberschrift', text: a.text })
    else nichtUebernommen.push(a.text)
  }

  if (positionen.length === 0) warnungen.push('Es wurde keine Positionstabelle erkannt. Positionen bitte von Hand erfassen.')
  let summeStimmt: boolean | null = null
  if (positionen.length > 0) {
    const eigene = positionen.filter((p) => !p.eventual).reduce((s, p) => s + (p.gesamt ?? 0), 0)
    if (summeNetto !== null) {
      summeStimmt = Math.abs(eigene - summeNetto) < 0.005
      if (!summeStimmt) warnungen.push(`Die Summe der gelesenen Positionen (${eigene.toFixed(2)}) weicht von der Summe im Angebot (${summeNetto.toFixed(2)}) ab. Bitte die Positionen prüfen.`)
    }
    for (const p of positionen) if (!p.eventual && p.gesamt !== null && Math.abs(Math.round(p.menge * p.ep * 100) / 100 - p.gesamt) > 0.01) warnungen.push(`Position ${p.pos}: Menge mal Einzelpreis ergibt nicht den Gesamtpreis. Bitte prüfen.`)
  }
  return { positionen, hinweise, summeNetto, summeStimmt, anbieterName, nichtUebernommen, warnungen }
}

/** Textstücke einer PDF-Seite (pdf.js: str und transform) zu Zeilen zusammenfassen: Stücke auf fast gleicher Höhe gehören zusammen. */
export function zeilenAusItems(items: { str: string; transform: number[] }[]): PdfZeile[] {
  const zeilen: PdfZeile[] = []
  for (const it of items) {
    if (typeof it.str !== 'string' || !it.str.trim()) continue
    const y = it.transform[5], x = it.transform[4]
    const z = zeilen.find((l) => Math.abs(l.y - y) <= 2.5)
    if (z) z.zellen.push({ x, s: it.str }); else zeilen.push({ y, zellen: [{ x, s: it.str }] })
  }
  for (const z of zeilen) z.zellen.sort((a, b) => a.x - b.x)
  return zeilen.sort((a, b) => b.y - a.y)
}
