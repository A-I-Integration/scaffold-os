// Reihenfolge der Schritte über mehrere getrennte Verläufe (gesetzte Bauteile, Änderungen an berechneten Bauteilen,
// entfernte Bauteile, Gerüst-Bereiche wie Aufstocken/Stück entfernen/Felder anhängen, Gebäudedaten): „Rückgängig“ soll immer den ZULETZT gemachten Schritt zurücknehmen – egal in welchem Verlauf er liegt.
// Die Folge wird aus den Längen der Verläufe mitgeführt (reine Funktion), ohne die einzelnen Setzer zu kennen.

export type VerlaufKanal = 'manuell' | 'ueber' | 'entfernt' | 'bereiche' | 'gebaeude'
export type KanalLaengen = Record<VerlaufKanal, number>

export const KANAL_REIHENFOLGE: VerlaufKanal[] = ['manuell', 'ueber', 'entfernt', 'bereiche', 'gebaeude']
export const LAENGEN_NULL: KanalLaengen = { manuell: 0, ueber: 0, entfernt: 0, bereiche: 0, gebaeude: 0 }

/**
 * Führt die Folge nach: wächst ein Verlauf um n Schritte, kommen n Einträge ans Ende; schrumpft er, fallen seine letzten Einträge weg
 * (Rückgängig nimmt den letzten, ein neuer Stand leert den Verlauf ganz).
 */
export function folgeNachfuehren(folge: VerlaufKanal[], alt: KanalLaengen, neu: KanalLaengen): VerlaufKanal[] {
  let f = folge
  for (const k of KANAL_REIHENFOLGE) {
    const d = neu[k] - alt[k]
    if (d > 0) f = [...f, ...Array<VerlaufKanal>(d).fill(k)]
    else if (d < 0) {
      const kopie = [...f]
      for (let n = -d; n > 0; n--) { const i = kopie.lastIndexOf(k); if (i < 0) break; kopie.splice(i, 1) }
      f = kopie
    }
  }
  return f
}

/**
 * Verlauf, in dem der nächste Schritt liegt: der letzte Eintrag der Folge, dessen Verlauf noch Schritte hat.
 * Ist die Folge leer oder passt nicht (z. B. nach dem Laden), gilt die feste Ersatzreihenfolge.
 */
export function naechsterKanal(folge: VerlaufKanal[], laengen: KanalLaengen, ersatz: VerlaufKanal[] = KANAL_REIHENFOLGE): VerlaufKanal | null {
  for (let i = folge.length - 1; i >= 0; i--) if (laengen[folge[i]] > 0) return folge[i]
  return ersatz.find((k) => laengen[k] > 0) ?? null
}
