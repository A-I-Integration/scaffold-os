import { pruefePersonalEingabe } from './personalstamm'
import { FELD_NACH_KEY, wertText, type FragebogenDaten } from './personalfragebogen'

// ============================================================
// SCAFFOLD OS – Personalfragebogen → Personalstamm übernehmen
// Verglichen wird Feld für Feld; nur abweichende, nicht leere Angaben werden angeboten. Das Büro wählt aus, was übernommen wird.
// Format und Plausibilität prüft dieselbe Regel wie der Personalstamm.
// ============================================================

type Ziel = { tabelle: 'employee_personal' | 'employees'; spalte: string; quelle: 'ma' | 'buero' }
export const UEBERNAHME: Record<string, Ziel> = {
  vorname: { tabelle: 'employees', spalte: 'first_name', quelle: 'ma' },
  familienname: { tabelle: 'employees', spalte: 'last_name', quelle: 'ma' },
  personalnummer: { tabelle: 'employees', spalte: 'personalnummer', quelle: 'buero' },
  geburtsname: { tabelle: 'employee_personal', spalte: 'geburtsname', quelle: 'ma' },
  geburtsdatum: { tabelle: 'employee_personal', spalte: 'geburtsdatum', quelle: 'ma' },
  staatsangehoerigkeit: { tabelle: 'employee_personal', spalte: 'staatsangehoerigkeit', quelle: 'ma' },
  strasse: { tabelle: 'employee_personal', spalte: 'strasse', quelle: 'ma' },
  plz: { tabelle: 'employee_personal', spalte: 'plz', quelle: 'ma' },
  ort: { tabelle: 'employee_personal', spalte: 'ort', quelle: 'ma' },
  sv_nummer: { tabelle: 'employee_personal', spalte: 'sv_nummer', quelle: 'ma' },
  steuer_id: { tabelle: 'employee_personal', spalte: 'steuer_id', quelle: 'ma' },
  steuerklasse: { tabelle: 'employee_personal', spalte: 'steuerklasse', quelle: 'ma' },
  kinderfreibetraege: { tabelle: 'employee_personal', spalte: 'kinderfreibetraege', quelle: 'ma' },
  konfession: { tabelle: 'employee_personal', spalte: 'konfession', quelle: 'ma' },
  krankenkasse: { tabelle: 'employee_personal', spalte: 'krankenkasse', quelle: 'ma' },
  iban: { tabelle: 'employee_personal', spalte: 'iban', quelle: 'ma' },
  bic: { tabelle: 'employee_personal', spalte: 'bic', quelle: 'ma' },
  eintrittsdatum: { tabelle: 'employee_personal', spalte: 'eintrittsdatum', quelle: 'buero' },
  taetigkeit: { tabelle: 'employee_personal', spalte: 'taetigkeit', quelle: 'buero' },
}

export type Stamm = { employees: Record<string, unknown> | null; personal: Record<string, unknown> | null }
export interface Aenderung { key: string; label: string; tabelle: Ziel['tabelle']; spalte: string; alt: string; neu: string; wert: string | number | null; fehler?: string }

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim())

/** Abweichende, nicht leere Angaben des Fragebogens gegenüber dem Personalstamm. */
export function aenderungen(ma: FragebogenDaten, buero: FragebogenDaten, stamm: Stamm): Aenderung[] {
  const aus: Aenderung[] = []
  for (const [key, z] of Object.entries(UEBERNAHME)) {
    const roh = (z.quelle === 'ma' ? ma : buero)[key]
    if (typeof roh !== 'string' || !roh.trim()) continue
    const feld = FELD_NACH_KEY[key]
    const alt = text((z.tabelle === 'employees' ? stamm.employees : stamm.personal)?.[z.spalte])
    let wert: string | number | null = roh.trim(), fehler: string | undefined
    if (z.tabelle === 'employee_personal') {
      const p = pruefePersonalEingabe({ [z.spalte]: roh })
      if (p.ok) wert = (p.daten as unknown as Record<string, string | number | null>)[z.spalte]
      else fehler = p.fehler
    }
    if (!fehler && text(wert) === alt) continue
    aus.push({ key, label: feld.label, tabelle: z.tabelle, spalte: z.spalte, alt: feld.typ === 'wahl' || feld.typ === 'datum' ? wertText(feld, alt) : alt, neu: wertText(feld, roh.trim()), wert, ...(fehler ? { fehler } : {}) })
  }
  return aus
}
