// ============================================================
// SCAFFOLD OS – Ampel für neue Portal-Anfragen: je länger eine Anfrage unbearbeitet im Eingang liegt, desto dringender.
//   grün: bis 24 Stunden · gelb: bis 48 Stunden · rot: länger
// Die Grenzen stehen hier an einer Stelle und lassen sich leicht anpassen.
// ============================================================

export type AnfrageAmpel = 'gruen' | 'gelb' | 'rot'

export const AMPEL_GELB_AB_STUNDEN = 24
export const AMPEL_ROT_AB_STUNDEN = 48

/** Stunden seit dem Eingang; ungültige oder zukünftige Zeitpunkte zählen als 0. */
export function stundenSeit(eingang: string | null | undefined, jetzt: number = Date.now()): number {
  const t = eingang ? Date.parse(eingang) : NaN
  if (!Number.isFinite(t)) return 0
  return Math.max(0, (jetzt - t) / 3600000)
}

export function anfrageAmpel(stunden: number): AnfrageAmpel {
  if (stunden >= AMPEL_ROT_AB_STUNDEN) return 'rot'
  if (stunden >= AMPEL_GELB_AB_STUNDEN) return 'gelb'
  return 'gruen'
}

/** „vor 5 Min.“, „vor 3 Std.“, „vor 2 Tagen“ */
export function seitText(stunden: number): string {
  if (stunden < 1) return `vor ${Math.max(1, Math.round(stunden * 60))} Min.`
  if (stunden < 48) return `vor ${Math.floor(stunden)} Std.`
  const tage = Math.floor(stunden / 24)
  return `vor ${tage} ${tage === 1 ? 'Tag' : 'Tagen'}`
}

export const AMPEL_TEXT: Record<AnfrageAmpel, string> = { gruen: 'Neu', gelb: 'Wartet', rot: 'Dringend' }
