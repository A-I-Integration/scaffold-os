import { createHash } from 'crypto'

// ============================================================
// SCAFFOLD OS – Anmeldeschutz (Phase 223)
//
// Sperre nach mehreren Fehlversuchen. Reine Regeln, ohne Datenbank,
// damit sie testbar sind. Die Route /api/auth/anmelden liest die
// Fehlversuche aus public.anmeldeprotokoll und fragt diese Regeln.
// ============================================================

/** Fehlversuche je E-Mail-Adresse, bevor gesperrt wird. */
export const MAX_FEHLVERSUCHE_EMAIL = 5
/** Fehlversuche je Anschluss (IP), bevor gesperrt wird. Höher, weil sich mehrere Mitarbeiter eine Adresse teilen können. */
export const MAX_FEHLVERSUCHE_IP = 20
/** Zeitfenster und Sperrdauer in Minuten. */
export const FENSTER_MINUTEN = 15

export function emailHash(email: string): string {
  return createHash('sha256').update(email.trim().toLowerCase()).digest('hex')
}

export interface SperrEntscheidung {
  gesperrt: boolean
  /** Minuten bis zur nächsten Möglichkeit, es zu versuchen (nur wenn gesperrt) */
  wartenMinuten: number
}

/**
 * zeitenEmail / zeitenIp: Zeitpunkte (ms) der Fehlversuche, jüngste zuerst oder beliebig.
 * Gesperrt ist, wer im Fenster die Grenze erreicht hat. Die Sperre endet, wenn der
 * älteste noch zählende Fehlversuch aus dem Fenster fällt.
 */
export function pruefeSperre(zeitenEmail: number[], zeitenIp: number[], jetzt: number = Date.now()): SperrEntscheidung {
  const fensterMs = FENSTER_MINUTEN * 60_000
  const imFenster = (zeiten: number[]) => zeiten.filter(z => jetzt - z < fensterMs).sort((a, b) => a - b)
  const e = imFenster(zeitenEmail)
  const i = imFenster(zeitenIp)

  const freiNach = (zeiten: number[], max: number): number => {
    if (zeiten.length < max) return 0
    // Sperre endet, sobald so viele Versuche aus dem Fenster fallen, dass wieder unter der Grenze
    const entscheidend = zeiten[zeiten.length - max]
    return Math.max(0, entscheidend + fensterMs - jetzt)
  }

  const warten = Math.max(freiNach(e, MAX_FEHLVERSUCHE_EMAIL), freiNach(i, MAX_FEHLVERSUCHE_IP))
  return warten > 0
    ? { gesperrt: true, wartenMinuten: Math.max(1, Math.ceil(warten / 60_000)) }
    : { gesperrt: false, wartenMinuten: 0 }
}
