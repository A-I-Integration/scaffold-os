import type { VermittlerArt } from '@/lib/vermittler'

// Auswahl „Wer fragt an?“ (Formular) und Speichern am Projekt (Browser-Seite).
export interface VermittlerWahl {
  /** kunde = der Kunde fragt selbst an; vorhanden = gespeicherter Vermittler; neu = wird beim Speichern angelegt */
  modus: 'kunde' | 'vorhanden' | 'neu'
  id: string
  neu: { art: VermittlerArt; name: string; ansprechpartner: string; email: string; phone: string }
  ueber: boolean
}

export const LEERE_VERMITTLER_WAHL = (): VermittlerWahl => ({
  modus: 'kunde', id: '', neu: { art: 'architekt', name: '', ansprechpartner: '', email: '', phone: '' }, ueber: true,
})

/** Vorab-Prüfung der Auswahl; Text = Fehler, null = in Ordnung. */
export function pruefeVermittlerWahl(w: VermittlerWahl): string | null {
  if (w.modus === 'vorhanden' && !w.id) return 'Bitte den Architekten bzw. die Behörde auswählen (oder „Neu anlegen“ wählen).'
  if (w.modus === 'neu' && !w.neu.name.trim()) return 'Bitte den Namen des Architekten bzw. der Behörde eintragen.'
  return null
}

/**
 * Legt den Vermittler bei Bedarf an und hängt ihn an das Projekt. Wirft nicht: Die Anfrage existiert dann schon.
 * Gibt einen Hinweistext zurück, wenn etwas nicht geklappt hat, sonst null.
 */
export async function speichereVermittlerFuerProjekt(projektId: string, w: VermittlerWahl): Promise<string | null> {
  if (w.modus === 'kunde') return null
  try {
    let vid = w.id
    if (w.modus === 'neu') {
      const r = await fetch('/api/vermittler', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(w.neu) })
      const j = await r.json().catch(() => null)
      if (!r.ok || !j?.success) throw new Error(j?.error || 'Der Architekt konnte nicht angelegt werden.')
      vid = j.vermittler.id
    }
    const r2 = await fetch('/api/projekt-vermittler', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project_id: projektId, vermittler_id: vid, kommunikation_ueber: w.ueber }) })
    const j2 = await r2.json().catch(() => null)
    if (!r2.ok || !j2?.success) throw new Error(j2?.error || 'Speichern fehlgeschlagen.')
    return null
  } catch (e) {
    return `Der Architekt bzw. die Behörde wurde nicht gespeichert (${e instanceof Error ? e.message : 'Fehler'}). Bitte in der Anfrage nachtragen.`
  }
}
