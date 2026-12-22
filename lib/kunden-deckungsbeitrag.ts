// ============================================================
// SCAFFOLD OS – Deckungsbeitrag je Kunde (reine Logik)
//
// Summe über alle Baustellen des Kunden. Je Baustelle wie „Ergebnis der Baustelle“ (lib/baustellen-ergebnis.ts):
//   Erlös − Personal (Stunden × Stundensatz, + Lohnnebenkosten-Satz) − Spesen − externe Rechnungen
//   = Deckungsbeitrag I
// Danach, nur wenn der Betrieb Kostensätze eingetragen hat:
//   − Fahrzeugkosten (gebuchte Stunden × €/Std.)
//   − Gemeinkosten (% auf die Personalkosten)
//   = Deckungsbeitrag II
// Ohne eingetragene Sätze ist II = I und wird nicht gesondert ausgewiesen.
// Nicht enthalten: Kran, Lager-/Materialeinsatz aus dem eigenen Lager, alles ohne Beleg oder Zeitbuchung.
// ============================================================

import { berechneBaustellenErgebnis, type PersonalZeile } from './baustellen-ergebnis'
import { hatKostensaetze, type Kostensaetze } from './kostensaetze'

export interface KundenBaustelle {
  id: string
  name: string
  erloesNetto: number
  zeilen: PersonalZeile[]
  fremdkostenNetto: number
}

export interface BaustellenDb {
  id: string
  name: string
  erloes: number
  stunden: number
  personalkosten: number
  spesen: number
  fremdkosten: number
  fahrzeugkosten: number
  gemeinkosten: number
  db1: number
  db2: number
  /** DB II in % vom Erlös; null ohne Erlös */
  marge2Prozent: number | null
  stundenOhneSatz: number
}

export interface KundenDeckungsbeitrag {
  baustellen: BaustellenDb[]
  summe: Omit<BaustellenDb, 'id' | 'name'>
  /** true, sobald mindestens ein Kostensatz > 0 ist (DB II ist dann eine eigene Zahl) */
  mitKostensaetzen: boolean
  stundenOhneSatz: number
  ohneSatz: string[]
}

const runde = (n: number) => Math.round(n * 100) / 100
const marge = (db: number, erloes: number) => (erloes > 0 ? Math.round((db / erloes) * 1000) / 10 : null)

export function berechneKundenDeckungsbeitrag(baustellen: KundenBaustelle[], saetze: Kostensaetze): KundenDeckungsbeitrag {
  const zeilen: BaustellenDb[] = []
  const ohneSatz = new Set<string>()
  for (const b of baustellen) {
    const e = berechneBaustellenErgebnis({ erloesNetto: b.erloesNetto, zeilen: b.zeilen, zuschlagProzent: saetze.lohnnebenProzent, fremdkostenNetto: b.fremdkostenNetto })
    e.ohneSatz.forEach((n) => ohneSatz.add(n))
    const fahrzeug = runde(e.stunden * saetze.fahrzeugProStunde)
    const gemein = runde(e.personalkosten * (saetze.gemeinkostenProzent / 100))
    const db2 = runde(e.ergebnis - fahrzeug - gemein)
    zeilen.push({
      id: b.id, name: b.name, erloes: e.erloes, stunden: e.stunden, personalkosten: e.personalkosten, spesen: e.spesen, fremdkosten: e.fremdkosten,
      fahrzeugkosten: fahrzeug, gemeinkosten: gemein, db1: e.ergebnis, db2, marge2Prozent: marge(db2, e.erloes), stundenOhneSatz: e.stundenOhneSatz,
    })
  }
  const s = (k: 'erloes' | 'stunden' | 'personalkosten' | 'spesen' | 'fremdkosten' | 'fahrzeugkosten' | 'gemeinkosten' | 'db1' | 'db2' | 'stundenOhneSatz') => runde(zeilen.reduce((a, z) => a + z[k], 0))
  const summe = {
    erloes: s('erloes'), stunden: s('stunden'), personalkosten: s('personalkosten'), spesen: s('spesen'), fremdkosten: s('fremdkosten'),
    fahrzeugkosten: s('fahrzeugkosten'), gemeinkosten: s('gemeinkosten'), db1: s('db1'), db2: s('db2'), marge2Prozent: null as number | null, stundenOhneSatz: s('stundenOhneSatz'),
  }
  summe.marge2Prozent = marge(summe.db2, summe.erloes)
  return {
    baustellen: zeilen.sort((a, b) => b.db2 - a.db2), summe, mitKostensaetzen: hatKostensaetze(saetze),
    stundenOhneSatz: summe.stundenOhneSatz, ohneSatz: [...ohneSatz],
  }
}
