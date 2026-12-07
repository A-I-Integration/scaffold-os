// ============================================================
// SCAFFOLD OS – CAD: aufklappbare Gruppen der Bauteil-Eigenschaften (reine Logik)
//
// Die Eigenschaften eines Bauteils sind in Gruppen geordnet, damit die Leiste kurz bleibt:
// oben stehen immer die Angaben und die häufigen Handgriffe, seltenere Eingaben sind zugeklappt.
// Welche Gruppen offen sind, merkt sich der Browser (je Gerät, nicht je Projekt).
// ============================================================

export const EIGENSCHAFTEN_GRUPPEN = ['griff', 'position', 'masse', 'lage', 'feld', 'feldEntfernen'] as const
export type EigenschaftenGruppe = (typeof EIGENSCHAFTEN_GRUPPEN)[number]

export const GRUPPEN_TITEL: Record<EigenschaftenGruppe, string> = {
  griff: 'Verschieben und Drehen',
  position: 'Position und Versatz',
  masse: 'Maße und Drehwinkel',
  lage: 'Ganze Lage',
  feld: 'Feld ändern',
  feldEntfernen: 'Ganzes Feld entfernen',
}

/** Ohne gespeicherte Wahl ist nur der häufigste Handgriff offen. */
export const STANDARD_OFFEN: EigenschaftenGruppe[] = ['griff']
export const GRUPPEN_SCHLUESSEL = 'cad-eigenschaften-offen'

const bekannt = (v: unknown): v is EigenschaftenGruppe => typeof v === 'string' && (EIGENSCHAFTEN_GRUPPEN as readonly string[]).includes(v)

/** Gespeicherte Wahl lesen; Unlesbares oder Unbekanntes führt zum Standard bzw. fällt weg, nie zu einem Fehler. */
export function leseOffeneGruppen(roh: string | null | undefined): EigenschaftenGruppe[] {
  if (roh == null) return [...STANDARD_OFFEN]
  try {
    const v: unknown = JSON.parse(roh)
    if (!Array.isArray(v)) return [...STANDARD_OFFEN]
    return EIGENSCHAFTEN_GRUPPEN.filter((g) => v.some((x) => bekannt(x) && x === g))
  } catch { return [...STANDARD_OFFEN] }
}

/** Gruppe auf- oder zuklappen; die Reihenfolge bleibt die der Leiste. */
export function setzeGruppe(offen: readonly EigenschaftenGruppe[], gruppe: EigenschaftenGruppe, auf: boolean): EigenschaftenGruppe[] {
  return EIGENSCHAFTEN_GRUPPEN.filter((g) => (g === gruppe ? auf : offen.includes(g)))
}
