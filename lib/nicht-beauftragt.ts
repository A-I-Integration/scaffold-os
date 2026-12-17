// Anfrage endet ohne Auftrag: Absage des Kunden, kein Angebot abgegeben, Submissionsergebnis (öffentliche Ausschreibung) oder Sonstiges.
// Gespeichert in projects.data.nichtBeauftragt = { grund, notiz, am }; die Anfrage wird dabei archiviert (jederzeit wieder öffenbar).

export const NB_GRUENDE = ['absage_kunde', 'kein_angebot', 'submission', 'sonstiges'] as const
export type NbGrund = (typeof NB_GRUENDE)[number]

export const NB_LABEL: Record<NbGrund, string> = {
  absage_kunde: 'Kunde hat abgesagt',
  kein_angebot: 'Kein Angebot abgegeben',
  submission: 'Submissionsergebnis (öffentliche Ausschreibung)',
  sonstiges: 'Sonstiges',
}

export const NB_MAX_NOTIZ = 2000

export interface NichtBeauftragt { grund: NbGrund; notiz: string; am: string }

export type NbPruefung = { ok: true; wert: NichtBeauftragt } | { ok: false; fehler: string }

/** Prüft die Eingabe; „Sonstiges“ braucht eine Notiz, damit später erkennbar bleibt, warum. */
export function pruefeNichtBeauftragt(grund: unknown, notiz: unknown, heute: string): NbPruefung {
  if (typeof grund !== 'string' || !(NB_GRUENDE as readonly string[]).includes(grund)) return { ok: false, fehler: 'Bitte einen Grund wählen.' }
  const n = typeof notiz === 'string' ? notiz.trim() : ''
  if (n.length > NB_MAX_NOTIZ) return { ok: false, fehler: `Die Notiz ist zu lang (höchstens ${NB_MAX_NOTIZ} Zeichen).` }
  if (grund === 'sonstiges' && !n) return { ok: false, fehler: 'Bei „Sonstiges“ bitte kurz den Grund in die Notiz schreiben.' }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(heute)) return { ok: false, fehler: 'Datum ungültig.' }
  return { ok: true, wert: { grund: grund as NbGrund, notiz: n, am: heute } }
}

/** Liest den Vermerk aus project.data; unbekannte Gründe werden ignoriert. */
export function nichtBeauftragtAusData(data: unknown): NichtBeauftragt | null {
  const nb = (data as { nichtBeauftragt?: unknown } | null | undefined)?.nichtBeauftragt as Record<string, unknown> | null | undefined
  if (!nb || typeof nb !== 'object') return null
  if (typeof nb.grund !== 'string' || !(NB_GRUENDE as readonly string[]).includes(nb.grund)) return null
  return { grund: nb.grund as NbGrund, notiz: typeof nb.notiz === 'string' ? nb.notiz : '', am: typeof nb.am === 'string' ? nb.am : '' }
}
