// ============================================================
// SCAFFOLD OS – Aufmaß-Cockpit: Aufmaßblatt mit Rechenformel (reine Logik)
//
// Je Fassade eine Zeile mit der Formel „Länge × Höhe = Fläche“, Abzügen (Balkone) und der Gesamtfläche.
// Gerechnet wird ausschließlich mit lib/aufmassblatt-pdf.ts (dieselben Werte wie im Aufmaßblatt-PDF) –
// hier kommt nur die Zuordnung zur Fassade (Name, Bauabschnitt) und der Formeltext dazu.
// ============================================================
import { abschnitteAusSchritt2, berechneAufmass, fmt, MINDESTLAENGE_M } from './aufmassblatt-pdf'
import { leseAbschnitt } from './aufmass-bauabschnitte'

export interface BlattZeile {
  pos: number
  /** Index der Fassade im Cockpit (0 = Hauptfassade) */
  fassade: number
  bezeichnung: string
  bauabschnitt: string
  /** z. B. „18,40 m × 6,50 m = 119,60 m²“ */
  formel: string
  /** z. B. „− 4,00 m² (2 Balkone …)“ oder leer */
  abzug: string
  /** Hinweis, wenn die Mindestlänge angesetzt wurde */
  hinweis: string
  flaecheM2: number
}
export interface Blatt { zeilen: BlattZeile[]; gesamtM2: number; jeBauabschnitt: { name: string; flaecheM2: number }[] }

const zahl = (v: unknown) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0 }
const runde2 = (n: number) => Math.round(n * 100) / 100

/** Aufmaßblatt aus Schritt 2. `namen` sind die Fassadennamen des Cockpits (Index 0 = Hauptfassade); fehlt einer, gilt die Bezeichnung des Blatts. */
export function blattAus(step2: unknown, namen: string[] = []): Blatt {
  const s = (step2 && typeof step2 === 'object' ? step2 : {}) as Record<string, unknown>
  // Dieselbe Auswahl und Reihenfolge wie abschnitteAusSchritt2: nur Fassaden mit Länge und Höhe
  const indizes: number[] = []
  if (zahl(s.laenge) > 0 && zahl(s.hoehe) > 0) indizes.push(0)
  ;(Array.isArray(s.abschnitte) ? s.abschnitte : []).forEach((a: { laenge?: unknown; hoehe?: unknown } | null, i: number) => { if (zahl(a?.laenge) > 0 && zahl(a?.hoehe) > 0) indizes.push(i + 1) })
  const { zeilen, gesamtM2 } = berechneAufmass(abschnitteAusSchritt2(s))
  const blatt: BlattZeile[] = zeilen.map((z, k) => {
    const fassade = indizes[k] ?? k
    return {
      pos: z.pos, fassade,
      bezeichnung: (namen[fassade] || '').trim() || z.bezeichnung,
      bauabschnitt: leseAbschnitt(s, fassade).bauabschnitt,
      formel: `${fmt(z.laengeAbrechnungM)} m × ${fmt(z.hoeheM)} m = ${fmt(z.flaecheBruttoM2)} m²`,
      abzug: z.abzugM2 > 0 ? `− ${fmt(z.abzugM2)} m²${z.abzugText ? ` (${z.abzugText})` : ''}` : '',
      hinweis: z.mindestlaengeAngesetzt ? `Gemessen ${fmt(z.laengeM)} m, angesetzt mit der Mindestlänge ${fmt(MINDESTLAENGE_M)} m` : '',
      flaecheM2: z.flaecheM2,
    }
  })
  const je: { name: string; flaecheM2: number }[] = []
  for (const z of blatt) {
    if (!z.bauabschnitt) continue
    const g = je.find((q) => q.name.toLowerCase() === z.bauabschnitt.toLowerCase())
    if (g) g.flaecheM2 = runde2(g.flaecheM2 + z.flaecheM2); else je.push({ name: z.bauabschnitt, flaecheM2: z.flaecheM2 })
  }
  return { zeilen: blatt, gesamtM2, jeBauabschnitt: je }
}
