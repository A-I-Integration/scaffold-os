// ============================================================
// SCAFFOLD OS – Aufmaß-Cockpit: Fenster und Türen einer Fassade (reine Logik)
//
// Öffnungen gehören zu ihrer Fassade und werden bei ihr gespeichert: bei der Hauptfassade in `step2.oeffnungenHaupt`,
// bei weiteren Fassaden im Abschnitt selbst (`abschnitte[i].oeffnungen`). So wandern sie mit, wenn Abschnitte
// umsortiert oder entfernt werden, und der Assistent (Schritt 2) lässt sie unberührt.
//
// Lage: `abstand` = linke Fassadenkante bis linke Kante der Öffnung (von außen gesehen), `bruestung` = Unterkante über
// dem Gelände (Tür: 0). Alle Maße in Metern, gespeichert als Text wie im Formular („1,20“).
// ============================================================

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? { ...(v as Obj) } : {})
const liste = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : [])
const zahl = (v: unknown): number | null => {
  const t = (typeof v === 'number' ? String(v) : typeof v === 'string' ? v : '').trim().replace(',', '.')
  if (!/^\d+(\.\d+)?$/.test(t)) return null
  return Number(t)
}
const text = (v: number) => (Math.round(v * 100) / 100).toFixed(2).replace('.', ',')

export type OeffnungArt = 'fenster' | 'tuer'
export interface Oeffnung { id: string; art: OeffnungArt; breiteM: number; hoeheM: number; abstandM: number; bruestungM: number }

export const STANDARD_OEFFNUNG: Record<OeffnungArt, { breiteM: number; hoeheM: number; bruestungM: number }> = {
  fenster: { breiteM: 1.2, hoeheM: 1.4, bruestungM: 0.9 },
  tuer: { breiteM: 1.0, hoeheM: 2.1, bruestungM: 0 },
}

/** Rohdaten der Öffnungen einer Fassade (Index 0 = Hauptfassade). */
function roh(step2: unknown, index: number): Obj[] {
  const s = obj(step2)
  return index === 0 ? liste(s.oeffnungenHaupt) : liste(liste(s.abschnitte)[index - 1]?.oeffnungen)
}

/** Öffnungen einer Fassade, von links nach rechts; unlesbare Einträge fallen weg. */
export function leseOeffnungen(step2: unknown, index: number): Oeffnung[] {
  return roh(step2, index).flatMap((o): Oeffnung[] => {
    const b = zahl(o.breite), h = zahl(o.hoehe), a = zahl(o.abstand), br = zahl(o.bruestung)
    const id = typeof o.id === 'string' ? o.id : ''
    if (!id || b === null || h === null || a === null || br === null || !(b > 0) || !(h > 0)) return []
    return [{ id, art: o.art === 'tuer' ? 'tuer' : 'fenster', breiteM: b, hoeheM: h, abstandM: a, bruestungM: br }]
  }).sort((x, y) => x.abstandM - y.abstandM)
}

function schreibe(step2: unknown, index: number, neu: Oeffnung[]): Obj | null {
  const s = obj(step2)
  const daten = [...neu].sort((x, y) => x.abstandM - y.abstandM).map((o) => ({ id: o.id, art: o.art, breite: text(o.breiteM), hoehe: text(o.hoeheM), abstand: text(o.abstandM), bruestung: text(o.bruestungM) }))
  if (index === 0) return { ...s, oeffnungenHaupt: daten }
  const ab = liste(s.abschnitte)
  if (!Number.isInteger(index) || index < 1 || index > ab.length) return null
  ab[index - 1] = { ...ab[index - 1], oeffnungen: daten }
  return { ...s, abschnitte: ab }
}

/** Passt die Öffnung in die Fassade? Liefert den ersten Verstoß als Satz oder null. */
export function pruefeOeffnung(o: Oeffnung, laengeM: number, hoeheM: number): string | null {
  const name = o.art === 'tuer' ? 'Die Tür' : 'Das Fenster'
  if (!(o.breiteM >= 0.3) || !(o.hoeheM >= 0.3)) return `${name} ist kleiner als 30 cm – bitte Breite und Höhe prüfen.`
  if (o.abstandM < 0 || o.bruestungM < 0) return 'Abstand und Brüstung dürfen nicht negativ sein.'
  if (o.abstandM + o.breiteM > laengeM + 0.001) return `${name} ragt rechts über die Fassade hinaus (${text(o.abstandM + o.breiteM)} m bei ${text(laengeM)} m Länge).`
  if (o.bruestungM + o.hoeheM > hoeheM + 0.001) return `${name} ragt oben über die Fassade hinaus (${text(o.bruestungM + o.hoeheM)} m bei ${text(hoeheM)} m Höhe).`
  return null
}

