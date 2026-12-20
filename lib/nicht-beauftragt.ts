// Anfrage endet ohne Auftrag: Absage des Kunden, kein Angebot abgegeben, Submissionsergebnis (öffentliche Ausschreibung) oder Sonstiges.
// Gespeichert in projects.data.nichtBeauftragt = { grund, notiz, am, grundText?, wettbewerber?, preisabstandProzent? }; die Anfrage wird dabei archiviert (jederzeit wieder öffenbar).
// Eigene Gründe des Betriebs (Einstellungen → Angebote) werden als grund 'sonstiges' mit grundText = Bezeichnung gespeichert,
// damit alle bisherigen Auswertungen weiter funktionieren.

export const NB_GRUENDE = ['absage_kunde', 'kein_angebot', 'submission', 'sonstiges'] as const
export type NbGrund = (typeof NB_GRUENDE)[number]

export const NB_LABEL: Record<NbGrund, string> = {
  absage_kunde: 'Kunde hat abgesagt',
  kein_angebot: 'Kein Angebot abgegeben',
  submission: 'Submissionsergebnis (öffentliche Ausschreibung)',
  sonstiges: 'Sonstiges',
}

export const NB_MAX_NOTIZ = 2000
export const NB_MAX_GRUNDTEXT = 80
export const NB_MAX_WETTBEWERBER = 120
export const NB_MAX_EIGENE_GRUENDE = 30

export interface NichtBeauftragt {
  grund: NbGrund
  notiz: string
  am: string
  /** Bezeichnung eines eigenen Grundes des Betriebs (nur bei grund = 'sonstiges') */
  grundText?: string
  /** Wer den Auftrag bekommen hat, falls bekannt */
  wettbewerber?: string
  /** Preisabstand in Prozent zum Gewinner (positiv = wir waren teurer), falls bekannt */
  preisabstandProzent?: number
}

export interface NbZusatz { grundText?: unknown; wettbewerber?: unknown; preisabstandProzent?: unknown }

export type NbPruefung = { ok: true; wert: NichtBeauftragt } | { ok: false; fehler: string }

/** Prüft die Eingabe; „Sonstiges“ braucht eine Notiz oder einen eigenen Grund, damit später erkennbar bleibt, warum. */
export function pruefeNichtBeauftragt(grund: unknown, notiz: unknown, heute: string, zusatz: NbZusatz = {}): NbPruefung {
  if (typeof grund !== 'string' || !(NB_GRUENDE as readonly string[]).includes(grund)) return { ok: false, fehler: 'Bitte einen Grund wählen.' }
  const n = typeof notiz === 'string' ? notiz.trim() : ''
  if (n.length > NB_MAX_NOTIZ) return { ok: false, fehler: `Die Notiz ist zu lang (höchstens ${NB_MAX_NOTIZ} Zeichen).` }
  const grundText = typeof zusatz.grundText === 'string' ? zusatz.grundText.replace(/\s+/g, ' ').trim().slice(0, NB_MAX_GRUNDTEXT) : ''
  if (grund === 'sonstiges' && !n && !grundText) return { ok: false, fehler: 'Bei „Sonstiges“ bitte kurz den Grund in die Notiz schreiben.' }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(heute)) return { ok: false, fehler: 'Datum ungültig.' }
  const wert: NichtBeauftragt = { grund: grund as NbGrund, notiz: n, am: heute }
  if (grund === 'sonstiges' && grundText) wert.grundText = grundText
  const w = typeof zusatz.wettbewerber === 'string' ? zusatz.wettbewerber.replace(/\s+/g, ' ').trim().slice(0, NB_MAX_WETTBEWERBER) : ''
  if (w) wert.wettbewerber = w
  if (zusatz.preisabstandProzent !== undefined && zusatz.preisabstandProzent !== null && String(zusatz.preisabstandProzent).trim() !== '') {
    const p = Number(String(zusatz.preisabstandProzent).replace(',', '.'))
    if (!Number.isFinite(p) || p < -100 || p > 1000) return { ok: false, fehler: 'Der Preisabstand muss eine Zahl in Prozent sein (z. B. 8 oder -3,5).' }
    wert.preisabstandProzent = Math.round(p * 10) / 10
  }
  return { ok: true, wert }
}

