// ============================================================
// SCAFFOLD OS – Aufmaß-Cockpit: Übersicht eines Aufmaßes aus den gespeicherten Schritten (reine Logik, nur lesend)
//
// Das Cockpit zeigt auf einen Blick: welche der sechs Schritte erledigt sind, welche Fassaden mit Maß erfasst sind,
// welche Fläche sich daraus ergibt und was als Nächstes zu tun ist. Es rechnet nur aus dem, was gespeichert ist –
// nichts wird geschätzt oder ergänzt. Fehlt eine Angabe, steht sie als „offen“ da.
//
// Fassaden: Der Assistent kennt die Hauptfassade (Länge × Höhe) und weitere Abschnitte (Bezeichnung, Länge, Höhe).
// Jede davon ist eine Karte; „erfasst“ heißt: Länge und Höhe sind eingetragen.
// ============================================================

import { leiteStepsAusKiResultAb } from '@/lib/aufmass-projekt-session'

export const COCKPIT_SCHRITTE = ['Projekt', 'Gebäude', 'Gerüst', 'Sicherheit', 'Material', 'Planung'] as const

export interface CockpitSchritt { nr: number; name: string; fertig: boolean; /** was fehlt bzw. was eingetragen ist, in einem kurzen Satz */ stand: string }
export interface CockpitFassade { name: string; laengeM: number | null; hoeheM: number | null; flaecheM2: number | null; erfasst: boolean; fehlt: string; /** aus einem Plan übernommen und noch nicht von Hand bestätigt */ ausPlan?: boolean }
export interface Cockpit {
  projekt: string
  adresse: string
  art: 'gebaeude' | 'bruecke'
  schritte: CockpitSchritt[]
  fertig: number
  fassaden: CockpitFassade[]
  erfasst: number
  /** Summe Länge × Höhe der erfassten Fassaden; null, solange keine erfasst ist */
  flaecheM2: number | null
  /** erster offener Schritt; null = alles erledigt */
  naechster: CockpitSchritt | null
}

type Obj = Record<string, unknown>

/**
 * Aufträge, die im CAD entstanden sind, haben kein gespeichertes Schritt 2/3, nur das CAD-Gebäude. Der Assistent leitet
 * die Schritte dann daraus ab (leiteStepsAusKiResultAb) – das Cockpit tut dasselbe, damit es nicht „offen“ zeigt, wo
 * der Assistent Maße zeigt. Vorhandene Schritte werden nie überschrieben.
 */
export function mitAbgeleitetenSchritten(data: unknown): Obj {
  const d = obj(data)
  const ki = obj(d.kiResult)
  if ((d.step2 && d.step3) || Object.keys(ki).length === 0) return d
  const e = leiteStepsAusKiResultAb({ step2: d.step2, step3: d.step3 }, ki as { building?: unknown; systemId?: string })
  return { ...d, ...(e.step2 ? { step2: e.step2 } : {}), ...(e.step3 ? { step3: e.step3 } : {}) }
}
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '')
/** Zahl aus einem Formularfeld („12,5“, „12.5“, 12.5); leer, 0 oder unlesbar → null */
export function mass(v: unknown): number | null {
  const t = text(v).replace(',', '.')
  if (!t || !/^\d+(\.\d+)?$/.test(t)) return null
  const n = Number(t)
  return n > 0 ? n : null
}
const r2 = (v: number) => Math.round(v * 100) / 100

function fassade(name: string, laenge: unknown, hoehe: unknown, ausPlan = false): CockpitFassade {
  const l = mass(laenge), h = mass(hoehe)
  const fehlt = l === null && h === null ? 'Maße fehlen' : l === null ? 'Länge fehlt' : h === null ? 'Höhe fehlt' : ''
  return { name, laengeM: l, hoeheM: h, flaecheM2: l !== null && h !== null ? r2(l * h) : null, erfasst: l !== null && h !== null, fehlt, ...(ausPlan ? { ausPlan: true } : {}) }
}

