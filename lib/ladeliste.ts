// ============================================================
// SCAFFOLD OS – Ladeliste im Projekt (reine Logik): Material von Hand zusammenstellen, so wie das Büro sie bisher aufschreibt.
// Artikel kommen aus dem Herstellerkatalog oder werden frei eingetragen. Die Liste liegt im Projekt (`projects.data.ladeliste`)
// in derselben Form wie die berechnete Stückliste, damit Materialmanager und Verladeliste (PDF/Excel) sie ohne Umweg nutzen.
// ============================================================
import type { MaterialPosition } from '@/lib/materialmanager'
import { leseZahl } from '@/lib/freies-angebot'

export const MAX_LADEZEILEN = 300
const r3 = (n: number) => Math.round(n * 1000) / 1000
const zahl = (v: unknown): number | null => leseZahl(v)
const text = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)

/** Liest gespeicherte oder eingegebene Zeilen; Zeilen ohne Bezeichnung oder ohne Menge fallen weg, beschädigte Daten ergeben eine leere Liste. */
export function leseLadeliste(roh: unknown): MaterialPosition[] {
  const liste = Array.isArray(roh) ? roh : roh && typeof roh === 'object' && Array.isArray((roh as { positionen?: unknown }).positionen) ? (roh as { positionen: unknown[] }).positionen : []
  const aus: MaterialPosition[] = []
  for (const r of liste.slice(0, MAX_LADEZEILEN)) {
    const p = (r ?? {}) as Record<string, unknown>
    const name = text(p.name, 200)
    const menge = zahl(p.quantity)
    if (!name || menge === null || menge <= 0 || menge > 1e6) continue
    const nr = text(p.articleNumber, 40)
    const gewicht = zahl(p.weightKg)
    aus.push({ name, quantity: r3(menge), unit: text(p.unit, 20) || 'Stk.', ...(nr ? { articleNumber: nr } : {}), ...(gewicht !== null && gewicht > 0 && gewicht < 1e5 ? { weightKg: r3(gewicht) } : {}) })
  }
  return aus
}

/** Gesamtgewicht in kg und Zahl der Zeilen ohne Gewichtsangabe. */
export function ladeGewicht(positionen: MaterialPosition[]): { kg: number; ohneGewicht: number } {
  let kg = 0, ohne = 0
  for (const p of positionen) { if (p.weightKg && p.weightKg > 0) kg += p.weightKg * p.quantity; else ohne++ }
  return { kg: Math.round(kg * 10) / 10, ohneGewicht: ohne }
}

/** Katalogartikel als Zeile der Ladeliste (Menge 1). */
export function zeileAusKatalog(a: { nr: string; gruppe: string; untertitel: string; attribute: Record<string, string | number> }): MaterialPosition {
  const laenge = a.attribute['Länge (m)']
  // Steht der Bereich schon im Untertitel („Blitz Stellrahmen · Blitz Stellrahmen LW …“), genügt der Untertitel
  const doppelt = !!a.untertitel && a.untertitel.toLowerCase().includes(a.gruppe.toLowerCase())
  const teile = [doppelt ? '' : a.gruppe, a.untertitel, laenge !== undefined && laenge !== '' ? `${String(laenge).replace('.', ',')} m` : ''].map((t) => String(t).trim()).filter(Boolean)
  const gewicht = zahl(a.attribute['Gewicht (kg)'])
  return { name: teile.join(' · ').slice(0, 200), quantity: 1, unit: 'Stk.', articleNumber: a.nr, ...(gewicht !== null && gewicht > 0 ? { weightKg: gewicht } : {}) }
}

/** Gleiche Artikel (gleiche Nummer bzw. gleiche Bezeichnung ohne Nummer) zu einer Zeile zusammenziehen. */
export function fuegeHinzu(liste: MaterialPosition[], neu: MaterialPosition): MaterialPosition[] {
  const schluessel = (p: MaterialPosition) => (p.articleNumber ? `nr:${p.articleNumber}` : `name:${p.name.toLowerCase()}`)
  const i = liste.findIndex((p) => schluessel(p) === schluessel(neu))
  return i < 0 ? [...liste, neu] : liste.map((p, j) => (j === i ? { ...p, quantity: r3(p.quantity + neu.quantity) } : p))
}
