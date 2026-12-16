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
/** Gleicher Zeilenanfang, egal ob „Kfm.“ oder „kfm.“, mit oder ohne Leerzeichen nach dem Doppelpunkt (Belegvorlagen tragen die Zeile oft klein und leer). */
const passt = (zeile: string, anfang: string) => zeile.trim().toLowerCase().replace(/\s+/g, ' ').startsWith(anfang.trim().toLowerCase())
/** Leere Beschriftungszeilen („kfm. Sachbearbeiter:“ ohne Namen) fallen weg, damit sie im Dokument nicht als Doppelzeile stehen. */
const leereBeschriftung = (zeile: string) => [ZEILE_KFM, ZEILE_PL].some((a) => passt(zeile, a) && zeile.trim().length <= a.trim().length)

/** Name aus der Zeile mit diesem Anfang, sonst leer. */
export function leseZeile(text: string, anfang: string): string {
  const z = zeilen(text).find((l) => passt(l, anfang))
  return z ? z.trim().slice(anfang.trim().length).trim() : ''
}

/** Setzt (ersetzt oder ergänzt) die Zeile mit diesem Anfang; leerer Name entfernt sie. Reihenfolge: kfm. Sachbearbeiter vor Projektleiter. */
export function setzeZeile(text: string, anfang: string, name: string): string {
  const rest = zeilen(text).filter((l) => !passt(l, anfang) && !leereBeschriftung(l))
  const n = name.trim()
  if (!n) return rest.join('\n').replace(/^\n+|\n+$/g, '')
  const neu = `${anfang}${n}`
  const kfmIndex = rest.findIndex((l) => passt(l, ZEILE_KFM))
  const plIndex = rest.findIndex((l) => passt(l, ZEILE_PL))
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

/**
 * Einzelne Namen aus einer Zeile, in der die Belegvorlage mehrere nennt („Jeanette Spanier-Stark & Sebastian Bichler“).
 * Damit lässt sich daraus genau eine Person wählen, auch wenn sie keinen Büro-Login hat. Nur bei mehreren Namen, sonst leer.
 */
export function einzelNamen(zeile: string): string[] {
  const teile = String(zeile ?? '').split(/\s*(?:&|;|\/|,|\bund\b)\s*/i).map((t) => t.trim()).filter(Boolean)
  return teile.length > 1 ? Array.from(new Set(teile)) : []
}

/**
 * Ersetzt Einträge, deren Name mehrere Personen nennt, durch je einen Eintrag je Person (gleiche Person nur einmal).
 * Ein Eintrag mit nur einem Namen bleibt mit seiner id unverändert; die Teile bekommen die id „<id>~<Nr>“.
 */
export function teileMehrfachNamen(liste: Buerokraft[]): Buerokraft[] {
  const aus: Buerokraft[] = []
  const gesehen = new Set<string>()
  const nimm = (e: Buerokraft) => { const k = e.name.toLowerCase(); if (!gesehen.has(k)) { gesehen.add(k); aus.push(e) } }
  // Einzelne Logins zuerst, damit ein echter Login einer Person Vorrang vor einem Teil eines Sammelnamens hat
  for (const e of liste) if (einzelNamen(e.name).length === 0) nimm(e)
  for (const e of liste) { const n = einzelNamen(e.name); n.forEach((name, i) => nimm({ id: `${e.id}~${i}`, name })) }
  return aus
}

/**
 * Entfernt aus einem Vorlagentext die Zeilen „Projektleiter:“ / „Kfm. Sachbearbeiter:“, die mehrere Personen nennen:
 * in einem Angebot gilt immer nur eine Person, sie wird beim Erstellen gewählt. Andere Zeilen bleiben unverändert.
 */
export function ohneSammelzeilen(text: string): string {
  return zeilen(text)
    .filter((l) => !([ZEILE_KFM, ZEILE_PL].some((a) => passt(l, a)) && einzelNamen(l.trim().slice(l.indexOf(':') + 1)).length > 0))
    .join('\n').replace(/^\n+|\n+$/g, '')
}
