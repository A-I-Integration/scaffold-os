// ============================================================
// SCAFFOLD OS – Was nach Ablauf der Angebotsfrist passiert (reine Logik, ohne Datenbank)
//
// Läuft die Haltefrist ab oder ist sie abgelaufen, wählt das Büro selbst, wie es weitergeht:
//   nachfassen · verlängern · neu kalkulieren · als abgelaufen kennzeichnen · abschließen (nicht beauftragt).
// Nichts davon läuft automatisch: der Angebotsstatus ändert sich erst durch eine dieser Auswahlen.
// ============================================================
import { HALTEFRIST_MAX, HALTEFRIST_MIN, datumDe, plusTage } from '@/lib/angebot-haltefrist'

export const FRIST_AKTIONEN = ['nachfassen', 'verlaengern', 'neu_kalkulieren', 'abgelaufen', 'abschliessen'] as const
export type FristAktion = (typeof FRIST_AKTIONEN)[number]

export const FRIST_AKTION_TEXT: Record<FristAktion, { titel: string; text: string }> = {
  nachfassen: { titel: 'Nachfassen', text: 'Aufgabe „Angebot nachfassen“ für heute anlegen.' },
  verlaengern: { titel: 'Verlängern', text: 'Neues „Gültig bis“ setzen; die Erinnerung wird angepasst.' },
  neu_kalkulieren: { titel: 'Neu kalkulieren', text: 'Angebot neu erstellen (Wege zur Auswahl).' },
  abgelaufen: { titel: 'Als abgelaufen kennzeichnen', text: 'Das Angebot bleibt erhalten und gilt als abgelaufen; die Liste zeigt es dauerhaft so.' },
  abschliessen: { titel: 'Abschließen', text: 'Als nicht beauftragt ablegen (Grund wählen) und archivieren.' },
}

/** Neues „Gültig bis“: ab dem späteren von heute und bisherigem Ende, plus die gewählten Tage. */
export function verlaengertBis(heuteIso: string, altesBisIso: string, tage: number): string {
  const basis = altesBisIso && altesBisIso > heuteIso ? altesBisIso : heuteIso
  return plusTage(basis, tage)
}

export function pruefeVerlaengerung(v: unknown): { ok: true; tage: number } | { ok: false; fehler: string } {
  const n = Number(String(v ?? '').trim())
  if (!Number.isInteger(n) || n < HALTEFRIST_MIN || n > HALTEFRIST_MAX) return { ok: false, fehler: `Bitte eine ganze Zahl zwischen ${HALTEFRIST_MIN} und ${HALTEFRIST_MAX} Tagen eintragen.` }
  return { ok: true, tage: n }
}

/** Aufgabe „Angebot nachfassen“ nach Fristablauf: fällig heute */
export function nachfassAufgabe(projektName: string, gueltigBisIso: string, heuteIso: string): { titel: string; faellig: string; beschreibung: string } {
  return {
    titel: `Angebot nachfassen: ${projektName}`.slice(0, 200),
    faellig: heuteIso,
    beschreibung: `Die Angebotsfrist${gueltigBisIso ? ` (gültig bis ${datumDe(gueltigBisIso)})` : ''} ist abgelaufen oder läuft ab. Beim Kunden nachfragen, verlängern, neu kalkulieren oder als nicht beauftragt ablegen.`,
  }
}
