import { zahlAusEingabeStreng } from '@/lib/zahl-eingabe'

// ============================================================
// SCAFFOLD OS – Resturlaub (Übertrag) prüfen (reine Logik)
// Der Übertrag ist der Resturlaub aus dem Vorjahr; er steht ab 1. Januar des Jahres zusätzlich zum anteilig erworbenen Anspruch zur Verfügung.
// ============================================================

export const URLAUB_RUNDUNG_SCHLUESSEL = 'urlaub_rundung_ganz'

export type UebertragErgebnis = { ok: true; jahr: number; tage: number; notiz: string | null } | { ok: false; fehler: string }

export function pruefeUebertrag(e: { jahr?: unknown; tage?: unknown; notiz?: unknown }): UebertragErgebnis {
  const jahr = Number(e.jahr)
  if (!Number.isInteger(jahr) || jahr < 2000 || jahr > 2100) return { ok: false, fehler: 'Bitte das Jahr angeben, in dem der Resturlaub gilt (z. B. 2027).' }
  const n = zahlAusEingabeStreng(e.tage)
  if (!Number.isFinite(n) || n < 0 || n > 90 || Math.round(n * 2) !== n * 2) return { ok: false, fehler: 'Resttage: Zahl in halben Tagen zwischen 0 und 90 (z. B. 7,5).' }
  const notiz = typeof e.notiz === 'string' && e.notiz.trim() ? e.notiz.trim().slice(0, 300) : null
  return { ok: true, jahr, tage: n, notiz }
}
