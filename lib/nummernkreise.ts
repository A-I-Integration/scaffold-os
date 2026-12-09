// ============================================================
// SCAFFOLD OS – Nummernkreise (reine Logik, ohne Datenbank)
//
// Je Kategorie (Rechnung, Angebot, Auftragsbestätigung, Baustelle, Arbeitsauftrag) ein Format:
//   <PRÄFIX><TRENN><JAHR?><TRENN><ZAHL>     Beispiel: RE-2026-0001, AB-0042, 24-100
// Die nächste Nummer entsteht auf dem Server (SQL-Funktion next_number). Hier sind nur das Format, die Vorschau
// und die Erkennung aus bestehenden Nummern, damit eine bisher händische Reihe bruchlos weiterläuft.
// ============================================================

export type Kategorie = 'invoice' | 'offer' | 'order_confirm' | 'project' | 'work_order'
export const KATEGORIEN: { id: Kategorie; name: string; voll: string; standard: Omit<NummernkreisFormat, 'letzteNummer' | 'letztesJahr'> }[] = [
  { id: 'invoice', name: 'Rechnungen', voll: 'Rechnungen (RE)', standard: { praefix: 'RE', mitJahr: true, stellen: 4, trennzeichen: '-', jaehrlichZuruecksetzen: true } },
  { id: 'offer', name: 'Angebote', voll: 'Angebote (AN)', standard: { praefix: 'AN', mitJahr: true, stellen: 4, trennzeichen: '-', jaehrlichZuruecksetzen: true } },
  { id: 'order_confirm', name: 'Auftragsbestätigungen', voll: 'Auftragsbestätigungen (AB)', standard: { praefix: 'AB', mitJahr: true, stellen: 4, trennzeichen: '-', jaehrlichZuruecksetzen: true } },
  { id: 'project', name: 'Baustellen', voll: 'Baustellen / Projekte (BV)', standard: { praefix: 'BV', mitJahr: true, stellen: 4, trennzeichen: '-', jaehrlichZuruecksetzen: true } },
  { id: 'work_order', name: 'Arbeitsaufträge', voll: 'Arbeitsaufträge (AR)', standard: { praefix: 'AR', mitJahr: true, stellen: 4, trennzeichen: '-', jaehrlichZuruecksetzen: true } },
]
export const KATEGORIE_IDS = KATEGORIEN.map((k) => k.id) as readonly Kategorie[]
export const istKategorie = (v: unknown): v is Kategorie => (KATEGORIE_IDS as readonly string[]).includes(v as string)

export interface NummernkreisFormat {
  praefix: string
  mitJahr: boolean
  stellen: number
  trennzeichen: string
  jaehrlichZuruecksetzen: boolean
  letzteNummer: number
  letztesJahr: number | null
}

/** Nummer bauen (für Vorschau). jahr nur, wenn mitJahr aktiv. */
export function formatiereNummer(f: Omit<NummernkreisFormat, 'letzteNummer' | 'letztesJahr'>, zahl: number, jahr: number): string {
  const t = f.trennzeichen
  const z = String(Math.max(0, Math.round(zahl))).padStart(Math.max(1, f.stellen), '0')
  return f.praefix + (f.mitJahr ? t + jahr : '') + t + z
}

/** Vorschau der nächsten Nummer. jahr = aktuelles Berliner Jahr. */
export function vorschauNummer(f: NummernkreisFormat, aktuellesJahr: number): string {
  const resetten = f.jaehrlichZuruecksetzen && f.letztesJahr !== null && f.letztesJahr !== aktuellesJahr
  const naechste = resetten ? 1 : f.letzteNummer + 1
  const jahr = f.mitJahr ? (f.jaehrlichZuruecksetzen ? aktuellesJahr : (f.letztesJahr ?? aktuellesJahr)) : aktuellesJahr
  return formatiereNummer(f, naechste, jahr)
}

