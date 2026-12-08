// Neue Anfrage von Hand anlegen: Baustelle (Projekt) im Stand „Anfrage“, optional zusammen mit neuem Kunden.
export interface AnfrageBaustelle { name: string; adresse: string; land: string; beschreibung: string }
export const LEERE_BAUSTELLE = (): AnfrageBaustelle => ({ name: '', adresse: '', land: 'Deutschland', beschreibung: '' })

/** Eine Anfrage-Baustelle gilt als „ausgefüllt“, sobald irgendetwas außer dem Land eingetragen ist. */
export const baustelleAusgefuellt = (b: AnfrageBaustelle): boolean => !!(b.name.trim() || b.adresse.trim() || b.beschreibung.trim())

/** Projekt-Daten wie bei übernommenen Anfragen (siehe projektAusAnfrage), damit beide Wege gleich weiterlaufen. */
export function projektAusManuellerAnfrage(b: AnfrageBaustelle, kunde: { id: string; name: string }) {
  const adresse = b.adresse.trim()
  const name = b.name.trim() || adresse || `Anfrage ${kunde.name}`.trim()
  const land = b.land.trim() || 'Deutschland'
  return {
    name, adresse: adresse || '(Adresse nachtragen)', land, customer_id: kunde.id, status: 'active',
    data: {
      step1: { name: kunde.name, adresse: adresse || '(Adresse nachtragen)', land, gewerke: ['allgemein'], dauer: '30', ...(b.beschreibung.trim() ? { bemerkung: b.beschreibung.trim().slice(0, 2000) } : {}) },
      angebotsStatus: 'erstellt',
      anfrage: { id: null, nummer: null, manuell: true },
    },
  }
}

/** Legt (optional) die Baustelle zu einem Kunden an. Gibt die Projekt-ID zurück. */
export async function legeAnfrageBaustelleAn(b: AnfrageBaustelle, kunde: { id: string; name: string }): Promise<string> {
  const r = await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(projektAusManuellerAnfrage(b, kunde)) })
  const j = await r.json().catch(() => null)
  if (!r.ok || !j?.id) throw new Error(j?.error || 'Die Anfrage (Baustelle) konnte nicht angelegt werden.')
  return String(j.id)
}
