// ============================================================
// SCAFFOLD OS – Aufmaß-Cockpit: Fassade mit Gerüstabschnitt (Nutzungsfreigabe) verbinden (reine Logik)
//
// Jede Fassade kann mit einem Gerüstabschnitt der Baustellenmappe verknüpft werden. Der Status (Im Aufbau,
// Freigegeben, Gesperrt, …) kommt weiter aus der Baustellenmappe und wird dort mit Namen der befähigten Person
// geändert; das Cockpit zeigt ihn neben der Aufmaß-Ampel an.
//
// Speicherort im Format von Schritt 2 (unbekannte Schlüssel bleiben unberührt):
//   Hauptfassade: step2.freigabeHaupt              weitere: step2.abschnitte[i].freigabeAbschnitt
// Werte sind die id (UUID) eines Gerüstabschnitts oder '' für „keine Zuordnung“.
// ============================================================
import { STATUS, istStatus, type AbschnittStatus } from './geruest-abschnitte'

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const liste = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface GeruestAbschnittKurz { id: string; bezeichnung: string; status: AbschnittStatus }
export interface FreigabeInfo { id: string; bezeichnung: string; status: AbschnittStatus; label: string; ton: 'gruen' | 'orange' | 'rot' | 'grau' }

/** Verknüpfung der Fassade (Index 0 = Hauptfassade). '' = nicht verknüpft. */
export function leseFreigabe(step2: unknown, index: number): string {
  const s = obj(step2)
  const v = index === 0 ? s.freigabeHaupt : obj(liste(s.abschnitte)[index - 1]).freigabeAbschnitt
  return typeof v === 'string' && UUID.test(v) ? v : ''
}

/** Verknüpfung speichern. '' = Verknüpfung lösen. Alle anderen Angaben bleiben, wie sie sind. */
export function setzeFreigabe(step2: unknown, index: number, id: string): { step2: Obj } | { fehler: string } {
  const s = obj(step2)
  const wert = id === '' ? '' : UUID.test(id) ? id : null
  if (wert === null) return { fehler: 'Unbekannte Kennung des Gerüstabschnitts.' }
  if (index === 0) return { step2: { ...s, freigabeHaupt: wert } }
  const ab = liste(s.abschnitte)
  if (!Number.isInteger(index) || index < 1 || index > ab.length) return { fehler: 'Diese Fassade gibt es nicht.' }
  return { step2: { ...s, abschnitte: ab.map((a, i) => (i === index - 1 ? { ...obj(a), freigabeAbschnitt: wert } : a)) } }
}

/** Status-Info für die Anzeige im Cockpit. null = nicht verknüpft oder Abschnitt gibt es nicht mehr. */
export function freigabeInfo(step2: unknown, index: number, abschnitte: GeruestAbschnittKurz[]): FreigabeInfo | null {
  const id = leseFreigabe(step2, index)
  if (!id) return null
  const a = abschnitte.find((x) => x.id === id)
  if (!a || !istStatus(a.status)) return null
  const s = STATUS[a.status]
  return { id: a.id, bezeichnung: a.bezeichnung, status: a.status, label: s.label, ton: s.ton }
}

/** Erster Vorschlag bei der Zuordnung: Abschnitt mit demselben Namen wie die Fassade (groß/klein egal). */
export function vorschlagZuordnung(fassadenName: string, abschnitte: GeruestAbschnittKurz[]): string {
  const name = fassadenName.trim().toLowerCase()
  if (!name) return ''
  const t = abschnitte.find((a) => a.bezeichnung.trim().toLowerCase() === name)
  return t?.id ?? ''
}
