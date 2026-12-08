// ============================================================
// SCAFFOLD OS – Unternehmensdokumente: Kategorien, Prüfung, Vollständigkeit für Ausschreibungen
// Die Fälligkeitslogik (30 Tage Vorwarnung) ist dieselbe wie bei den Mitarbeiter-Dokumenten.
// ============================================================
import { faelligkeit, type Faelligkeit } from './personal-dokumente'

export const FIRMEN_KATEGORIEN = [
  { value: 'handelsregister', label: 'Handelsregisterauszug', beispiel: 'Aktueller Auszug', ausschreibung: true },
  { value: 'gewerbeschein', label: 'Gewerbeschein', beispiel: 'Gewerbeanmeldung', ausschreibung: true },
  { value: 'handwerkskarte', label: 'Handwerkskarte', beispiel: 'Eintragung in die Handwerksrolle', ausschreibung: true },
  { value: 'freistellung', label: 'Freistellungsbescheinigung', beispiel: 'Freistellungsbescheinigung nach § 48b EStG', ausschreibung: true },
  { value: 'versicherung', label: 'Versicherungsdokumente', beispiel: 'Betriebshaftpflicht, Versicherungsnachweis', ausschreibung: true },
  { value: 'krankenkasse', label: 'Unbedenklichkeit Krankenkassen', beispiel: 'je Krankenkasse eine Bescheinigung', ausschreibung: true },
  { value: 'bg', label: 'Unbedenklichkeit Berufsgenossenschaft', beispiel: 'BG BAU', ausschreibung: true },
  { value: 'soka', label: 'SOKA-BAU', beispiel: 'Unbedenklichkeitsbescheinigung SOKA-BAU', ausschreibung: true },
  { value: 'lohnbuero', label: 'Bescheinigung Lohnbüro', beispiel: 'Anzahl der Mitarbeiter und Bestätigung Mindestlohn', ausschreibung: true },
  { value: 'erlaubnis_luxemburg', label: 'Erlaubnis Luxemburg', beispiel: 'Erlaubnis für Arbeiten in Luxemburg', ausschreibung: false },
  { value: 'sonstiges', label: 'Sonstiges', beispiel: '', ausschreibung: false },
] as const

export type FirmenKategorie = typeof FIRMEN_KATEGORIEN[number]['value']
export const kategorieLabel = (k: string) => FIRMEN_KATEGORIEN.find((x) => x.value === k)?.label || k

export type FirmenEingabe = { kategorie?: unknown; bezeichnung?: unknown; aussteller?: unknown; ausgestellt_am?: unknown; gueltig_bis?: unknown; notiz?: unknown }

const istDatum = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s

export function pruefeFirmenDokument(e: FirmenEingabe):
  | { ok: true; kategorie: FirmenKategorie; bezeichnung: string; aussteller: string | null; ausgestellt_am: string | null; gueltig_bis: string | null; notiz: string | null }
  | { ok: false; fehler: string } {
  const kat = String(e.kategorie || '')
  if (!FIRMEN_KATEGORIEN.some((k) => k.value === kat)) return { ok: false, fehler: 'Bitte eine Kategorie wählen.' }
  const bez = String(e.bezeichnung ?? '').trim()
  if (!bez) return { ok: false, fehler: 'Bitte eine Bezeichnung angeben, z. B. den Namen der Krankenkasse oder der Versicherung.' }
  const datum = (v: unknown, name: string): { wert: string | null } | { fehler: string } => {
    const s = String(v ?? '').trim()
    if (!s) return { wert: null }
    return istDatum(s) ? { wert: s } : { fehler: `${name} ist kein gültiges Datum.` }
  }
  const a = datum(e.ausgestellt_am, 'Ausgestellt am'); if ('fehler' in a) return { ok: false, fehler: a.fehler }
  const g = datum(e.gueltig_bis, 'Gültig bis'); if ('fehler' in g) return { ok: false, fehler: g.fehler }
  if (a.wert && g.wert && g.wert < a.wert) return { ok: false, fehler: '„Gültig bis“ liegt vor „Ausgestellt am“.' }
  const t = (v: unknown, max: number) => { const s = String(v ?? '').trim().slice(0, max); return s || null }
  return { ok: true, kategorie: kat as FirmenKategorie, bezeichnung: bez.slice(0, 150), aussteller: t(e.aussteller, 150), ausgestellt_am: a.wert, gueltig_bis: g.wert, notiz: t(e.notiz, 500) }
}

export interface FirmenDokZeile { id: string; kategorie: string; bezeichnung: string; gueltig_bis: string | null; file_name?: string | null }

export type VollstaendigkeitsStatus = 'fehlt' | 'abgelaufen' | 'bald' | 'gueltig'
export interface Vollstaendigkeit { kategorie: string; label: string; status: VollstaendigkeitsStatus; anzahl: number }

const RANG: Record<VollstaendigkeitsStatus, number> = { fehlt: 0, abgelaufen: 1, bald: 2, gueltig: 3 }

/**
 * Prüft für jede Ausschreibungs-Kategorie, ob mindestens ein verwendbares Dokument vorliegt.
 * Zählt nur Einträge MIT Datei. Gibt es mehrere Dokumente einer Kategorie (z. B. Krankenkassen), bestimmt das schwächste den Status.
 */
export function pruefeVollstaendigkeit(dokumente: FirmenDokZeile[], heute: string): Vollstaendigkeit[] {
  return FIRMEN_KATEGORIEN.filter((k) => k.ausschreibung).map((k) => {
    const dok = dokumente.filter((d) => d.kategorie === k.value && d.file_name)
    if (dok.length === 0) return { kategorie: k.value, label: k.label, status: 'fehlt' as const, anzahl: 0 }
    let schwach: VollstaendigkeitsStatus = 'gueltig'
    for (const d of dok) {
      const f: Faelligkeit = faelligkeit(d.gueltig_bis, heute)
      const s: VollstaendigkeitsStatus = f === 'unbefristet' ? 'gueltig' : f
      if (RANG[s] < RANG[schwach]) schwach = s
    }
    return { kategorie: k.value, label: k.label, status: schwach, anzahl: dok.length }
  })
}

/** Mitarbeiterzahl laut Lohnbüro-Bescheinigung: leer = keine Angabe; sonst ganze Zahl 0 bis 100000. */
export function pruefeMitarbeiterAnzahl(v: unknown): { ok: true; wert: number | null } | { ok: false; fehler: string } {
  const s = String(v ?? '').trim()
  if (!s) return { ok: true, wert: null }
  if (!/^\d{1,6}$/.test(s) || Number(s) > 100000) return { ok: false, fehler: 'Die Mitarbeiterzahl muss eine ganze Zahl sein (0 bis 100000).' }
  return { ok: true, wert: Number(s) }
}
