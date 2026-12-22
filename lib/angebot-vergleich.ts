// ============================================================
// SCAFFOLD OS – Angebotsfassungen vergleichen (reine Logik)
//
// Vergleicht zwei Fassungen eines freien Angebots Position für Position (Stand bei Annahme gegen aktuelle Positionen).
// Zuordnung über den Positionstext (Groß-/Kleinschreibung und Leerzeichen egal); kommt derselbe Text mehrfach vor, werden die Vorkommen der Reihe nach zugeordnet.
// Wird ein Text umbenannt, erscheint die alte Position als „entfällt“ und die neue als „neu“ – es wird nichts geraten.
// Titel- und Hinweiszeilen zählen nicht, Eventualpositionen stehen ohne Summe (wie im Angebot).
// ============================================================
import { rechne, zeitFaktor, type FreiePosition } from './freies-angebot'

export type VergleichArt = 'gleich' | 'geaendert' | 'neu' | 'entfaellt'

export interface VergleichSeite { menge: number; einheit: string; ep: number; eventual: boolean; zeitraum?: number; gesamtCent: number }

export interface VergleichZeile {
  art: VergleichArt
  text: string
  alt: VergleichSeite | null
  neu: VergleichSeite | null
  /** Änderung der Netto-Summe dieser Position in Cent (neu − alt) */
  differenzCent: number
  /** Was sich geändert hat, z. B. „Menge“, „Einzelpreis“ */
  aenderungen: string[]
}

export interface Fassungsvergleich {
  zeilen: VergleichZeile[]
  nettoAltCent: number
  nettoNeuCent: number
  differenzCent: number
  anzahl: { gleich: number; geaendert: number; neu: number; entfaellt: number }
  /** true, wenn sich nichts unterscheidet */
  identisch: boolean
}

const schluessel = (t: string) => String(t || '').trim().toLowerCase().replace(/\s+/g, ' ')
const echt = (p: FreiePosition) => !p.titel && !p.hinweis

function seite(p: FreiePosition): VergleichSeite {
  const g = p.eventual ? 0 : Math.round(p.menge * zeitFaktor(p) * p.ep * 100 + (p.menge * p.ep >= 0 ? 1e-7 : -1e-7))
  return { menge: p.menge, einheit: p.einheit, ep: p.ep, eventual: !!p.eventual, zeitraum: p.zeitraum, gesamtCent: g }
}

function unterschiede(a: VergleichSeite, b: VergleichSeite): string[] {
  const u: string[] = []
  if (a.menge !== b.menge) u.push('Menge')
  if (a.einheit.trim() !== b.einheit.trim()) u.push('Einheit')
  if (Math.round(a.ep * 100) !== Math.round(b.ep * 100)) u.push('Einzelpreis')
  if ((a.zeitraum ?? 0) !== (b.zeitraum ?? 0)) u.push('Mietdauer')
  if (a.eventual !== b.eventual) u.push(b.eventual ? 'jetzt Eventualposition' : 'jetzt feste Position')
  return u
}

export function vergleicheFassungen(alt: FreiePosition[], neu: FreiePosition[]): Fassungsvergleich {
  const altListe = alt.filter(echt)
  const neuListe = neu.filter(echt)
  const frei = new Map<string, number[]>()
  altListe.forEach((p, i) => { const k = schluessel(p.text); frei.set(k, [...(frei.get(k) || []), i]) })
  const benutzt = new Set<number>()
  const zeilen: VergleichZeile[] = []
  for (const p of neuListe) {
    const k = schluessel(p.text)
    const i = (frei.get(k) || []).shift()
    const n = seite(p)
    if (i === undefined) { zeilen.push({ art: 'neu', text: p.text, alt: null, neu: n, differenzCent: n.gesamtCent, aenderungen: [] }); continue }
    benutzt.add(i)
    const a = seite(altListe[i])
    const u = unterschiede(a, n)
    zeilen.push({ art: u.length ? 'geaendert' : 'gleich', text: p.text, alt: a, neu: n, differenzCent: n.gesamtCent - a.gesamtCent, aenderungen: u })
  }
  altListe.forEach((p, i) => {
    if (benutzt.has(i)) return
    const a = seite(p)
    zeilen.push({ art: 'entfaellt', text: p.text, alt: a, neu: null, differenzCent: -a.gesamtCent, aenderungen: [] })
  })
  const nettoAltCent = rechne(alt, 0).nettoCent
  const nettoNeuCent = rechne(neu, 0).nettoCent
  const anzahl = { gleich: 0, geaendert: 0, neu: 0, entfaellt: 0 }
  zeilen.forEach((z) => { anzahl[z.art]++ })
  return { zeilen, nettoAltCent, nettoNeuCent, differenzCent: nettoNeuCent - nettoAltCent, anzahl, identisch: anzahl.geaendert + anzahl.neu + anzahl.entfaellt === 0 && nettoAltCent === nettoNeuCent }
}
