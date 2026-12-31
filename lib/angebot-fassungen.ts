// ============================================================
// SCAFFOLD OS – Fassungen eines Angebots im Projekt (reine Logik, ohne Datenbank)
//
// Mit jedem Versand hält das Projekt fest, was der Kunde bekommen hat: die Beträge des Angebots (Grundpreis, Miete,
// Nachtrag, Statik, Kran, Fahrt, Zusatzpositionen, Zulagen, Rabatt, Netto). Ändert sich das Angebot danach (Neukalkulation,
// Preisanpassung), lässt sich der aktuelle Stand mit jeder früheren Fassung vergleichen. Wird dasselbe Angebot noch einmal
// versendet, entsteht keine neue Fassung (nur bei geänderten Beträgen).
// Gespeichert in projects.data.angebotFassungen (Liste, älteste zuerst, höchstens FASSUNGEN_MAX). Es werden Zahlen festgehalten,
// keine PDF-Dateien: das PDF einer früheren Fassung lässt sich daraus nicht neu erzeugen.
// ============================================================

export const FASSUNGEN_MAX = 30

export interface FassungPosten { schluessel: string; text: string; betrag: number }
export interface AngebotFassung {
  nr: number
  am: string
  weg: string
  netto: number
  flaecheM2: number
  preisbasis: string
  posten: FassungPosten[]
}

/** Beträge, wie sie `berechneAngebot` (lib/schlussrechnung) liefert. */
export interface AngebotBetraege {
  basis: number; mieteBetrag: number; nachtragBetrag: number; statikBetrag: number; kranBetrag: number; fahrtBetrag: number
  zusatzBetrag: number; zulagenSichtbarBetrag: number; rabattBetrag: number; endpreis: number
}

const runde = (n: unknown) => { const v = Number(n); return Number.isFinite(v) ? Math.round(v * 100) / 100 : 0 }
const PREISBASIS = ['ki', 'festpreis', 'pauschale', 'lv']

/** Posten des Angebots in fester Reihenfolge; Posten ohne Betrag fehlen. Der Rabatt steht mit negativem Vorzeichen. */
export function fassungsPosten(b: AngebotBetraege): FassungPosten[] {
  const alle: FassungPosten[] = [
    { schluessel: 'basis', text: 'Gerüst (Grundpreis)', betrag: runde(b.basis) },
    { schluessel: 'zulagen', text: 'Zulagen', betrag: runde(b.zulagenSichtbarBetrag) },
    { schluessel: 'miete', text: 'Miete', betrag: runde(b.mieteBetrag) },
    { schluessel: 'nachtrag', text: 'Nachtrag', betrag: runde(b.nachtragBetrag) },
    { schluessel: 'statik', text: 'Statik', betrag: runde(b.statikBetrag) },
    { schluessel: 'kran', text: 'Kran', betrag: runde(b.kranBetrag) },
    { schluessel: 'fahrt', text: 'Fahrt', betrag: runde(b.fahrtBetrag) },
    { schluessel: 'zusatz', text: 'Zusatzpositionen', betrag: runde(b.zusatzBetrag) },
    { schluessel: 'rabatt', text: 'Rabatt', betrag: -runde(b.rabattBetrag) },
  ]
  return alle.filter((p) => p.betrag !== 0 || p.schluessel === 'basis')
}

