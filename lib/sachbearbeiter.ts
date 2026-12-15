// ============================================================
// SCAFFOLD OS – Sachbearbeiter-Zeilen im Angebot (reine Logik)
//
// Das Feld „Sachbearbeiter“ ist ein Text mit einer Zeile je Eintrag (er steht im PDF bei den Angebotsdaten).
// Die Auswahlfelder „Kaufmännischer Sachbearbeiter“ und „Projektleiter“ schreiben je eine eigene Zeile mit festem Anfang
// und ersetzen sie beim erneuten Wählen. Alle anderen Zeilen bleiben unverändert stehen.
// ============================================================

export const ZEILE_KFM = 'Kfm. Sachbearbeiter: '
export const ZEILE_PL = 'Projektleiter: '

export interface Buerokraft { id: string; name: string }

const zeilen = (text: string) => String(text ?? '').split('\n')

/** Name aus der Zeile mit diesem Anfang, sonst leer. */
export function leseZeile(text: string, anfang: string): string {
  const z = zeilen(text).find((l) => l.startsWith(anfang))
  return z ? z.slice(anfang.length).trim() : ''
}

/** Setzt (ersetzt oder ergänzt) die Zeile mit diesem Anfang; leerer Name entfernt sie. Reihenfolge: kfm. Sachbearbeiter vor Projektleiter. */
export function setzeZeile(text: string, anfang: string, name: string): string {
  const rest = zeilen(text).filter((l) => !l.startsWith(anfang))
  const n = name.trim()
  if (!n) return rest.join('\n').replace(/^\n+|\n+$/g, '')
  const neu = `${anfang}${n}`
  const kfmIndex = rest.findIndex((l) => l.startsWith(ZEILE_KFM))
  const plIndex = rest.findIndex((l) => l.startsWith(ZEILE_PL))
  if (anfang === ZEILE_KFM) {
    // kfm. Sachbearbeiter vor den Projektleiter, sonst nach vorn
    rest.splice(plIndex >= 0 ? plIndex : 0, 0, neu)
  } else if (anfang === ZEILE_PL) {
    rest.splice(kfmIndex >= 0 ? kfmIndex + 1 : rest.length, 0, neu)
  } else {
    rest.push(neu)
  }
  return rest.join('\n').replace(/^\n+|\n+$/g, '')
}

/** Anzeigename: Vor- und Nachname, sonst Profilname, sonst E-Mail-Anfang. */
export function anzeigeName(p: { full_name?: string | null; first_name?: string | null; last_name?: string | null; email?: string | null }): string {
  const emp = [p.first_name, p.last_name].map((x) => String(x ?? '').trim()).filter(Boolean).join(' ')
  return emp || String(p.full_name ?? '').trim() || String(p.email ?? '').split('@')[0] || ''
}
