// ============================================================
// SCAFFOLD OS – Teileliste (Ladeliste) aus einer Hersteller-PDF einlesen (reine Logik, keine KI)
//
// Gelesen wird nur, was wörtlich in der PDF steht. Erkanntes Format: Ladeliste mit den Spalten
//   Pos. | Anzahl | Art.-Nr. | Bezeichnung | E.-Preis [€] | Preis [€] | E.-Gew. [kg] | Gew. [kg]
// (so exportiert der Layher-Materialmanager). Die Preisspalten sind oft leer: Zeilen mit nur zwei Zahlen am Ende haben
// Einzel- und Gesamtgewicht, Zeilen mit vier Zahlen zusätzlich Einzel- und Gesamtpreis.
// Der Hersteller ist nicht fest verdrahtet: jede Liste in diesem Spaltenaufbau wird gelesen.
// Gegenprüfung: Anzahl × Einzelgewicht = Gewicht je Zeile; Summe der Zeilen = „Summe: … kg“ der Liste.
// Was nicht stimmt, wird als Warnung gemeldet und nicht stillschweigend übernommen oder korrigiert.
// ============================================================

import { deZahl, type PdfZeile } from '@/lib/fremdangebot-lesen'

export interface TeilePosition {
  pos: number
  anzahl: number
  artikelnr: string
  bezeichnung: string
  /** Gewicht je Stück in kg, null = nicht in der Liste */
  einzelgewichtKg: number | null
  gewichtKg: number | null
  einzelpreis: number | null
  preis: number | null
}
export interface TeilelisteErgebnis {
  positionen: TeilePosition[]
  /** Kopfzeilen der Liste wörtlich (Projekt, Höhen, zulässige Belastung) */
  kopf: string[]
  summeKgLaut: number | null
  summeKgBerechnet: number
  warnungen: string[]
}

const ZAHL = /^-?\d{1,3}(?:\.\d{3})*,\d{1,3}$/
const UMLAUT = /^[äöüßÄÖÜ]$/
const KOPF = /^(Projekt|Standhöhe|Zulässige Belastung|Zg\.-Nr|Auftrag-Nr|Kunden-Nr|Auftraggeber|Lieferadresse|Liefertermin|Bearbeiter)\b/i

/** pdf.js zerlegt Wörter an Umlauten in Teile ohne Leerraum: einzelne Umlaut-Teile werden nahtlos angefügt. */
function verbinde(teile: string[]): string {
  let out = ''
  teile.forEach((t, i) => {
    const s = t.trim()
    if (!s) return
    const klebt = i > 0 && (UMLAUT.test(s) || UMLAUT.test(teile[i - 1].trim()))
    out += (out && !klebt ? ' ' : '') + s
  })
  return out.replace(/\s+/g, ' ').trim()
}
const rund2 = (n: number) => Math.round(n * 100 + 1e-9) / 100

export function leseTeileliste(seiten: PdfZeile[][]): TeilelisteErgebnis {
  const positionen: TeilePosition[] = []
  const kopf: string[] = []
  const warnungen: string[] = []
  let summeKgLaut: number | null = null

  for (const zeilen of seiten) {
    for (const z of zeilen) {
      const text = verbinde(z.zellen.map((c) => c.s))
      if (!text) continue
      const summe = text.match(/^Summe:?\s*(\d{1,3}(?:\.\d{3})*,\d{1,3})\s*kg\b/i)
      if (summe) { summeKgLaut = deZahl(summe[1]); continue }
      const m = text.match(/^(\d{1,3})\s+(\d{1,5})\s+(\d{5,})\s+(.+)$/)
      if (m) {
        // Zahlen am Ende abtrennen (Komma-Zahlen; Maße in der Bezeichnung nutzen Punkte und bleiben im Text)
        const teile = m[4].split(' ')
        const zahlen: number[] = []
        while (teile.length > 1 && ZAHL.test(teile[teile.length - 1]) && zahlen.length < 4) zahlen.unshift(deZahl(teile.pop() as string))
        const bezeichnung = teile.join(' ').trim()
        let einzelpreis: number | null = null, preis: number | null = null, einzelgewichtKg: number | null = null, gewichtKg: number | null = null
        if (zahlen.length === 4) [einzelpreis, preis, einzelgewichtKg, gewichtKg] = zahlen
        else if (zahlen.length === 2) [einzelgewichtKg, gewichtKg] = zahlen
        else warnungen.push(`Position ${m[1]} (${m[3]}): Gewichte nicht eindeutig lesbar (${zahlen.length} Zahlen am Zeilenende) – bitte prüfen.`)
        positionen.push({ pos: Number(m[1]), anzahl: Number(m[2]), artikelnr: m[3], bezeichnung, einzelgewichtKg, gewichtKg, einzelpreis, preis })
        continue
      }
      if (KOPF.test(text)) kopf.push(text)
    }
  }

  if (positionen.length === 0) warnungen.push('In der PDF wurden keine Positionen im Spaltenaufbau Pos. / Anzahl / Art.-Nr. / Bezeichnung erkannt.')

  let summeKgBerechnet = 0
  for (const p of positionen) {
    if (p.gewichtKg !== null) summeKgBerechnet += p.gewichtKg
    if (p.einzelgewichtKg !== null && p.gewichtKg !== null && Math.abs(p.anzahl * p.einzelgewichtKg - p.gewichtKg) > 0.01 * Math.max(1, p.anzahl)) {
      warnungen.push(`Position ${p.pos} (${p.artikelnr}): ${p.anzahl} × ${p.einzelgewichtKg.toLocaleString('de-DE')} kg ergibt nicht ${p.gewichtKg.toLocaleString('de-DE')} kg.`)
    }
  }
  summeKgBerechnet = rund2(summeKgBerechnet)
  if (summeKgLaut !== null && Math.abs(summeKgLaut - summeKgBerechnet) > 0.01) {
    warnungen.push(`Die Summe der Zeilen (${summeKgBerechnet.toLocaleString('de-DE')} kg) weicht von der Summe laut Liste (${summeKgLaut.toLocaleString('de-DE')} kg) ab.`)
  }
  const nummern = positionen.map((p) => p.pos)
  if (nummern.some((n, i) => i > 0 && n !== nummern[i - 1] + 1)) warnungen.push('Die Positionsnummern sind nicht lückenlos – es fehlt möglicherweise eine Zeile.')

  return { positionen, kopf, summeKgLaut, summeKgBerechnet, warnungen }
}
