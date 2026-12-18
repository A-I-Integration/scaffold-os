// Bearbeitungsstand einer Anfrage (vor dem Angebot): eingegangen, in Bearbeitung, Angebot versendet – mit der Person, die den Stand zuletzt gesetzt hat.
// Gespeichert in projects.data.anfrageStand = { stand, von, am }. Das Ende ohne Auftrag (Kunde sagt ab, kein Angebot) läuft weiter über lib/nicht-beauftragt.

export const ANFRAGE_STAENDE = ['eingegangen', 'in_bearbeitung', 'angebot_versendet'] as const
export type AnfrageStand = (typeof ANFRAGE_STAENDE)[number]

export const ANFRAGE_STAND_LABEL: Record<AnfrageStand, string> = {
  eingegangen: 'Anfrage eingegangen',
  in_bearbeitung: 'Anfrage in Bearbeitung',
  angebot_versendet: 'Angebot versendet',
}

export interface AnfrageStandEintrag { stand: AnfrageStand; von: string; am: string }

export const istAnfrageStand = (v: unknown): v is AnfrageStand => typeof v === 'string' && (ANFRAGE_STAENDE as readonly string[]).includes(v)

/** Anzeigename aus Profil: voller Name, sonst der Teil der E-Mail-Adresse vor dem @. */
export function anzeigeNameVon(fullName?: string | null, email?: string | null): string {
  const n = (fullName ?? '').replace(/\s+/g, ' ').trim()
  if (n) return n.slice(0, 80)
  const e = (email ?? '').split('@')[0].trim()
  return e ? e.slice(0, 80) : 'Unbekannt'
}

/** Prüft den Wunsch und baut den Eintrag. `am` = ISO-Zeitpunkt. */
export function baueAnfrageStand(stand: unknown, von: string, am: string): { ok: true; wert: AnfrageStandEintrag } | { ok: false; fehler: string } {
  if (!istAnfrageStand(stand)) return { ok: false, fehler: 'Bitte einen gültigen Stand wählen.' }
  if (!von.trim()) return { ok: false, fehler: 'Person unbekannt.' }
  if (Number.isNaN(Date.parse(am))) return { ok: false, fehler: 'Zeitpunkt ungültig.' }
  return { ok: true, wert: { stand, von: von.trim().slice(0, 80), am } }
}

/** Liest den Stand aus project.data; Unbekanntes wird ignoriert. */
export function anfrageStandAusData(data: unknown): AnfrageStandEintrag | null {
  const s = (data as { anfrageStand?: unknown } | null | undefined)?.anfrageStand as Record<string, unknown> | null | undefined
  if (!s || typeof s !== 'object' || !istAnfrageStand(s.stand)) return null
  return { stand: s.stand, von: typeof s.von === 'string' ? s.von : '', am: typeof s.am === 'string' ? s.am : '' }
}

/** Kurztext für Liste und Kopf: „Anfrage in Bearbeitung · Name“. */
export function anfrageStandText(e: AnfrageStandEintrag): string {
  return e.von ? `${ANFRAGE_STAND_LABEL[e.stand]} · ${e.von}` : ANFRAGE_STAND_LABEL[e.stand]
}
