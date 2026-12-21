import { istObjektart } from '@/lib/objektart'
// Neue Anfrage von Hand anlegen: Baustelle (Projekt) im Stand „Anfrage“, optional zusammen mit neuem Kunden.
export interface AnfrageBaustelle { name: string; adresse: string; land: string; beschreibung: string; objektart?: string }
export const LEERE_BAUSTELLE = (): AnfrageBaustelle => ({ name: '', adresse: '', land: 'Deutschland', beschreibung: '', objektart: '' })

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
      ...(istObjektart(b.objektart) ? { objektart: b.objektart } : {}),
      anfrage: { id: null, nummer: null, manuell: true },
    },
  }
}

/** Erlaubte Unterlagen zur Anfrage: PDF, Word, Bilder (wie im Reiter „Dokumente“ der Baustelle). */
export const ANFRAGE_DATEI_ENDUNGEN = 'application/pdf,.pdf,.doc,.docx,image/*'

/**
 * Hängt Unterlagen an die neu angelegte Anfrage (Baustelle). Sie landen wie bei „+ PDF/Dokument hochladen“ im Reiter „Dokumente“ der Baustelle.
 * Wirft nicht: Die Anfrage existiert dann schon. Gemeldet wird, welche Dateien nicht hochgeladen werden konnten.
 */
export async function haengeAnfrageDateienAn(projektId: string, dateien: File[]): Promise<{ ok: number; fehlgeschlagen: { name: string; grund: string }[] }> {
  const { uploadVertragsdokument } = await import('@/lib/vertrag-upload-client')
  let ok = 0
  const fehlgeschlagen: { name: string; grund: string }[] = []
  for (const datei of dateien) {
    try {
      const up = await uploadVertragsdokument(datei, projektId, 'dokumente')
      const r = await fetch('/api/project-media', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project_id: projektId, storage_path: up.storage_path, file_name: up.file_name, file_type: up.file_type, metadata: { kind: 'dokument' } }),
      })
      const j = await r.json().catch(() => null)
      if (!r.ok || !j?.success) throw new Error(j?.error || 'Eintragen fehlgeschlagen.')
      ok++
    } catch (e) { fehlgeschlagen.push({ name: datei.name, grund: e instanceof Error ? e.message : 'Fehler' }) }
  }
  return { ok, fehlgeschlagen }
}

/** Legt (optional) die Baustelle zu einem Kunden an. Gibt die Projekt-ID zurück. */
export async function legeAnfrageBaustelleAn(b: AnfrageBaustelle, kunde: { id: string; name: string }): Promise<string> {
  const r = await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(projektAusManuellerAnfrage(b, kunde)) })
  const j = await r.json().catch(() => null)
  if (!r.ok || !j?.id) throw new Error(j?.error || 'Die Anfrage (Baustelle) konnte nicht angelegt werden.')
  return String(j.id)
}
