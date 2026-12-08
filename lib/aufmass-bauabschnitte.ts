// ============================================================
// SCAFFOLD OS – Bauabschnitt und Stand (Ampel) je Fassade im Aufmaß (reine Logik)
//
// Jede Fassade kann einem Bauabschnitt zugeordnet werden (freier Name, z. B. „BA 1“) und trägt einen Stand:
//   rot   = grob erfasst (Angebot)      gelb = in Aufbau / Teilaufmaß      grün = abgenommen, abrechnungsfertig
// Das sind Angaben zur Gliederung und zum Fortschritt – sie ändern keine Menge und keinen Preis.
//
// Speicherort im Format von Schritt 2 (unbekannte Schlüssel lässt der Assistent unverändert):
//   Hauptfassade: step2.bauabschnittHaupt, step2.standHaupt
//   weitere:      step2.abschnitte[i].bauabschnitt, step2.abschnitte[i].stand
// ============================================================

export const STAENDE = [
  { id: 'rot', name: 'Grob erfasst (Angebot)', farbe: '#dc2626' },
  { id: 'gelb', name: 'In Aufbau / Teilaufmaß', farbe: '#f59e0b' },
  { id: 'gruen', name: 'Abgenommen, abrechnungsfertig', farbe: '#16a34a' },
] as const
export type StandId = typeof STAENDE[number]['id']
export const BA_NAME_MAX = 40

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const liste = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const alsStand = (v: unknown): StandId => (STAENDE.some((s) => s.id === v) ? (v as StandId) : 'rot')
const alsName = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
export const standVon = (id: StandId) => STAENDE.find((s) => s.id === id) ?? STAENDE[0]

export interface FassadeAbschnitt { bauabschnitt: string; stand: StandId }

/** Bauabschnitt und Stand einer Fassade (0 = Hauptfassade). Ohne Angabe: kein Bauabschnitt, Stand rot. */
export function leseAbschnitt(step2: unknown, index: number): FassadeAbschnitt {
  const s = obj(step2)
  if (index === 0) return { bauabschnitt: alsName(s.bauabschnittHaupt), stand: alsStand(s.standHaupt) }
  const a = obj(liste(s.abschnitte)[index - 1])
  return { bauabschnitt: alsName(a.bauabschnitt), stand: alsStand(a.stand) }
}

/** Bauabschnitt und Stand einer Fassade speichern; alle anderen Angaben bleiben, wie sie sind. */
export function setzeAbschnitt(step2: unknown, index: number, e: { bauabschnitt: string; stand: string }): { step2: Obj } | { fehler: string } {
  const s = obj(step2)
  const name = e.bauabschnitt.trim()
  if (name.length > BA_NAME_MAX) return { fehler: `Der Name des Bauabschnitts ist zu lang (höchstens ${BA_NAME_MAX} Zeichen).` }
  const stand = alsStand(e.stand)
  if (index === 0) return { step2: { ...s, bauabschnittHaupt: name, standHaupt: stand } }
  const ab = liste(s.abschnitte)
  if (!Number.isInteger(index) || index < 1 || index > ab.length) return { fehler: 'Diese Fassade gibt es nicht.' }
  return { step2: { ...s, abschnitte: ab.map((a, i) => (i === index - 1 ? { ...obj(a), bauabschnitt: name, stand } : a)) } }
}

const RANG: Record<StandId, number> = { rot: 0, gelb: 1, gruen: 2 }
/** Stand einer Gruppe: der am wenigsten weit fortgeschrittene ihrer Fassaden (alles grün → grün). */
export const gesamtStand = (staende: StandId[]): StandId => staende.reduce<StandId>((a, b) => (RANG[b] < RANG[a] ? b : a), staende.length ? 'gruen' : 'rot')

export interface AbschnittGruppe { name: string; indizes: number[]; stand: StandId }
/**
 * Fassaden nach Bauabschnitt gruppiert, in der Reihenfolge des ersten Auftretens; Fassaden ohne Bauabschnitt stehen
 * zuletzt unter dem leeren Namen. Ist nirgends ein Bauabschnitt eingetragen, gibt es genau eine Gruppe ohne Namen.
 */
export function gruppiereAbschnitte(step2: unknown, anzahlFassaden: number): AbschnittGruppe[] {
  const gruppen: AbschnittGruppe[] = []
  const ohne: number[] = []
  const staende: StandId[] = []
  for (let i = 0; i < anzahlFassaden; i++) {
    const x = leseAbschnitt(step2, i)
    staende.push(x.stand)
    if (!x.bauabschnitt) { ohne.push(i); continue }
    const g = gruppen.find((q) => q.name.toLowerCase() === x.bauabschnitt.toLowerCase())
    if (g) g.indizes.push(i); else gruppen.push({ name: x.bauabschnitt, indizes: [i], stand: 'rot' })
  }
  if (ohne.length > 0) gruppen.push({ name: '', indizes: ohne, stand: 'rot' })
  return gruppen.map((g) => ({ ...g, stand: gesamtStand(g.indizes.map((i) => staende[i])) }))
}

/** Bereits vergebene Namen (für die Auswahl beim Eintragen). */
export const vorhandeneBauabschnitte = (step2: unknown, anzahlFassaden: number): string[] => gruppiereAbschnitte(step2, anzahlFassaden).map((g) => g.name).filter(Boolean)
