// ============================================================
// SCAFFOLD OS – Maße aus dem Aufmaß vor Ort (Aufmaß-Assistent, Schritt 2) als Maßzeilen übernehmen (reine Logik)
//
// Vor Ort werden die Hauptfassade (Länge × Höhe) und weitere Abschnitte (Bezeichnung, Länge, Höhe) aufgenommen.
// Jeder Abschnitt mit Maß wird eine Maßzeile der gewählten Leistungsposition im gewählten Bereich.
// Jede übernommene Zeile merkt sich ihre Herkunft („vorort-0“ = Hauptfassade, „vorort-1“ = erster Abschnitt …):
//   • schon übernommene Abschnitte werden nicht doppelt angelegt,
//   • weicht das Maß vor Ort inzwischen von der Maßzeile ab, wird das gemeldet – überschrieben wird nichts.
// ============================================================
import { faktor, naechsteKennung, type AmZeile, type Aufmass } from '@/lib/aufmass-kern'

export interface VorOrtAbschnitt { herkunft: string; bezeichnung: string; laenge: string; hoehe: string }

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v).replace('.', ',') : '')
const hatMass = (v: string) => { const f = faktor(v); return f !== null && !Number.isNaN(f) && f > 0 }

/** Abschnitte mit Maß aus den gespeicherten Daten von Schritt 2; Unbrauchbares fällt weg, nie ein Fehler. */
export function abschnitteVorOrt(step2: unknown): VorOrtAbschnitt[] {
  const s = step2 && typeof step2 === 'object' ? (step2 as Record<string, unknown>) : {}
  const aus: VorOrtAbschnitt[] = []
  const haupt = { herkunft: 'vorort-0', bezeichnung: 'Hauptfassade', laenge: text(s.laenge), hoehe: text(s.hoehe) }
  if (hatMass(haupt.laenge) && hatMass(haupt.hoehe)) aus.push(haupt)
  const liste = Array.isArray(s.abschnitte) ? s.abschnitte : []
  liste.forEach((roh, i) => {
    const a = roh && typeof roh === 'object' ? (roh as Record<string, unknown>) : {}
    const z = { herkunft: `vorort-${i + 1}`, bezeichnung: text(a.bezeichnung) || `Abschnitt ${i + 2}`, laenge: text(a.laenge), hoehe: text(a.hoehe) }
    if (hatMass(z.laenge) && hatMass(z.hoehe)) aus.push(z)
  })
  return aus
}

const gleich = (x: string | number | null | undefined, y: string) => { const a = faktor(x ?? null), b = faktor(y); return a !== null && b !== null && Math.abs(a - b) < 0.0005 }

export interface VorOrtUebernahme { aufmass: Aufmass; neu: number; unveraendert: number; abweichend: string[] }

/** Legt für jeden noch nicht übernommenen Abschnitt eine Maßzeile an; bestehende Zeilen bleiben unberührt. */
export function uebernimmVorOrt(a: Aufmass, step2: unknown, ziel: { positionId: string; bereichId: string; aufbauEreignisId: string | null }, neueId: () => string): VorOrtUebernahme {
  const vorhanden = new Map(a.zeilen.filter((z) => z.herkunft).map((z) => [z.herkunft as string, z]))
  let aufmass = a
  let neu = 0, unveraendert = 0
  const abweichend: string[] = []
  for (const ab of abschnitteVorOrt(step2)) {
    const alt = vorhanden.get(ab.herkunft)
    if (alt) {
      if (gleich(alt.laenge, ab.laenge) && gleich(alt.hoehe, ab.hoehe)) unveraendert++
      else abweichend.push(`${alt.kennung} ${alt.bezeichnung}: vor Ort ${ab.laenge} × ${ab.hoehe}, im Aufmaß ${alt.laenge ?? '–'} × ${alt.hoehe ?? '–'}`)
      continue
    }
    const zeile: AmZeile = { id: neueId(), kennung: naechsteKennung(aufmass, ziel.bereichId), positionId: ziel.positionId, bereichId: ziel.bereichId, bezeichnung: ab.bezeichnung, laenge: ab.laenge, hoehe: ab.hoehe, aufbauEreignisId: ziel.aufbauEreignisId, herkunft: ab.herkunft }
    aufmass = { ...aufmass, zeilen: [...aufmass.zeilen, zeile] }
    neu++
  }
  return { aufmass, neu, unveraendert, abweichend }
}

// ── Schnellerfassung (Tablet): eine Maßzeile aus wenigen großen Feldern ──
export interface SchnellEingabe { positionId: string; bereichId: string; bezeichnung: string; anzahl: string; laenge: string; hoehe: string }

const lesbar = (v: string) => { if (!v.trim()) return true; const f = faktor(v); return f !== null && !Number.isNaN(f) }

/** Hängt eine Maßzeile an oder nennt, was fehlt. Länge ist Pflicht; Höhe und Anzahl dürfen leer bleiben (z. B. laufende Meter). */
export function zeileAusEingabe(a: Aufmass, e: SchnellEingabe, neueId: () => string): { aufmass: Aufmass } | { fehler: string } {
  if (!a.positionen.some((p) => p.id === e.positionId && p.art === 'leistung')) return { fehler: 'Bitte eine Leistungsposition wählen.' }
  if (!a.bereiche.some((b) => b.id === e.bereichId)) return { fehler: 'Bitte einen Bereich wählen.' }
  if (!hatMass(e.laenge)) return { fehler: 'Bitte eine Länge eintragen, z. B. 12,50.' }
  if (!lesbar(e.hoehe)) return { fehler: 'Die Höhe ist nicht lesbar.' }
  if (!lesbar(e.anzahl)) return { fehler: 'Die Anzahl ist nicht lesbar.' }
  const ersterAufbau = a.ereignisse.filter((x) => x.bereichId === e.bereichId && x.art === 'aufbau').sort((x, y) => x.datum.localeCompare(y.datum))[0]
  const zeile: AmZeile = {
    id: neueId(), kennung: naechsteKennung(a, e.bereichId), positionId: e.positionId, bereichId: e.bereichId, bezeichnung: e.bezeichnung.trim(),
    ...(e.anzahl.trim() ? { anzahl: e.anzahl.trim() } : {}), laenge: e.laenge.trim(), ...(e.hoehe.trim() ? { hoehe: e.hoehe.trim() } : {}),
    aufbauEreignisId: ersterAufbau?.id ?? null,
  }
  return { aufmass: { ...a, zeilen: [...a.zeilen, zeile] } }
}
