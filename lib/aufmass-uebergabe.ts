// ============================================================
// SCAFFOLD OS – Aufmaß-Cockpit: Übergabe mit Vorhaltung und Ampel verbinden (reine Logik)
//
// Nach einem abgelegten Übergabeprotokoll kann das Datum übernommen werden – jeweils nur auf ausdrückliche Auswahl:
//   • als Übergabedatum in die Vorhaltevereinbarung (Dokumentation),
//   • als Beginn der Vorhaltung – nur solange noch kein Beginn vereinbart und nichts abgerechnet ist,
//   • alle Fassaden auf den Stand „Abgenommen“ (grün).
// Es wird nie still etwas gestartet; ob und was abgerechnet wird, bestimmt weiter lib/vorhaltung.ts.
// ============================================================
import { istIso, normalisiereVereinbarung, normalisierePerioden, type Vorhaltevereinbarung } from './vorhaltung'
import { leseAbschnitt, setzeAbschnitt } from './aufmass-bauabschnitte'

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})

export interface UebergabeStand {
  uebergabeDatum: string
  beginn: string
  abbauAbmeldung: string
  abbauFreigabe: string
  abbauDatum: string
  /** true, solange der Beginn der Vorhaltung noch aus der Übergabe gesetzt werden darf */
  beginnFrei: boolean
}

export function uebergabeStand(data: unknown): UebergabeStand {
  const d = obj(data)
  const v = normalisiereVereinbarung(d.vorhaltung)
  const perioden = normalisierePerioden(d.vorhaltePerioden)
  return {
    uebergabeDatum: v?.uebergabeDatum || '', beginn: v?.beginn || '', abbauAbmeldung: v?.abbauAbmeldung || '', abbauFreigabe: v?.abbauFreigabe || '', abbauDatum: v?.abbauDatum || '',
    beginnFrei: !v?.beginn && perioden.length === 0,
  }
}

export interface UebergabeWahl { datumEintragen: boolean; beginnSetzen: boolean; fassadenGruen: boolean }

/** Baut die Änderung an den Projektdaten. Liefert nur die Teile, die sich wirklich ändern. */
export function uebernimmUebergabe(data: unknown, datum: string, wahl: UebergabeWahl, anzahlFassaden: number): { vorhaltung?: Vorhaltevereinbarung; step2?: Obj } | { fehler: string } {
  if (!istIso(datum)) return { fehler: 'Das Datum der Übergabe fehlt.' }
  const d = obj(data)
  const aus: { vorhaltung?: Vorhaltevereinbarung; step2?: Obj } = {}
  if (wahl.datumEintragen || wahl.beginnSetzen) {
    const stand = uebergabeStand(d)
    if (wahl.beginnSetzen && !stand.beginnFrei) return { fehler: 'Der Beginn der Vorhaltung ist schon vereinbart oder es wurde bereits abgerechnet. Bitte in der Vorhaltung beim Kunden ändern.' }
    const basis: Vorhaltevereinbarung = normalisiereVereinbarung(d.vorhaltung) ?? { aktiv: false, beginn: '', freiTage: 0, intervall: 'woche', preis: 0, abrechnung: 'im_voraus', teilabbauten: [] }
    aus.vorhaltung = { ...basis, ...(wahl.datumEintragen ? { uebergabeDatum: datum } : {}), ...(wahl.beginnSetzen ? { beginn: datum } : {}) }
  }
  if (wahl.fassadenGruen) {
    let s2: unknown = d.step2
    for (let i = 0; i < anzahlFassaden; i++) {
      const r = setzeAbschnitt(s2, i, { bauabschnitt: leseAbschnitt(s2, i).bauabschnitt, stand: 'gruen' })
      if ('fehler' in r) return r
      s2 = r.step2
    }
    aus.step2 = obj(s2)
  }
  return aus
}
