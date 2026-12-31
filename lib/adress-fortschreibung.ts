import { kundenAnschrift } from '@/lib/land'

// ============================================================
// SCAFFOLD OS – Kundenadresse fortschreiben
//
// Ändert sich die Anschrift eines Kunden, übernehmen offene Angebote sie automatisch
// (Entscheidung Michelle 31.12.). Projekte, Auftragsbestätigungen und freie Angebote lesen die
// Anschrift ohnehin live vom Kunden. Gespeichert wird sie nur in den Material-Angeboten:
//   - Materialverkauf (material_sales): Status „entwurf" (noch nicht abgerechnet)
//   - Materialvermietung (material_rentals): Status „entwurf" und „angeboten"
// Rechnungen (auch Entwürfe), Lieferscheine und laufende Mieten behalten den Stand bei Erstellung.
// ============================================================

/** Felder des Kunden, die in die Anschrift einfließen. */
export const ADRESS_FELDER = ['street', 'zip', 'city', 'land', 'hausnummer', 'adresszusatz'] as const

export function adresseWurdeGeaendert(updates: Record<string, unknown> | null | undefined): boolean {
  return !!updates && ADRESS_FELDER.some((f) => updates[f] !== undefined)
}

export const FORTSCHREIBUNG_ZIELE: readonly { tabelle: string; statusListe: readonly string[]; label: string }[] = [
  { tabelle: 'material_sales', statusListe: ['entwurf'], label: 'Material-Verkaufsangebote' },
  { tabelle: 'material_rentals', statusListe: ['entwurf', 'angeboten'], label: 'Material-Mietangebote' },
]

/** Neue Anschrift in einer Zeile, wie sie auch beim Anlegen eines Angebots aus dem Kunden entsteht. */
export function neueAnschrift(kunde: { street?: string | null; zip?: string | null; city?: string | null; land?: string | null }): string {
  return kundenAnschrift(kunde).slice(0, 400)
}

type Anschrift = { street?: string | null; zip?: string | null; city?: string | null; land?: string | null }

/** Schreibweisen, in denen die alte Anschrift in einem Angebot stehen kann (mit und ohne Land, wie die Angebots-Masken sie erzeugen). */
export function alteSchreibweisen(alt: Anschrift): string[] {
  const ort = [alt.zip, alt.city].filter(Boolean).join(' ')
  return Array.from(new Set([neueAnschrift(alt), [alt.street, ort].filter((t) => t && String(t).trim()).join(', ')].filter(Boolean)))
}

/**
 * Von den geladenen Zeilen nur die, die noch die ALTE Anschrift des Kunden tragen (oder gar keine) und nicht schon die neue.
 * Hat jemand die Anschrift im Angebot von Hand geändert, bleibt sie unangetastet.
 */
export function abweichendeIds(zeilen: { id?: unknown; customer_address?: unknown }[], neu: string, alt: string[]): string[] {
  return zeilen
    .filter((z) => {
      if (!/^[0-9a-f-]{36}$/i.test(String(z.id ?? ''))) return false
      const jetzt = String(z.customer_address ?? '').trim()
      return jetzt !== neu && (jetzt === '' || alt.includes(jetzt))
    })
    .map((z) => String(z.id))
}

/** Hat sich die Anschrift wirklich geändert? (Das Formular schickt bei jedem Speichern alle Felder mit.) */
export function anschriftGeaendert(alt: Anschrift | null | undefined, neu: Anschrift): boolean {
  return !!alt && neueAnschrift(alt) !== neueAnschrift(neu)
}

export interface FortschreibungErgebnis { angebote: number; fehler: string[] }

/** Schreibt die neue Anschrift in die offenen Angebote des Kunden. Fehler (z. B. Tabelle fehlt in dieser Instanz) brechen nichts ab. */
export async function schreibeAdresseFort(
  basis: { url: string; headers: Record<string, string> },
  kunde: { id: string } & Anschrift,
  alt: Anschrift,
): Promise<FortschreibungErgebnis> {
  const erg: FortschreibungErgebnis = { angebote: 0, fehler: [] }
  const neu = neueAnschrift(kunde)
  if (!neu || !/^[0-9a-f-]{36}$/i.test(String(kunde.id))) return erg // leere Anschrift überschreibt nie eine vorhandene
  const altSchreibweisen = alteSchreibweisen(alt)
  for (const z of FORTSCHREIBUNG_ZIELE) {
    try {
      const r = await fetch(`${basis.url}/rest/v1/${z.tabelle}?customer_id=eq.${kunde.id}&status=in.(${z.statusListe.join(',')})&select=id,customer_address&limit=500`, { headers: basis.headers, cache: 'no-store' })
      if (!r.ok) { erg.fehler.push(z.label); continue }
      const ids = abweichendeIds((await r.json()) as { id?: unknown; customer_address?: unknown }[], neu, altSchreibweisen)
      if (ids.length === 0) continue
      const p = await fetch(`${basis.url}/rest/v1/${z.tabelle}?id=in.(${ids.join(',')})&status=in.(${z.statusListe.join(',')})`, {
        method: 'PATCH', headers: { ...basis.headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ customer_address: neu, updated_at: new Date().toISOString() }),
      })
      if (!p.ok) { erg.fehler.push(z.label); continue }
      erg.angebote += ids.length
    } catch { erg.fehler.push(z.label) }
  }
  return erg
}
