// ============================================================
// SCAFFOLD OS – Besonderheiten und Notiz je Fassade im Aufmaß (reine Logik)
//
// Zu jeder Fassade lässt sich festhalten, was beim Gerüst zu beachten ist: Erker, Vordach, Wandversprung,
// Hindernis (Leitung, Bewuchs, Zufahrt …) und eine freie Notiz. Das sind Hinweise für Planung und Kalkulation –
// sie ändern keine Menge und keinen Preis. Balkone werden weiter in Schritt 2 mit Maßen erfasst, weil sie in die
// Berechnung eingehen; hier wird nur ihre Anzahl je Fassade gezeigt.
//
// Speicherort im Format von Schritt 2 (unbekannte Schlüssel lässt der Assistent unverändert):
//   Hauptfassade: step2.besonderheitenHaupt (Liste von Kennungen), step2.notizHaupt
//   weitere:      step2.abschnitte[i].besonderheiten, step2.abschnitte[i].notiz
// ============================================================

export const BESONDERHEITEN = [
  { id: 'erker', name: 'Erker' },
  { id: 'vordach', name: 'Vordach' },
  { id: 'wandversprung', name: 'Wandversprung' },
  { id: 'hindernis', name: 'Hindernis (Leitung, Bewuchs, Zufahrt)' },
] as const
export type BesonderheitId = typeof BESONDERHEITEN[number]['id']
export const NOTIZ_MAX = 1000

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const liste = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const bekannt = new Set<string>(BESONDERHEITEN.map((b) => b.id))
const nurBekannte = (v: unknown): BesonderheitId[] => BESONDERHEITEN.map((b) => b.id).filter((id) => liste(v).includes(id))

export interface FassadeExtra { besonderheiten: BesonderheitId[]; notiz: string; /** Balkone dieser Fassade laut Schritt 2 */ balkone: number }
/** Besonderheiten, Notiz und Zahl der Balkone einer Fassade (0 = Hauptfassade). Beschädigte Daten ergeben leere Angaben. */
export function leseExtra(step2: unknown, index: number): FassadeExtra {
  const s = obj(step2)
  const quelle = index === 0 ? { b: s.besonderheitenHaupt, n: s.notizHaupt } : (() => { const a = obj(liste(s.abschnitte)[index - 1]); return { b: a.besonderheiten, n: a.notiz } })()
  const balkone = liste(s.balkone).filter((x) => { const n = Number(obj(x).abschnitt); return (Number.isInteger(n) ? n : 0) === index }).length
  return { besonderheiten: nurBekannte(quelle.b), notiz: typeof quelle.n === 'string' ? quelle.n : '', balkone }
}

/** Besonderheiten und Notiz einer Fassade speichern; alle anderen Angaben bleiben, wie sie sind. */
export function setzeExtra(step2: unknown, index: number, e: { besonderheiten: readonly string[]; notiz: string }): { step2: Obj } | { fehler: string } {
  const s = obj(step2)
  const flags = BESONDERHEITEN.map((b) => b.id).filter((id) => e.besonderheiten.includes(id) && bekannt.has(id))
  const notiz = e.notiz.trim()
  if (notiz.length > NOTIZ_MAX) return { fehler: `Die Notiz ist zu lang (höchstens ${NOTIZ_MAX} Zeichen).` }
  if (index === 0) return { step2: { ...s, besonderheitenHaupt: flags, notizHaupt: notiz } }
  const ab = liste(s.abschnitte)
  if (!Number.isInteger(index) || index < 1 || index > ab.length) return { fehler: 'Diese Fassade gibt es nicht.' }
  return { step2: { ...s, abschnitte: ab.map((a, i) => (i === index - 1 ? { ...obj(a), besonderheiten: flags, notiz } : a)) } }
}

/** Zahl der Fassaden, an denen etwas zu beachten ist (Besonderheit, Notiz oder Balkon). */
export function zaehleBesonderheiten(step2: unknown, anzahlFassaden: number): number {
  let n = 0
  for (let i = 0; i < anzahlFassaden; i++) { const x = leseExtra(step2, i); if (x.besonderheiten.length > 0 || x.notiz.trim() !== '' || x.balkone > 0) n++ }
  return n
}
