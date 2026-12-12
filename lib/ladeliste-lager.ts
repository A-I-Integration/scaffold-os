// ============================================================
// SCAFFOLD OS – Ladeliste ans Lager geben (reine Logik)
// Das Büro gibt die Ladeliste eines Projekts mit dem geplanten Aufbautag ans Lager (projects.data.ladelisteLager).
// Das Lager sieht im Materialmanager, welche Ladelisten anstehen: fällig ab zwei Tage vor dem Aufbau (Vorlauf einstellbar).
// ============================================================
export interface LagerFreigabe { anLagerAm: string; aufbauAm: string | null }
export type LagerDringlichkeit = 'ueberfaellig' | 'faellig' | 'spaeter' | 'ohneTermin'
export const LAGER_VORLAUF_TAGE = 2

const ISO = /^\d{4}-\d{2}-\d{2}$/
const istDatum = (v: unknown): v is string => typeof v === 'string' && ISO.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v
const istZeit = (v: unknown): v is string => typeof v === 'string' && v.length >= 10 && v.length <= 40 && !Number.isNaN(Date.parse(v))

/** Prüft und bereinigt den gespeicherten Eintrag (auch auf dem Server); null = nicht ans Lager gegeben oder ungültig. */
export function leseLagerFreigabe(v: unknown): LagerFreigabe | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  if (!istZeit(o.anLagerAm)) return null
  return { anLagerAm: o.anLagerAm, aufbauAm: istDatum(o.aufbauAm) ? o.aufbauAm : null }
}

/** Ganze Tage von heute bis zum Aufbau (negativ = Aufbau liegt in der Vergangenheit). */
export function tageBis(aufbauAm: string, heute: string): number {
  return Math.round((Date.parse(`${aufbauAm}T00:00:00Z`) - Date.parse(`${heute}T00:00:00Z`)) / 86400000)
}

export function lagerDringlichkeit(f: LagerFreigabe, heute: string, vorlauf = LAGER_VORLAUF_TAGE): LagerDringlichkeit {
  if (!f.aufbauAm) return 'ohneTermin'
  const t = tageBis(f.aufbauAm, heute)
  return t < 0 ? 'ueberfaellig' : t <= vorlauf ? 'faellig' : 'spaeter'
}

const de = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`
export function lagerHinweis(f: LagerFreigabe, heute: string, vorlauf = LAGER_VORLAUF_TAGE): string {
  if (!f.aufbauAm) return 'Aufbautermin offen'
  const t = tageBis(f.aufbauAm, heute)
  const wann = t === 0 ? 'heute' : t === 1 ? 'morgen' : t > 1 ? `in ${t} Tagen` : t === -1 ? 'gestern' : `vor ${-t} Tagen`
  return `Aufbau ${de(f.aufbauAm)} (${wann})${t >= 0 && t <= vorlauf ? ' – jetzt verladen' : ''}`
}

export interface LagerEintrag { id: string; name: string; freigabe: LagerFreigabe }
/** Projekte mit Ladeliste am Lager: zuerst überfällig/fällig nach Termin, dann spätere, dann ohne Termin. */
export function sortiereLagerEintraege(liste: LagerEintrag[], heute: string): LagerEintrag[] {
  const rang: Record<LagerDringlichkeit, number> = { ueberfaellig: 0, faellig: 1, spaeter: 2, ohneTermin: 3 }
  return [...liste].sort((a, b) => rang[lagerDringlichkeit(a.freigabe, heute)] - rang[lagerDringlichkeit(b.freigabe, heute)] || (a.freigabe.aufbauAm ?? '9').localeCompare(b.freigabe.aufbauAm ?? '9') || a.name.localeCompare(b.name))
}

export function geplanteFreigabe(aufbauAm: string, jetzt: string): LagerFreigabe | { fehler: string } {
  if (aufbauAm && !istDatum(aufbauAm)) return { fehler: 'Das Aufbaudatum ist ungültig.' }
  return { anLagerAm: jetzt, aufbauAm: aufbauAm || null }
}