/** Liest die gespeicherten Fassungen; Unlesbares wird übergangen. */
export function leseFassungen(data: unknown): AngebotFassung[] {
  const roh = data && typeof data === 'object' ? (data as Record<string, unknown>).angebotFassungen : null
  if (!Array.isArray(roh)) return []
  const aus: AngebotFassung[] = []
  for (const f of roh) {
    if (!f || typeof f !== 'object') continue
    const o = f as Record<string, unknown>
    const nr = Number(o.nr)
    if (!Number.isInteger(nr) || nr < 1 || !Array.isArray(o.posten)) continue
    const posten: FassungPosten[] = []
    for (const p of o.posten) {
      const q = p as Record<string, unknown> | null
      if (q && typeof q.schluessel === 'string' && typeof q.text === 'string') posten.push({ schluessel: q.schluessel, text: q.text.slice(0, 60), betrag: runde(q.betrag) })
    }
    aus.push({ nr, am: typeof o.am === 'string' ? o.am.slice(0, 10) : '', weg: typeof o.weg === 'string' ? o.weg.slice(0, 40) : '', netto: runde(o.netto), flaecheM2: runde(o.flaecheM2), preisbasis: PREISBASIS.includes(String(o.preisbasis)) ? String(o.preisbasis) : '', posten })
  }
  return aus.sort((a, b) => a.nr - b.nr)
}

const gleicherInhalt = (a: Pick<AngebotFassung, 'netto' | 'posten'>, b: Pick<AngebotFassung, 'netto' | 'posten'>) =>
  a.netto === b.netto && a.posten.length === b.posten.length && a.posten.every((p, i) => p.schluessel === b.posten[i].schluessel && p.betrag === b.posten[i].betrag)

/** Aktueller Stand als Fassung (Nummer 0 = noch nicht gespeichert). */
export function aktuellerStand(args: { betraege: AngebotBetraege; netto: number; flaecheM2: number; preisbasis: string }): AngebotFassung {
  return { nr: 0, am: '', weg: '', netto: runde(args.netto), flaecheM2: runde(args.flaecheM2), preisbasis: args.preisbasis, posten: fassungsPosten(args.betraege) }
}

/**
 * Die Fassungen nach einem Versand: gleicht der aktuelle Stand der letzten Fassung (Netto und Posten), bleibt die Liste
 * unverändert (null = nichts zu speichern); sonst kommt die nächste Nummer dazu. Mehr als FASSUNGEN_MAX: die ältesten fallen weg.
 */
export function mitNeuerFassung(bisher: AngebotFassung[], stand: AngebotFassung, am: string, weg: string): AngebotFassung[] | null {
  const letzte = bisher[bisher.length - 1]
  if (letzte && gleicherInhalt(letzte, stand)) return null
  const neu: AngebotFassung = { ...stand, nr: (letzte?.nr ?? 0) + 1, am: String(am).slice(0, 10), weg: String(weg).slice(0, 40) }
  return [...bisher, neu].slice(-FASSUNGEN_MAX)
}

export interface VergleichsZeile { schluessel: string; text: string; alt: number; neu: number; differenz: number }
export interface Fassungsvergleich { zeilen: VergleichsZeile[]; nettoAlt: number; nettoNeu: number; differenz: number; prozent: number | null; unveraendert: boolean }

/** Vergleicht zwei Fassungen Posten für Posten (alt = frühere Fassung, neu = zum Beispiel der aktuelle Stand). */
export function vergleicheAngebote(alt: AngebotFassung, neu: AngebotFassung): Fassungsvergleich {
  const reihenfolge: string[] = []
  const text = new Map<string, string>()
  for (const p of [...alt.posten, ...neu.posten]) if (!text.has(p.schluessel)) { text.set(p.schluessel, p.text); reihenfolge.push(p.schluessel) }
  const wert = (f: AngebotFassung, k: string) => f.posten.find((p) => p.schluessel === k)?.betrag ?? 0
  const zeilen = reihenfolge.map((k) => ({ schluessel: k, text: text.get(k)!, alt: wert(alt, k), neu: wert(neu, k), differenz: runde(wert(neu, k) - wert(alt, k)) }))
  const differenz = runde(neu.netto - alt.netto)
  return { zeilen, nettoAlt: alt.netto, nettoNeu: neu.netto, differenz, prozent: alt.netto > 0 ? Math.round((differenz / alt.netto) * 1000) / 10 : null, unveraendert: differenz === 0 && zeilen.every((z) => z.differenz === 0) }
}
