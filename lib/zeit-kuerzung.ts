// ============================================================
// SCAFFOLD OS – Stundenkürzung am Tag mit internem Grund (reine Logik)
//
// Das Büro kann einer Stempelzeit Stunden abziehen (z. B. wegen schlechter Leistung) und den Grund dazu notieren.
//   • time_entries.hours            = gebuchte Stunden NACH der Kürzung → Lohn, Soll-Vergleich und Steuerberater-Paket
//                                     rechnen damit, ohne etwas vom Grund zu wissen.
//   • time_entries.kuerzung_stunden = abgezogene Stunden (0 = keine Kürzung); Original = hours + kuerzung_stunden.
//   • time_entries.kuerzung_grund   = nur für Admin/Disposition sichtbar; nie im Steuerberater-Paket, nie im Stundenzettel
//                                     des Mitarbeiters, nie in der Notiz.
// Eine Kürzung ist jederzeit rückgängig zu machen (Kürzung 0), die Originalzeit bleibt erhalten.
// ============================================================
import { zahlAusEingabeStreng } from './zahl-eingabe'

export const KUERZUNG_MAX = 24
export const KUERZUNG_GRUND_MAX = 300

export interface KuerzungEingabe {
  /** Stunden vor der Kürzung (bestehende hours + bestehende kuerzung_stunden, oder neu eingegebene Stunden) */
  basisStunden: number
  kuerzung: unknown
  grund: unknown
}
export type KuerzungErgebnis = { ok: true; hours: number; kuerzung_stunden: number; kuerzung_grund: string | null } | { ok: false; fehler: string }

export function wendeKuerzungAn(e: KuerzungEingabe): KuerzungErgebnis {
  const k = e.kuerzung === undefined || e.kuerzung === null || e.kuerzung === '' ? 0 : zahlAusEingabeStreng(e.kuerzung)
  if (!Number.isFinite(k) || k < 0 || k > KUERZUNG_MAX) return { ok: false, fehler: `Kürzung: muss zwischen 0 und ${KUERZUNG_MAX} Stunden liegen.` }
  const kuerzung = Math.round(k * 100) / 100
  const grund = typeof e.grund === 'string' ? e.grund.trim().slice(0, KUERZUNG_GRUND_MAX) : ''
  if (kuerzung > 0 && !grund) return { ok: false, fehler: 'Bitte einen Grund für die Kürzung angeben (nur im Büro sichtbar).' }
  if (!Number.isFinite(e.basisStunden) || e.basisStunden < 0) return { ok: false, fehler: 'Die Stunden des Eintrags sind nicht bekannt.' }
  if (kuerzung > e.basisStunden + 1e-9) return { ok: false, fehler: `Die Kürzung (${kuerzung.toLocaleString('de-DE')} h) ist größer als die gebuchten Stunden (${e.basisStunden.toLocaleString('de-DE')} h).` }
  return { ok: true, hours: Math.round((e.basisStunden - kuerzung) * 100) / 100, kuerzung_stunden: kuerzung, kuerzung_grund: kuerzung > 0 ? grund : null }
}

/** Kurztext für die Monatsansicht (nur Büro). */
export function kuerzungText(e: { kuerzung_stunden?: number | null; kuerzung_grund?: string | null }): string | null {
  const k = Number(e.kuerzung_stunden ?? 0)
  if (!(k > 0)) return null
  return `gekürzt um ${k.toLocaleString('de-DE', { minimumFractionDigits: 2 })} h${e.kuerzung_grund ? `: ${e.kuerzung_grund}` : ''}`
}
