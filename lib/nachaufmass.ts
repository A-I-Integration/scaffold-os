// ============================================================
// SCAFFOLD OS – Nachaufmaß nach dem Aufbau (reine Logik, ohne Server, Browser und PDF-Bibliothek)
//
// Vor Ort wird nach dem Aufbau nachgemessen (vor allem bei Neubauten). Das Nachaufmaß ist ein ZWEITER, eigener
// Stand neben dem Angebots-Aufmaß (projects.data.step2) und startet als Kopie davon. Am Ende entscheidet das Büro:
//   „ersetzt“  – das Nachaufmaß wird das gültige Aufmaß (step2); der bisherige Stand bleibt als `vorher` erhalten
//                und lässt sich zurückholen. Die Rechnung (Basis „Aufmaß“) liest step2 und rechnet damit neu.
//   „daneben“  – das Nachaufmaß bleibt als zweiter Stand gespeichert, step2 bleibt unverändert.
// Gespeichert in projects.data.nachaufmass über die bestehende PATCH-Route (Aufmaß-Rollen, keine Schema-Änderung).
// ============================================================

export type NachaufmassStand = 'offen' | 'ersetzt' | 'daneben'
export interface Nachaufmass {
  angelegtAm: string
  /** Maße des Nachaufmaßes im Format von projects.data.step2 */
  step2: Record<string, unknown>
  stand: NachaufmassStand
  entschiedenAm?: string
  /** Angebots-Aufmaß vor dem Ersetzen (nur bei Stand „ersetzt“) */
  vorher?: Record<string, unknown>
}
export interface NachaufmassZeile { index: number; name: string; laenge: string; hoehe: string }

const MAX_BYTES = 200_000
const STAENDE: readonly string[] = ['offen', 'ersetzt', 'daneben']
const istObjekt = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const klon = <T>(v: T): T => JSON.parse(JSON.stringify(v))
const zeitIso = (s: unknown): string => (typeof s === 'string' && s.length >= 10 && s.length <= 40 ? s : '')

/** Prüft und bereinigt ein gespeichertes Nachaufmaß (auch auf dem Server vor dem Speichern); null = ungültig. */
export function leseNachaufmass(v: unknown): Nachaufmass | null {
  if (!istObjekt(v) || !istObjekt(v.step2) || !STAENDE.includes(String(v.stand))) return null
  const angelegtAm = zeitIso(v.angelegtAm)
  if (!angelegtAm) return null
  const out: Nachaufmass = { angelegtAm, step2: klon(v.step2), stand: v.stand as NachaufmassStand }
  const entschieden = zeitIso(v.entschiedenAm)
  if (entschieden) out.entschiedenAm = entschieden
  if (out.stand === 'ersetzt' && istObjekt(v.vorher)) out.vorher = klon(v.vorher)
  try { if (JSON.stringify(out).length > MAX_BYTES) return null } catch { return null }
  return out
}

/** Neues Nachaufmaß: Kopie des Angebots-Aufmaßes, damit nur die Abweichungen eingetragen werden müssen. */
export function neuesNachaufmass(step2: unknown, jetzt: string): Nachaufmass {
  return { angelegtAm: jetzt, step2: istObjekt(step2) ? klon(step2) : {}, stand: 'offen' }
}

/** Die Maßzeilen zum Bearbeiten: Hauptfassade (Index 0) und Abschnitte (Index 1 …), Benennung wie im Cockpit. */
export function nachaufmassZeilen(step2: Record<string, unknown>): NachaufmassZeile[] {
  const s = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '')
  const abschnitte = Array.isArray(step2.abschnitte) ? step2.abschnitte.filter(istObjekt) : []
  return [
    { index: 0, name: 'Hauptfassade', laenge: s(step2.laenge), hoehe: s(step2.hoehe) },
    ...abschnitte.map((a, i) => ({ index: i + 1, name: s(a.bezeichnung).trim() || `Abschnitt ${i + 2}`, laenge: s(a.laenge), hoehe: s(a.hoehe) })),
  ]
}

/** Eingabe wie „29,71“ oder „12“ → gespeicherte Schreibweise „29.71“; null bei ungültigem Wert (leer ist erlaubt). */
export function masseingabe(text: string): string | null {
  const t = text.trim().replace(',', '.')
  if (t === '') return ''
  if (!/^\d{1,4}(\.\d{0,3})?$/.test(t)) return null
  const n = Number(t)
  return Number.isFinite(n) && n >= 0 && n <= 1000 ? t : null
}

/** Setzt Länge oder Höhe einer Zeile im Nachaufmaß (nur solange es offen ist). Ungültige Eingaben ändern nichts. */
export function setzeNachMass(na: Nachaufmass, index: number, feld: 'laenge' | 'hoehe', eingabe: string): Nachaufmass {
  if (na.stand !== 'offen') return na
  const wert = masseingabe(eingabe)
  if (wert === null) return na
  const step2 = klon(na.step2)
  if (index === 0) { step2[feld] = wert; return { ...na, step2 } }
  const abschnitte = Array.isArray(step2.abschnitte) ? [...(step2.abschnitte as unknown[])] : []
  const a = abschnitte[index - 1]
  if (!istObjekt(a)) return na
  abschnitte[index - 1] = { ...a, [feld]: wert }
  step2.abschnitte = abschnitte
  return { ...na, step2 }
}

export interface UebernahmeErgebnis { fehler: string | null; patch: { step2?: Record<string, unknown>; nachaufmass: Nachaufmass } | null }

/** Entscheidung des Büros: ersetzt das Angebots-Aufmaß oder bleibt daneben. Liefert die Daten für EINE Speicherung. */
export function entscheideNachaufmass(step2Aktuell: unknown, na: Nachaufmass, modus: 'ersetzt' | 'daneben', jetzt: string): UebernahmeErgebnis {
  if (na.stand !== 'offen') return { fehler: 'Das Nachaufmaß ist schon entschieden.', patch: null }
  if (modus === 'daneben') return { fehler: null, patch: { nachaufmass: { ...na, stand: 'daneben', entschiedenAm: jetzt } } }
  return {
    fehler: null,
    patch: {
      step2: klon(na.step2),
      nachaufmass: { ...na, stand: 'ersetzt', entschiedenAm: jetzt, vorher: istObjekt(step2Aktuell) ? klon(step2Aktuell) : {} },
    },
  }
}

/** Zurück auf das Angebots-Aufmaß: stellt das ersetzte Aufmaß wieder her, das Nachaufmaß wird wieder offen bearbeitbar. */
export function macheErsetzenRueckgaengig(na: Nachaufmass): UebernahmeErgebnis {
  if (na.stand !== 'ersetzt' || !na.vorher) return { fehler: 'Es gibt nichts rückgängig zu machen.', patch: null }
  const { vorher, entschiedenAm: _e, ...rest } = na
  void _e
  return { fehler: null, patch: { step2: klon(vorher), nachaufmass: { ...rest, stand: 'offen' } } }
}