/** Liest den Vermerk aus project.data; unbekannte Gründe werden ignoriert. */
export function nichtBeauftragtAusData(data: unknown): NichtBeauftragt | null {
  const nb = (data as { nichtBeauftragt?: unknown } | null | undefined)?.nichtBeauftragt as Record<string, unknown> | null | undefined
  if (!nb || typeof nb !== 'object') return null
  if (typeof nb.grund !== 'string' || !(NB_GRUENDE as readonly string[]).includes(nb.grund)) return null
  const aus: NichtBeauftragt = { grund: nb.grund as NbGrund, notiz: typeof nb.notiz === 'string' ? nb.notiz : '', am: typeof nb.am === 'string' ? nb.am : '' }
  if (typeof nb.grundText === 'string' && nb.grundText.trim()) aus.grundText = nb.grundText.trim()
  if (typeof nb.wettbewerber === 'string' && nb.wettbewerber.trim()) aus.wettbewerber = nb.wettbewerber.trim()
  if (typeof nb.preisabstandProzent === 'number' && Number.isFinite(nb.preisabstandProzent)) aus.preisabstandProzent = nb.preisabstandProzent
  return aus
}

/** Anzeigetext des Grundes: eigener Grund des Betriebs, sonst die feste Bezeichnung */
export function nbText(nb: Pick<NichtBeauftragt, 'grund' | 'grundText'>): string {
  return nb.grund === 'sonstiges' && nb.grundText ? nb.grundText : NB_LABEL[nb.grund]
}

/** Eigene Absagegründe des Betriebs aus dem Firmenprofil (company_settings.absagegruende): bereinigte Liste ohne Doppelte */
export function eigeneGruendeAusFirma(firma: Record<string, unknown> | null | undefined): string[] {
  return normalisiereEigeneGruende(firma?.absagegruende)
}

export function normalisiereEigeneGruende(v: unknown): string[] {
  const roh: unknown[] = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/\r?\n|;/) : []
  const aus: string[] = []
  const gesehen = new Set<string>()
  for (const e of roh) {
    const t = String(e ?? '').replace(/\s+/g, ' ').trim().slice(0, NB_MAX_GRUNDTEXT)
    if (!t || /[<>]/.test(t)) continue
    const k = t.toLocaleLowerCase('de')
    if (gesehen.has(k)) continue
    // die festen Gründe nicht noch einmal als eigene führen
    if ((Object.values(NB_LABEL) as string[]).some((l) => l.toLocaleLowerCase('de') === k)) continue
    gesehen.add(k); aus.push(t)
    if (aus.length >= NB_MAX_EIGENE_GRUENDE) break
  }
  return aus
}

export interface NbOption { wert: string; label: string; grund: NbGrund; grundText?: string }

/** Auswahlliste für das Formular: feste Gründe, dann eigene Gründe (Wert 'eigen:<Bezeichnung>'), „Sonstiges“ zuletzt */
export function nbOptionen(eigene: string[]): NbOption[] {
  const feste = NB_GRUENDE.filter((g) => g !== 'sonstiges').map((g) => ({ wert: g, label: NB_LABEL[g], grund: g }))
  const eig = eigene.map((t) => ({ wert: `eigen:${t}`, label: t, grund: 'sonstiges' as NbGrund, grundText: t }))
  return [...feste, ...eig, { wert: 'sonstiges', label: NB_LABEL.sonstiges, grund: 'sonstiges' }]
}

/** Formularwert → Grund und ggf. eigener Grundtext */
export function nbAusOption(wert: string): { grund: string; grundText?: string } {
  if (wert.startsWith('eigen:')) return { grund: 'sonstiges', grundText: wert.slice(6) }
  return { grund: wert }
}