/** Zwei Öffnungen überdecken sich (gemeinsame Fläche; bloßes Berühren zählt nicht). */
export function ueberlappen(a: Oeffnung, b: Oeffnung): boolean {
  const e = 0.001
  return a.abstandM < b.abstandM + b.breiteM - e && b.abstandM < a.abstandM + a.breiteM - e && a.bruestungM < b.bruestungM + b.hoeheM - e && b.bruestungM < a.bruestungM + a.hoeheM - e
}

/** Öffnung anlegen oder ändern (nach `id`). Passt sie nicht in die Fassade: Fehler, nichts geändert. */
export function setzeOeffnung(step2: unknown, index: number, o: Oeffnung, laengeM: number, hoeheM: number): { step2: Obj } | { fehler: string } {
  const f = pruefeOeffnung(o, laengeM, hoeheM)
  if (f) return { fehler: f }
  const alt = leseOeffnungen(step2, index)
  const stoert = alt.find((x) => x.id !== o.id && ueberlappen(o, x))
  if (stoert) return { fehler: `${o.art === 'tuer' ? 'Die Tür' : 'Das Fenster'} würde ${stoert.art === 'tuer' ? 'eine Tür' : 'ein Fenster'} überdecken (bei ${text(stoert.abstandM)} m von links) – bitte Abstand oder Brüstung ändern.` }
  const neu = alt.some((x) => x.id === o.id) ? alt.map((x) => (x.id === o.id ? o : x)) : [...alt, o]
  const s = schreibe(step2, index, neu)
  return s ? { step2: s } : { fehler: 'Diese Fassade gibt es nicht mehr – bitte die Seite neu laden.' }
}

export function entferneOeffnung(step2: unknown, index: number, id: string): { step2: Obj } | { fehler: string } {
  const s = schreibe(step2, index, leseOeffnungen(step2, index).filter((x) => x.id !== id))
  return s ? { step2: s } : { fehler: 'Diese Fassade gibt es nicht mehr – bitte die Seite neu laden.' }
}

/**
 * Neue Öffnung in Standardgröße an der ersten freien Stelle: 0,50 m rechts der letzten Öffnung, sonst 0,50 m vom linken Rand.
 * Ist dort kein Platz mehr, kommt null zurück (die Fassade ist voll oder zu kurz).
 */
export function neueOeffnung(vorhandene: Oeffnung[], art: OeffnungArt, laengeM: number, hoeheM: number, id: string): Oeffnung | null {
  const st = STANDARD_OEFFNUNG[art]
  const rechts = vorhandene.reduce((m, o) => Math.max(m, o.abstandM + o.breiteM), 0)
  const o: Oeffnung = { id, art, breiteM: Math.min(st.breiteM, Math.max(0.3, laengeM - 0.2)), hoeheM: Math.min(st.hoeheM, Math.max(0.3, hoeheM - st.bruestungM)), abstandM: Math.round((rechts + 0.5) * 100) / 100, bruestungM: st.bruestungM }
  if (o.abstandM + o.breiteM > laengeM) o.abstandM = Math.max(0, Math.round((laengeM - o.breiteM) * 100) / 100)
  return pruefeOeffnung(o, laengeM, hoeheM) === null && !vorhandene.some((x) => ueberlappen(o, x)) ? o : null
}

/** Beim Ziehen in der Zeichnung: Abstand auf 5 cm einrasten und in der Fassade halten. */
export function rasteAbstand(abstandM: number, breiteM: number, laengeM: number): number {
  const v = Math.round(abstandM / 0.05) * 0.05
  return Math.round(Math.min(Math.max(0, v), Math.max(0, laengeM - breiteM)) * 100) / 100
}

/** Maßkette unten: Abstände und Breiten von links nach rechts, die Summe ist die Fassadenlänge. Überlappende Öffnungen (übereinander) werden als ein Stück geführt. */
export function massKette(oeffnungen: Oeffnung[], laengeM: number): { vonM: number; bisM: number; oeffnung: boolean }[] {
  const stuecke: [number, number][] = []
  for (const o of [...oeffnungen].sort((a, b) => a.abstandM - b.abstandM)) {
    const von = Math.max(0, o.abstandM), bis = Math.min(laengeM, o.abstandM + o.breiteM)
    const l = stuecke[stuecke.length - 1]
    if (l && von <= l[1] + 0.001) l[1] = Math.max(l[1], bis)
    else stuecke.push([von, bis])
  }
  const kette: { vonM: number; bisM: number; oeffnung: boolean }[] = []
  let x = 0
  const r = (v: number) => Math.round(v * 100) / 100
  for (const [von, bis] of stuecke) {
    if (von > x + 0.001) kette.push({ vonM: r(x), bisM: r(von), oeffnung: false })
    kette.push({ vonM: r(von), bisM: r(bis), oeffnung: true })
    x = bis
  }
  if (laengeM > x + 0.001) kette.push({ vonM: r(x), bisM: r(laengeM), oeffnung: false })
  return kette
}
