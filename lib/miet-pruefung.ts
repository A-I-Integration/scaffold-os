// ============================================================
// SCAFFOLD OS – Materialvermietung: Übergabe- und Rückgabeprüfung (reine Logik)
// Je Phase (Übergabe, Rückgabe): Materialliste mit Soll- und Ist-Stückzahl, Zustand je Position, Fotos, Bemerkung, Prüfer und Datum.
// Die Sollmengen kommen immer aus den gespeicherten Positionen der Vermietung (nie vom Browser). Die App formuliert keine
// rechtlichen Wirkungen; sie hält fest, was eingetragen wurde.
// ============================================================

import type { VermietungPosition } from '@/lib/materialvermietung'

export const PHASEN = ['uebergabe', 'rueckgabe'] as const
export type PruefPhase = (typeof PHASEN)[number]
export const PHASE_LABEL: Record<PruefPhase, string> = { uebergabe: 'Übergabe', rueckgabe: 'Rückgabe' }
export const PROTOKOLL_NAME: Record<PruefPhase, string> = { uebergabe: 'Übergabeprotokoll', rueckgabe: 'Rückgabeprotokoll' }
export const IST_LABEL: Record<PruefPhase, string> = { uebergabe: 'Übergeben', rueckgabe: 'Zurück' }

export const ZUSTAENDE = ['ok', 'verschmutzt', 'beschaedigt', 'fehlt'] as const
export type Zustand = (typeof ZUSTAENDE)[number]
export const ZUSTAND_LABEL: Record<Zustand, string> = { ok: 'In Ordnung', verschmutzt: 'Verschmutzt', beschaedigt: 'Beschädigt', fehlt: 'Fehlt' }

export const MAX_FOTOS = 20
export const MAX_FOTO_BYTES = 2_500_000

export interface PruefZeile { pos: number; bezeichnung: string; einheit: string; soll: number; ist: number | null; zustand: Zustand; notiz: string }
export interface PruefFoto { pfad: string; name: string; am: string }
export interface Pruefung { datum: string; zeilen: PruefZeile[]; fotos: PruefFoto[]; bemerkung: string; geprueft_von: string; abgeschlossen: boolean }
export interface MietPruefungen { uebergabe?: Pruefung; rueckgabe?: Pruefung }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ISO = /^\d{4}-\d{2}-\d{2}$/
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max) : '')

/** Die Positionen, die geprüft werden (wie in der Teileliste des Lieferscheins: Menge > 0 und Bezeichnung). */
export function pruefPositionen(positionen: VermietungPosition[]): VermietungPosition[] {
  return positionen.filter((p) => p.menge > 0 && String(p.bezeichnung || '').trim())
}

/** Leere Prüfung: Soll = vermietete Menge, Ist noch offen. */
export function neuePruefung(positionen: VermietungPosition[], heute: string): Pruefung {
  return {
    datum: heute, bemerkung: '', geprueft_von: '', fotos: [], abgeschlossen: false,
    zeilen: pruefPositionen(positionen).map((p, i) => ({ pos: i + 1, bezeichnung: p.bezeichnung.trim(), einheit: p.einheit || 'Stk.', soll: p.menge, ist: null, zustand: 'ok' as Zustand, notiz: '' })),
  }
}

/** Zeilen auf die aktuellen Positionen abgleichen (Soll und Bezeichnung neu, Ist/Zustand/Notiz bleiben, soweit die Position noch existiert). */
export function gleicheMitPositionenAb(p: Pruefung | undefined, positionen: VermietungPosition[], heute: string): Pruefung {
  const leer = neuePruefung(positionen, heute)
  if (!p) return leer
  return { ...p, zeilen: leer.zeilen.map((z) => { const alt = p.zeilen.find((a) => a.pos === z.pos && a.bezeichnung === z.bezeichnung); return alt ? { ...z, ist: alt.ist, zustand: alt.zustand, notiz: alt.notiz } : z }) }
}