/** Übersicht aus den Projektdaten (`projects.data`); beschädigte oder fehlende Daten führen nie zu einem Fehler. */
export function cockpitAus(projekt: { name?: unknown; adresse?: unknown; data?: unknown }): Cockpit {
  const d = mitAbgeleitetenSchritten(projekt.data)
  const s1 = obj(d.step1), s2 = obj(d.step2), s3 = obj(d.step3), s5 = obj(d.step5)
  const art: Cockpit['art'] = s1.projektart === 'bruecke' ? 'bruecke' : 'gebaeude'
  const name = text(s1.name) || text(projekt.name)
  const adresse = text(s1.adresse) || text(projekt.adresse)

  const abschnitte = Array.isArray(s2.abschnitte) ? s2.abschnitte.map(obj) : []
  const fassaden: CockpitFassade[] = art === 'bruecke'
    ? (Array.isArray(obj(s2.bruecke).spannweiten) ? (obj(s2.bruecke).spannweiten as unknown[]).map(obj) : []).map((f, i) => {
        const l = mass(f.spannweiteM), b = mass(f.breiteM)
        const fehlt = l === null && b === null ? 'Maße fehlen' : l === null ? 'Spannweite fehlt' : b === null ? 'Breite fehlt' : ''
        return { name: text(f.bezeichnung) || `Feld ${i + 1}`, laengeM: l, hoeheM: b, flaecheM2: l !== null && b !== null ? r2(l * b) : null, erfasst: l !== null && b !== null, fehlt }
      })
    : [fassade('Hauptfassade', s2.laenge, s2.hoehe, s2.hauptAusPlan === true), ...abschnitte.map((a, i) => fassade(text(a.bezeichnung) || `Abschnitt ${i + 2}`, a.laenge, a.hoehe, a.ausPlan === true))]
  const erfasste = fassaden.filter((f) => f.erfasst)
  const flaecheM2 = erfasste.length > 0 ? r2(erfasste.reduce((s, f) => s + (f.flaecheM2 ?? 0), 0)) : null

  const m = (v: number) => v.toLocaleString('de-DE', { maximumFractionDigits: 2 })
  const hatMaterial = ['arbeitsbuehnen', 'rahmen', 'diagonale', 'spindeltreppe', 'gelander', 'anker', 'liefertermin', 'abholtermin'].some((k) => text(s5[k]) !== '')
  const berechnet = Array.isArray(d.materialList) ? d.materialList.length > 0 : Object.keys(obj(d.materialList)).length > 0 || Object.keys(obj(d.kiResult)).length > 0
  const schritt = (nr: number, fertig: boolean, stand: string): CockpitSchritt => ({ nr, name: COCKPIT_SCHRITTE[nr - 1], fertig, stand })
  const schritte: CockpitSchritt[] = [
    schritt(1, !!name && !!adresse, name && adresse ? `${name} · ${adresse}` : !name && !adresse ? 'Kunde und Adresse fehlen' : !name ? 'Kunde fehlt' : 'Adresse fehlt'),
    schritt(2, fassaden.length > 0 && erfasste.length === fassaden.length, fassaden.length === 0 ? 'Noch keine Fassade angelegt' : erfasste.length === fassaden.length ? `${erfasste.length} ${erfasste.length === 1 ? 'Fassade' : 'Fassaden'}, ${m(flaecheM2 ?? 0)} m²` : `${fassaden.length - erfasste.length} von ${fassaden.length} ohne Maß`),
    schritt(3, text(s3.geruesttyp) !== '', text(s3.geruesttyp) !== '' ? `Gerüsttyp: ${text(s3.geruesttyp)}` : 'Gerüsttyp fehlt'),
    schritt(4, Object.keys(obj(d.step4)).length > 0, Object.keys(obj(d.step4)).length > 0 ? 'Angaben gespeichert' : 'Noch nicht gespeichert'),
    schritt(5, hatMaterial, hatMaterial ? 'Angaben gespeichert' : 'Noch keine Angabe'),
    schritt(6, berechnet, berechnet ? 'Material berechnet' : 'Noch nicht berechnet'),
  ]
  return { projekt: name, adresse, art, schritte, fertig: schritte.filter((s) => s.fertig).length, fassaden, erfasst: erfasste.length, flaecheM2, naechster: schritte.find((s) => !s.fertig) ?? null }
}
