// ============================================================
// SCAFFOLD OS – Aufmaß-Cockpit: Fassaden direkt bearbeiten (reine Logik)
//
// Gespeichert wird im selben Format wie im Assistenten (Schritt 2): die Hauptfassade in `laenge`/`hoehe`, weitere
// Fassaden in `abschnitte` (Bezeichnung, Länge, Höhe). Alle übrigen Felder von Schritt 2 bleiben unberührt.
// Index 0 = Hauptfassade, 1.. = Abschnitte in ihrer Reihenfolge.
//
// Balkone verweisen auf ihren Abschnitt über dessen Nummer als Text ('0' = Hauptfassade, '1' = erster Abschnitt …).
// Wird ein Abschnitt entfernt, entfallen seine Balkone und die Verweise der folgenden rücken nach.
// ============================================================

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? { ...(v as Obj) } : {})
const liste = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : [])

/** Namen der vier Gebäudeseiten; die Hauptfassade gilt als Vorderseite. */
export const SEITEN_NAMEN = ['Rückseite', 'Linke Seite', 'Rechte Seite'] as const

export interface FassadeEingabe { bezeichnung: string; laenge: string; hoehe: string }

/** Maß als Text prüfen: leer ist erlaubt (noch offen), sonst eine positive Zahl mit Komma oder Punkt. Gibt den Text mit Komma→Punkt-neutraler Schreibweise unverändert zurück oder null bei Unsinn. */
export function pruefeMass(text: string): { ok: true; wert: string } | { ok: false; fehler: string } {
  const t = text.trim()
  if (t === '') return { ok: true, wert: '' }
  if (!/^\d+([.,]\d+)?$/.test(t) || !(Number(t.replace(',', '.')) > 0)) return { ok: false, fehler: `„${text}“ ist kein Maß – bitte eine Zahl in Metern eintragen, z. B. 12,50.` }
  if (Number(t.replace(',', '.')) > 500) return { ok: false, fehler: `${t} m ist für eine Fassade zu groß – bitte prüfen.` }
  return { ok: true, wert: t }
}

/** Fassade ändern. Index 0 = Hauptfassade (ihre Bezeichnung ist fest). Ungültige Maße oder unbekannter Index: Fehler, nichts geändert. */
export function setzeFassade(step2: unknown, index: number, e: FassadeEingabe): { step2: Obj } | { fehler: string } {
  const s = obj(step2)
  const l = pruefeMass(e.laenge), h = pruefeMass(e.hoehe)
  if (!l.ok) return { fehler: l.fehler }
  if (!h.ok) return { fehler: h.fehler }
  // Von Hand gespeichert = bestätigt: das Kennzeichen „aus dem Plan“ entfällt
  if (index === 0) { const { hauptAusPlan: _weg, ...rest } = s; void _weg; return { step2: { ...rest, laenge: l.wert, hoehe: h.wert } } }
  const ab = liste(s.abschnitte)
  if (!Number.isInteger(index) || index < 1 || index > ab.length) return { fehler: 'Diese Fassade gibt es nicht mehr – bitte die Seite neu laden.' }
  const { ausPlan: _weg, ...abRest } = ab[index - 1]; void _weg
  ab[index - 1] = { ...abRest, bezeichnung: e.bezeichnung.trim(), laenge: l.wert, hoehe: h.wert }
  return { step2: { ...s, abschnitte: ab } }
}

export const DACHFORMEN = ['Flachdach', 'Satteldach', 'Pultdach', 'Walmdach', 'Mansarddach', 'Zeltdach'] as const

/**
 * Dach des Gebäudes: Dachform und Firsthöhe (höchster Punkt über dem Gelände). Die Höhe der Fassaden bleibt die Wandhöhe –
 * daraus rechnet das Aufmaß die Gerüstfläche. Der First dient der 3D-Ansicht im CAD (Dachhöhe = First − Wandhöhe).
 * Leerer First ist erlaubt; ein First unter der Wandhöhe der Hauptfassade wird abgelehnt.
 */
export function setzeDach(step2: unknown, e: { dachform: string; firsthoehe: string }): { step2: Obj } | { fehler: string } {
  const s = obj(step2)
  const f = pruefeMass(e.firsthoehe)
  if (!f.ok) return { fehler: f.fehler }
  if (e.dachform !== '' && !(DACHFORMEN as readonly string[]).includes(e.dachform)) return { fehler: 'Unbekannte Dachform.' }
  const wand = Number(String(s.hoehe ?? '').replace(',', '.'))
  const first = f.wert === '' ? 0 : Number(f.wert.replace(',', '.'))
  if (first > 0 && wand > 0 && first < wand) return { fehler: `Der First (${f.wert} m) liegt unter der Wandhöhe der Hauptfassade (${String(s.hoehe)} m) – bitte prüfen.` }
  if (first > 0 && e.dachform === 'Flachdach') return { fehler: 'Ein Flachdach hat keinen First – bitte die Firsthöhe leeren oder die Dachform ändern.' }
  return { step2: { ...s, dachform: e.dachform, firsthoehe: f.wert } }
}

/** Neue Fassade anhängen (noch ohne Maß). Eine Bezeichnung, die es schon gibt, wird nicht doppelt angelegt. */
export function neueFassade(step2: unknown, bezeichnung: string): { step2: Obj; index: number } | { fehler: string } {
  const s = obj(step2)
  const ab = liste(s.abschnitte)
  const name = bezeichnung.trim()
  if (name && ab.some((a) => String(a.bezeichnung ?? '').trim().toLowerCase() === name.toLowerCase())) return { fehler: `„${name}“ gibt es schon.` }
  if (ab.length >= 30) return { fehler: 'Mehr als 30 weitere Fassaden sind nicht möglich.' }
  return { step2: { ...s, abschnitte: [...ab, { bezeichnung: name, laenge: '', hoehe: '' }] }, index: ab.length + 1 }
}

/** Fassade entfernen (nicht die Hauptfassade). Balkone dieser Fassade entfallen, Verweise der folgenden rücken nach. */
export function entferneFassade(step2: unknown, index: number): { step2: Obj; balkoneEntfernt: number } | { fehler: string } {
  const s = obj(step2)
  const ab = liste(s.abschnitte)
  if (index === 0) return { fehler: 'Die Hauptfassade kann nicht entfernt werden – ihre Maße lassen sich leeren.' }
  if (!Number.isInteger(index) || index < 1 || index > ab.length) return { fehler: 'Diese Fassade gibt es nicht mehr – bitte die Seite neu laden.' }
  const balkone = liste(s.balkone)
  const bleiben = balkone.filter((b) => Number(b.abschnitt) !== index).map((b) => { const n = Number(b.abschnitt); return Number.isInteger(n) && n > index ? { ...b, abschnitt: String(n - 1) } : b })
  return { step2: { ...s, abschnitte: ab.filter((_, i) => i !== index - 1), ...(Array.isArray(s.balkone) ? { balkone: bleiben } : {}) }, balkoneEntfernt: balkone.length - bleiben.length }
}
