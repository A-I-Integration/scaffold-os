// ============================================================
// SCAFFOLD OS – Telefon: Anruf prüfen und zuordnen (reine Logik, ohne Datenbank)
// ============================================================
import { gleicheNummer, telefonSchluessel } from '@/lib/telefon-vergleich'

export const ANLIEGEN = ['anfrage', 'rueckruf', 'baustelle', 'lieferant', 'mitarbeiter', 'sonstiges'] as const
export type Anliegen = (typeof ANLIEGEN)[number]
export const ANLIEGEN_LABEL: Record<Anliegen, string> = {
  anfrage: 'Neue Anfrage', rueckruf: 'Rückrufwunsch', baustelle: 'Baustelle', lieferant: 'Lieferant', mitarbeiter: 'Mitarbeiter', sonstiges: 'Sonstiges',
}
export const DRINGLICHKEIT = ['normal', 'dringend', 'notfall'] as const
export type Dringlichkeit = (typeof DRINGLICHKEIT)[number]

export interface Anruf {
  extern_id: string
  begonnen_am: string
  dauer_sek: number | null
  nummer: string | null
  anrufer_name: string | null
  firma: string | null
  anliegen: Anliegen
  dringlichkeit: Dringlichkeit
  zusammenfassung: string | null
  baustelle_adresse: string | null
  wunschtermin: string | null
}

const text = (v: unknown, max: number): string | null => {
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B-\u001F]/g, ' ').trim().slice(0, max) : ''
  return s || null
}

export function pruefeAnruf(b: unknown, jetzt: string): { fehler: string } | { wert: Anruf } {
  if (!b || typeof b !== 'object') return { fehler: 'Ungültige Daten.' }
  const o = b as Record<string, unknown>
  const extern = text(o.extern_id, 120)
  if (!extern) return { fehler: 'Die Anruf-Kennung (extern_id) fehlt.' }
  const anliegen = (ANLIEGEN as readonly string[]).includes(String(o.anliegen)) ? (o.anliegen as Anliegen) : 'sonstiges'
  const dringlichkeit = (DRINGLICHKEIT as readonly string[]).includes(String(o.dringlichkeit)) ? (o.dringlichkeit as Dringlichkeit) : 'normal'
  const zeit = typeof o.begonnen_am === 'string' && !Number.isNaN(Date.parse(o.begonnen_am)) ? new Date(o.begonnen_am).toISOString() : jetzt
  const dauer = Number(o.dauer_sek)
  return {
    wert: {
      extern_id: extern,
      begonnen_am: zeit,
      dauer_sek: Number.isInteger(dauer) && dauer >= 0 && dauer < 86400 ? dauer : null,
      nummer: text(o.nummer, 40),
      anrufer_name: text(o.name, 120),
      firma: text(o.firma, 150),
      anliegen,
      dringlichkeit,
      // Bei Mitarbeiter-Anrufen wird kein Inhalt gespeichert (es kann um Krankheit gehen), nur der Rückrufwunsch.
      zusammenfassung: anliegen === 'mitarbeiter' ? 'Rückruf erbeten.' : text(o.zusammenfassung, 4000),
      baustelle_adresse: anliegen === 'mitarbeiter' ? null : text(o.adresse, 300),
      wunschtermin: anliegen === 'mitarbeiter' ? null : text(o.wunschtermin, 120),
    },
  }
}

export interface Nummernzeile { id?: string; customer_id?: string; phone?: string | null; mobil?: string | null }
export type Treffer =
  | { art: 'kunde'; customer_id: string; kontakt_id: string | null }
  | { art: 'mehrere' | 'unbekannt' | 'ohne_nummer' }

/** Genau EIN Kunde zur Nummer → Zuordnung. Mehrere Kunden → ein Mensch entscheidet. */
export function ordneNummerZu(nummer: string | null, kunden: Nummernzeile[], kontakte: Nummernzeile[]): Treffer {
  if (!telefonSchluessel(nummer)) return { art: 'ohne_nummer' }
  const passt = (z: Nummernzeile) => gleicheNummer(z.phone, nummer) || gleicheNummer(z.mobil, nummer)
  const ids = new Set<string>()
  for (const k of kunden) if (passt(k)) ids.add(String(k.id))
  const ap = kontakte.filter(passt)
  for (const c of ap) ids.add(String(c.customer_id))
  if (ids.size === 0) return { art: 'unbekannt' }
  if (ids.size > 1) return { art: 'mehrere' }
  const customer_id = [...ids][0]
  return { art: 'kunde', customer_id, kontakt_id: ap.length === 1 && ap[0].id ? String(ap[0].id) : null }
}

const strasse = (s: string) => s.toLowerCase().replace(/ß/g, 'ss').replace(/strasse|str\./g, 'str').replace(/[^a-z0-9äöü]/g, '')

/** Baustelle des Kunden zur genannten Adresse; nur bei genau einem Treffer mit Hausnummer. */
export function findeBaustelle(adresse: string | null, projekte: { id: string; adresse: string | null }[]): string | null {
  const gesucht = strasse(String(adresse ?? '').split(',')[0])
  if (gesucht.length < 5 || !/\d/.test(gesucht)) return null
  // Nach der Hausnummer darf keine weitere Ziffer folgen (Hausnummer 1 ist nicht 12).
  const muster = new RegExp(`${gesucht}(?!\\d)`)
  const t = projekte.filter((p) => muster.test(strasse(String(p.adresse ?? '').split(',')[0])))
  return t.length === 1 ? t[0].id : null
}