/** Validierung eines Formats, Fehler als Satz oder null. */
export function pruefeFormat(f: Partial<NummernkreisFormat>): string | null {
  if (typeof f.praefix !== 'string' || !/^[A-Za-z0-9/._ -]{0,10}$/.test(f.praefix)) return 'Das Präfix darf höchstens 10 Zeichen haben (Buchstaben, Ziffern, Bindestrich, Schrägstrich, Punkt, Unterstrich).'
  if (typeof f.stellen !== 'number' || !Number.isInteger(f.stellen) || f.stellen < 1 || f.stellen > 8) return 'Die Stellenzahl muss zwischen 1 und 8 liegen.'
  if (typeof f.trennzeichen !== 'string' || !/^[-_./ ]{0,2}$/.test(f.trennzeichen)) return 'Das Trennzeichen darf höchstens 2 Zeichen sein (Bindestrich, Unterstrich, Punkt, Schrägstrich, Leerzeichen).'
  if (typeof f.mitJahr !== 'boolean') return 'Angabe „mit Jahr" fehlt.'
  if (typeof f.jaehrlichZuruecksetzen !== 'boolean') return 'Angabe „jährlich zurücksetzen" fehlt.'
  if (f.letzteNummer !== undefined && (!Number.isInteger(f.letzteNummer) || f.letzteNummer < 0)) return 'Die laufende Nummer darf nicht negativ sein.'
  return null
}

/** Letzte bisher vergebene Nummer aus einer Liste von bestehenden Nummernstrings ableiten, zusammen mit einem passenden Format. */
export function erkenneFormat(nummern: string[]): { format: Omit<NummernkreisFormat, 'letzteNummer' | 'letztesJahr'>; letzteNummer: number; letztesJahr: number | null; stichprobe: string } | null {
  const sauber = Array.from(new Set(nummern.map((n) => (typeof n === 'string' ? n.trim() : '')).filter(Boolean)))
  if (sauber.length === 0) return null
  // Muster: optional Präfix (Buchstaben), optional Trenn (- _ . / Leerzeichen), optional Jahr (4-stellig), optional Trenn, Zahl (1-8).
  const re = /^([A-Za-z]{0,6})([-_./ ])?(\d{4})?([-_./ ])?(\d{1,8})$/
  type Treffer = { praefix: string; mitJahr: boolean; stellen: number; trennzeichen: string; jahr: number | null; zahl: number; roh: string }
  const treffer: Treffer[] = []
  for (const n of sauber) {
    const m = re.exec(n)
    if (!m) continue
    const stellen = m[5].length
    const jahr = m[3] ? Number(m[3]) : null
    const trenn = m[2] || m[4] || '-'
    treffer.push({ praefix: m[1].toUpperCase(), mitJahr: !!jahr, stellen, trennzeichen: trenn, jahr, zahl: Number(m[5]), roh: n })
  }
  if (treffer.length === 0) return null
  const haeufigstes = <T>(xs: T[]): T => {
    const z = new Map<T, number>()
    for (const x of xs) z.set(x, (z.get(x) ?? 0) + 1)
    return [...z.entries()].sort((a, b) => b[1] - a[1])[0][0]
  }
  const praefix = haeufigstes(treffer.map((x) => x.praefix))
  const passend = treffer.filter((x) => x.praefix === praefix)
  const mitJahr = haeufigstes(passend.map((x) => x.mitJahr))
  const stellen = haeufigstes(passend.map((x) => x.stellen))
  const trennzeichen = haeufigstes(passend.map((x) => x.trennzeichen))
  const gleichFormatig = passend.filter((x) => x.mitJahr === mitJahr && x.stellen === stellen)
  const juengstesJahr = mitJahr ? Math.max(...gleichFormatig.map((x) => x.jahr ?? 0)) : null
  const imJahr = gleichFormatig.filter((x) => !mitJahr || x.jahr === juengstesJahr)
  const letzte = imJahr.length > 0 ? imJahr.reduce((a, b) => (b.zahl > a.zahl ? b : a)) : gleichFormatig.reduce((a, b) => (b.zahl > a.zahl ? b : a))
  return {
    format: { praefix, mitJahr, stellen, trennzeichen, jaehrlichZuruecksetzen: mitJahr },
    letzteNummer: letzte.zahl, letztesJahr: letzte.jahr, stichprobe: letzte.roh,
  }
}