/** Abweichungen (Fehlmenge, Mehrmenge, Zustand nicht in Ordnung) als lesbare Zeilen. */
export function abweichungen(p: Pruefung): string[] {
  const z: string[] = []
  for (const r of p.zeilen) {
    if (r.ist === null) continue
    if (r.ist < r.soll) z.push(`Pos. ${r.pos} ${r.bezeichnung}: ${fmt(r.soll - r.ist)} ${r.einheit} weniger als vorgesehen (${fmt(r.ist)} von ${fmt(r.soll)})`)
    else if (r.ist > r.soll) z.push(`Pos. ${r.pos} ${r.bezeichnung}: ${fmt(r.ist - r.soll)} ${r.einheit} mehr als vorgesehen`)
    if (r.zustand !== 'ok') z.push(`Pos. ${r.pos} ${r.bezeichnung}: ${ZUSTAND_LABEL[r.zustand]}${r.notiz ? ` – ${r.notiz}` : ''}`)
  }
  return z
}
const fmt = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 3 })

/** Fehlt noch etwas zum Abschließen? (Ist-Menge je Position, Datum, Prüfer) */
export function abschlussFehlt(p: Pruefung): string[] {
  const f: string[] = []
  if (!ISO.test(p.datum)) f.push('Datum')
  if (!p.geprueft_von.trim()) f.push('Name des Prüfers')
  const offen = p.zeilen.filter((z) => z.ist === null).length
  if (offen > 0) f.push(offen === 1 ? 'eine Ist-Menge' : `${offen} Ist-Mengen`)
  if (p.zeilen.length === 0) f.push('Positionen')
  return f
}

/** Foto-Pfad gehört zu dieser Vermietung und hat ein sicheres Format. */
export function fotoPfadOk(pfad: unknown, rentalId: string): pfad is string {
  return typeof pfad === 'string' && UUID.test(rentalId) && new RegExp(`^vermietung/${rentalId}/[A-Za-z0-9._-]{1,100}$`, 'i').test(pfad) && !pfad.includes('..')
}

/**
 * Macht aus dem Browser-Eingabewert eine gültige Prüfung. Soll, Bezeichnung und Einheit kommen aus den Positionen, die Fotos aus dem
 * bisherigen Stand (Fotos werden nur über Upload und Löschen geändert). Gibt eine Fehlermeldung zurück, wenn etwas nicht stimmt.
 */
export function bereinigePruefung(roh: unknown, positionen: VermietungPosition[], bisher: Pruefung | undefined, heute: string): { ok: true; pruefung: Pruefung } | { ok: false; fehler: string } {
  const r = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  const basis = neuePruefung(positionen, heute)
  const eingabe = Array.isArray(r.zeilen) ? (r.zeilen as Record<string, unknown>[]) : []
  const zeilen: PruefZeile[] = []
  for (const z of basis.zeilen) {
    const e = eingabe.find((x) => Number(x?.pos) === z.pos) ?? {}
    let ist: number | null = null
    if (e.ist !== null && e.ist !== undefined && e.ist !== '') {
      ist = Number(e.ist)
      if (!Number.isFinite(ist) || ist < 0 || ist > 1_000_000) return { ok: false, fehler: `Position ${z.pos}: Die Ist-Menge ist ungültig.` }
    }
    const zustand = (ZUSTAENDE as readonly string[]).includes(String(e.zustand)) ? (e.zustand as Zustand) : 'ok'
    zeilen.push({ ...z, ist, zustand, notiz: text(e.notiz, 200) })
  }
  const datum = typeof r.datum === 'string' && ISO.test(r.datum) ? r.datum : heute
  return { ok: true, pruefung: { datum, zeilen, fotos: bisher?.fotos ?? [], bemerkung: text(r.bemerkung, 1000), geprueft_von: text(r.geprueft_von, 120), abgeschlossen: !!bisher?.abgeschlossen } }
}

/** Dateityp an den ersten Bytes erkennen (jpg, png, webp). */
export function bildArt(b: Uint8Array): 'jpg' | 'png' | 'webp' | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg'
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png'
  if (b.length > 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'webp'
  return null
}
