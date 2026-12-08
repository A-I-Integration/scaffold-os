import { FIRMEN_KATEGORIEN, type FirmenDokZeile } from '@/lib/firmen-dokumente'

// ============================================================
// SCAFFOLD OS – Nachweise für eine Ausschreibung zusammenstellen (reine Logik)
// Ein Nachweis ist für die Abgabe brauchbar, wenn er eine Datei hat und bis zum Abgabetermin (sonst: heute) gültig ist.
// ============================================================

/** Summe aller Anhänge je Mail (Postfächer lehnen deutlich größere Mails oft ab). */
export const MAX_MAPPE_BYTES = 20 * 1024 * 1024

export type NachweisStatus = 'ok' | 'ohne_datei' | 'abgelaufen' | 'laeuft_vor_abgabe_ab'

/** `bezug` = Abgabedatum der Anfrage (YYYY-MM-DD) oder leer; `heute` = YYYY-MM-DD. */
export function nachweisStatus(d: FirmenDokZeile, heute: string, bezug?: string | null): NachweisStatus {
  if (!d.file_name) return 'ohne_datei'
  if (d.gueltig_bis && d.gueltig_bis < heute) return 'abgelaufen'
  if (d.gueltig_bis && bezug && d.gueltig_bis < bezug) return 'laeuft_vor_abgabe_ab'
  return 'ok'
}

export const NACHWEIS_TEXT: Record<NachweisStatus, string> = {
  ok: '', ohne_datei: 'keine Datei hochgeladen', abgelaufen: 'abgelaufen', laeuft_vor_abgabe_ab: 'läuft vor dem Abgabetermin ab',
}

/** Ob ein Nachweis angehakt werden darf: Abgelaufenes und Dateiloses nie; „läuft vor Abgabe ab“ nur bewusst. */
export const versendbar = (s: NachweisStatus) => s === 'ok' || s === 'laeuft_vor_abgabe_ab'

/** Vorauswahl: je Ausschreibungs-Kategorie der passende Nachweis (ok vor „läuft vor Abgabe ab“; unbefristet vor spätem Ablauf; sonst der mit dem spätesten Ablauf). */
export function vorauswahl(dokumente: FirmenDokZeile[], heute: string, bezug?: string | null): string[] {
  const ids: string[] = []
  for (const k of FIRMEN_KATEGORIEN.filter((x) => x.ausschreibung)) {
    const kandidaten = dokumente.filter((d) => d.kategorie === k.value && nachweisStatus(d, heute, bezug) === 'ok')
    if (kandidaten.length === 0) continue
    // Krankenkassen u. Ä.: mehrere Einträge einer Kategorie sind verschiedene Kassen → alle gültigen mitnehmen
    if (k.value === 'krankenkasse') { ids.push(...kandidaten.map((d) => d.id)); continue }
    const best = [...kandidaten].sort((a, b) => (b.gueltig_bis || '9999-12-31').localeCompare(a.gueltig_bis || '9999-12-31'))[0]
    ids.push(best.id)
  }
  return ids
}

/** true, wenn die Anhänge zusammen zu groß für eine Mail sind. */
export const mappeZuGross = (groessen: number[]) => groessen.reduce((a, b) => a + b, 0) > MAX_MAPPE_BYTES
