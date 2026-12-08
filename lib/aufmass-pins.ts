// ============================================================
// SCAFFOLD OS – Foto-Pins an der Fassade im Aufmaß (reine Logik)
//
// Ein Pin markiert eine Stelle der Fassade (Abstand von links, Höhe über Gelände) mit kurzer Notiz und optional
// einem Foto aus den Projekt-Fotos (z. B. Vordach, Leitung, Untergrund). Hinweise für Planung und Montage –
// sie ändern keine Menge und keinen Preis.
//
// Speicherort im Format von Schritt 2 (unbekannte Schlüssel lässt der Assistent unverändert):
//   Hauptfassade: step2.pinsHaupt        weitere: step2.abschnitte[i].pins
// ============================================================

export interface FotoPin { id: string; xM: number; yM: number; notiz: string; /** Speicherpfad des Fotos in den Projekt-Fotos */ fotoPfad?: string; fotoName?: string }
export const PIN_MAX = 30
export const PIN_NOTIZ_MAX = 200

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const liste = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const r2 = (n: number) => Math.round(n * 100) / 100
const zahl = (v: unknown): number | null => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : null }
const kurz = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '')

const roh = (step2: unknown, index: number): unknown[] => { const s = obj(step2); return index === 0 ? liste(s.pinsHaupt) : liste(obj(liste(s.abschnitte)[index - 1]).pins) }

/** Pins einer Fassade (0 = Hauptfassade) in der Reihenfolge des Anlegens; unlesbare Einträge fallen weg. */
export function lesePins(step2: unknown, index: number): FotoPin[] {
  return roh(step2, index).flatMap((p): FotoPin[] => {
    const o = obj(p), x = zahl(o.x), y = zahl(o.y)
    const id = typeof o.id === 'string' ? o.id : ''
    if (!id || x === null || y === null || x < 0 || y < 0) return []
    const pfad = kurz(o.fotoPfad, 400)
    return [{ id, xM: x, yM: y, notiz: kurz(o.notiz, PIN_NOTIZ_MAX), ...(pfad ? { fotoPfad: pfad, fotoName: kurz(o.fotoName, 200) || undefined } : {}) }]
  })
}

function schreibe(step2: unknown, index: number, pins: FotoPin[]): { step2: Obj } | { fehler: string } {
  const s = obj(step2)
  const daten = pins.map((p) => ({ id: p.id, x: r2(p.xM), y: r2(p.yM), notiz: p.notiz, ...(p.fotoPfad ? { fotoPfad: p.fotoPfad, ...(p.fotoName ? { fotoName: p.fotoName } : {}) } : {}) }))
  if (index === 0) return { step2: { ...s, pinsHaupt: daten } }
  const ab = liste(s.abschnitte)
  if (!Number.isInteger(index) || index < 1 || index > ab.length) return { fehler: 'Diese Fassade gibt es nicht.' }
  return { step2: { ...s, abschnitte: ab.map((a, i) => (i === index - 1 ? { ...obj(a), pins: daten } : a)) } }
}

/** Pin anlegen oder ändern. Die Lage wird auf die Fassade begrenzt (0 … Länge, 0 … Höhe). */
export function setzePin(step2: unknown, index: number, pin: FotoPin, laengeM: number, hoeheM: number): { step2: Obj } | { fehler: string } {
  if (!pin.id) return { fehler: 'Der Pin hat keine Kennung.' }
  if (!(laengeM > 0) || !(hoeheM > 0)) return { fehler: 'Erst Länge und Höhe der Fassade eintragen.' }
  if (!Number.isFinite(pin.xM) || !Number.isFinite(pin.yM)) return { fehler: 'Die Lage des Pins ist ungültig.' }
  const notiz = kurz(pin.notiz, PIN_NOTIZ_MAX + 1)
  if (notiz.length > PIN_NOTIZ_MAX) return { fehler: `Die Notiz ist zu lang (höchstens ${PIN_NOTIZ_MAX} Zeichen).` }
  const sauber: FotoPin = { id: pin.id, xM: Math.min(laengeM, Math.max(0, pin.xM)), yM: Math.min(hoeheM, Math.max(0, pin.yM)), notiz, ...(pin.fotoPfad ? { fotoPfad: pin.fotoPfad, fotoName: pin.fotoName } : {}) }
  const alt = lesePins(step2, index)
  const gibtEs = alt.some((p) => p.id === pin.id)
  if (!gibtEs && alt.length >= PIN_MAX) return { fehler: `Mehr als ${PIN_MAX} Pins je Fassade sind nicht möglich.` }
  return schreibe(step2, index, gibtEs ? alt.map((p) => (p.id === pin.id ? sauber : p)) : [...alt, sauber])
}

export function entfernePin(step2: unknown, index: number, id: string): { step2: Obj } | { fehler: string } {
  return schreibe(step2, index, lesePins(step2, index).filter((p) => p.id !== id))
}

/** Zahl aller Pins über alle Fassaden (für die Übersicht). */
export const zaehlePins = (step2: unknown, anzahlFassaden: number): number => { let n = 0; for (let i = 0; i < anzahlFassaden; i++) n += lesePins(step2, i).length; return n }
