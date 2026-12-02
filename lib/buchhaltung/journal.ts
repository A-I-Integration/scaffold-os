// ============================================================
// SCAFFOLD OS – Buchhaltung, Baustein 1: Buchungsjournal (doppelte Buchführung, nur Logik)
//
// Regeln (GoBD-nah, aber KEINE Rechtsberatung – Kontenrahmen, Steuerschlüssel und Festschreibung legt die Steuerberatung fest):
//  - Beträge sind ganze Cent (keine Gleitkomma-Rechnung).
//  - Eine Buchung hat mindestens zwei Positionen; Summe Soll = Summe Haben.
//  - Gebuchte Buchungen werden nie geändert oder gelöscht: Korrektur = Stornobuchung (Gegenbuchung) plus neue Buchung.
//  - Jede Buchung nennt ein Belegdatum, eine Belegnummer (oder Belegverweis) und einen Buchungstext.
//  - Ein Konto kommt nur vor, wenn es im Kontenplan des Mandanten angelegt ist. Es wird kein Kontenrahmen vorgegeben.
// ============================================================

export type Seite = 'S' | 'H'
export type KontoArt = 'bestand' | 'aufwand' | 'ertrag'
export interface Konto { nummer: string; name: string; art: KontoArt; aktiv?: boolean }
export interface Position { konto: string; seite: Seite; betragCent: number }
export interface Buchung {
  id: string
  belegdatum: string // YYYY-MM-DD
  belegnummer: string
  text: string
  positionen: Position[]
  /** Verweis auf die Quelle (z. B. invoice:<id>), optional */
  belegRef?: string | null
  /** gesetzt, wenn dies eine Stornobuchung ist */
  stornoVon?: string | null
  erstelltAm?: string
}
export type Pruefung = { ok: true } | { ok: false; fehler: string[] }

export const KONTONUMMER = /^[0-9]{3,8}$/
const DATUM = /^\d{4}-\d{2}-\d{2}$/

export const euroZuCent = (euro: number): number => Math.round((euro + Number.EPSILON) * 100)
export const centZuEuro = (cent: number): string => (cent / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const gueltigesDatum = (d: string): boolean => {
  if (!DATUM.test(d)) return false
  const t = new Date(`${d}T00:00:00Z`)
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d
}

export function summen(positionen: Position[]): { soll: number; haben: number } {
  let soll = 0, haben = 0
  for (const p of positionen) { if (p.seite === 'S') soll += p.betragCent; else haben += p.betragCent }
  return { soll, haben }
}

/** Prüft eine neue Buchung gegen den Kontenplan. `gesperrtBis` (optional): Belegdaten bis einschließlich dieses Tages sind festgeschrieben. */
export function pruefeBuchung(b: Pick<Buchung, 'belegdatum' | 'belegnummer' | 'text' | 'positionen'>, kontenplan: Konto[], gesperrtBis?: string | null): Pruefung {
  const f: string[] = []
  if (!gueltigesDatum(b.belegdatum)) f.push('Das Belegdatum fehlt oder ist ungültig (Format JJJJ-MM-TT).')
  else if (gesperrtBis && b.belegdatum <= gesperrtBis) f.push(`Der Zeitraum bis ${gesperrtBis} ist festgeschrieben – dort darf nicht mehr gebucht werden.`)
  if (!b.belegnummer?.trim()) f.push('Die Belegnummer fehlt.')
  if (!b.text?.trim()) f.push('Der Buchungstext fehlt.')
  if (!Array.isArray(b.positionen) || b.positionen.length < 2) f.push('Eine Buchung braucht mindestens zwei Positionen (Soll und Haben).')
  else {
    const nummern = new Map(kontenplan.map((k) => [k.nummer, k]))
    b.positionen.forEach((p, i) => {
      const nr = i + 1
      if (!Number.isInteger(p.betragCent) || p.betragCent <= 0) f.push(`Position ${nr}: Der Betrag muss ein positiver Cent-Betrag sein.`)
      if (p.seite !== 'S' && p.seite !== 'H') f.push(`Position ${nr}: Die Seite muss Soll (S) oder Haben (H) sein.`)
      const k = nummern.get(p.konto)
      if (!KONTONUMMER.test(p.konto ?? '')) f.push(`Position ${nr}: Die Kontonummer ist ungültig.`)
      else if (!k) f.push(`Position ${nr}: Das Konto ${p.konto} gibt es im Kontenplan nicht.`)
      else if (k.aktiv === false) f.push(`Position ${nr}: Das Konto ${p.konto} ist deaktiviert.`)
    })
    if (f.length === 0) {
      const s = summen(b.positionen)
      if (s.soll !== s.haben) f.push(`Soll (${centZuEuro(s.soll)} €) und Haben (${centZuEuro(s.haben)} €) sind nicht gleich.`)
      if (!b.positionen.some((p) => p.seite === 'S') || !b.positionen.some((p) => p.seite === 'H')) f.push('Es muss mindestens eine Soll- und eine Haben-Position geben.')
    }
  }
  return f.length === 0 ? { ok: true } : { ok: false, fehler: f }
}

/** Stornobuchung: gleiche Positionen mit vertauschten Seiten, Verweis auf die Originalbuchung. Die Originalbuchung bleibt unverändert. */
export function stornoBuchung(original: Buchung, neueId: string, stornoDatum: string): Buchung {
  return {
    id: neueId,
    belegdatum: stornoDatum,
    belegnummer: original.belegnummer,
    text: `Storno: ${original.text}`,
    positionen: original.positionen.map((p) => ({ konto: p.konto, seite: p.seite === 'S' ? 'H' : 'S', betragCent: p.betragCent })),
    belegRef: original.belegRef ?? null,
    stornoVon: original.id,
  }
}

/** Prüft, ob eine Buchung schon storniert wurde (Doppel-Storno verhindern). */
export const istStorniert = (id: string, alle: Buchung[]): boolean => alle.some((b) => b.stornoVon === id)

export interface Saldo { konto: string; name: string; sollCent: number; habenCent: number; saldoCent: number }

/** Summen- und Saldenliste: Saldo = Soll − Haben (positiv = Sollsaldo). Nur Konten mit Bewegung, nach Kontonummer. */
export function saldenliste(buchungen: Buchung[], kontenplan: Konto[], bis?: string): Saldo[] {
  const namen = new Map(kontenplan.map((k) => [k.nummer, k.name]))
  const m = new Map<string, { s: number; h: number }>()
  for (const b of buchungen) {
    if (bis && b.belegdatum > bis) continue
    for (const p of b.positionen) {
      const e = m.get(p.konto) ?? { s: 0, h: 0 }
      if (p.seite === 'S') e.s += p.betragCent; else e.h += p.betragCent
      m.set(p.konto, e)
    }
  }
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([konto, e]) => ({ konto, name: namen.get(konto) ?? '(Konto fehlt im Kontenplan)', sollCent: e.s, habenCent: e.h, saldoCent: e.s - e.h }))
}

/** Probe: Über alle Buchungen muss die Summe aller Soll- gleich der Summe aller Haben-Beträge sein. */
export function summenProbe(buchungen: Buchung[]): { ok: boolean; sollCent: number; habenCent: number } {
  let soll = 0, haben = 0
  for (const b of buchungen) { const s = summen(b.positionen); soll += s.soll; haben += s.haben }
  return { ok: soll === haben, sollCent: soll, habenCent: haben }
}
