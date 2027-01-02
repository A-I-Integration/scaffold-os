// ============================================================
// SCAFFOLD OS – Zuschläge und Lohnausgleich je Betrieb (Einstellungen → Planung & Betrieb), reine Logik
//
// Jeder Betrieb stellt selbst ein, welche Zuschläge die Brutto-Vorschau aus den Stempelzeiten rechnet. Ohne Einstellung ist alles AUS.
//  • feiertag:  Zuschlag auf den Stundenlohn für Stunden an gesetzlichen Feiertagen (Bundesland der Firma).
//               prozent gilt Mo–Sa sowie Oster-/Pfingstsonntag, 1. Mai und 1. Weihnachtstag am Sonntag; prozentSonntag für die übrigen Feiertage am Sonntag.
//  • sonntag:   Zuschlag für Stunden an Sonntagen, die kein Feiertag sind.
//  • nacht:     Zuschlag für Stunden zwischen von und bis (Uhrzeit, Berlin), aus den Stempelzeiten (Beginn/Ende). Pausen werden nicht abgezogen, höchstens die Netto-Stunden des Eintrags.
//  • mehrarbeit: Zuschlag für Stunden einer Kalenderwoche (Mo–So) über der Grenze. Grenze leer = Wochenstunden des Mitarbeiters.
//  • lohnausgleich: Tage (MM-TT, z. B. 12-24), für die der Betrieb Lohn ohne Arbeit zahlt: Tages-Soll abzüglich gearbeiteter Stunden, zum Stundenlohn.
// Gespeichert in company_settings.zuschlaege (jsonb, SQL phase-252).
// ============================================================

export interface ZuschlagEinstellungen {
  feiertag: { aktiv: boolean; prozent: number; prozentSonntag: number }
  sonntag: { aktiv: boolean; prozent: number }
  nacht: { aktiv: boolean; prozent: number; von: string; bis: string }
  mehrarbeit: { aktiv: boolean; prozent: number; grenzeStunden: number | null }
  lohnausgleich: { aktiv: boolean; tage: string[] }
}

export const ZUSCHLAG_AUS: ZuschlagEinstellungen = {
  feiertag: { aktiv: false, prozent: 0, prozentSonntag: 0 },
  sonntag: { aktiv: false, prozent: 0 },
  nacht: { aktiv: false, prozent: 0, von: '20:00', bis: '05:00' },
  mehrarbeit: { aktiv: false, prozent: 0, grenzeStunden: null },
  lohnausgleich: { aktiv: false, tage: [] },
}

/** Vorschlag für die Lohnausgleichs-Tage (Weihnachten und Jahreswechsel), nur zum Ankreuzen in der Oberfläche. */
export const LOHNAUSGLEICH_VORSCHLAG = ['12-24', '12-25', '12-26', '12-31', '01-01']

const MAX_PROZENT = 500
const TAG = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
const tagGueltig = (t: unknown): t is string => {
  if (typeof t !== 'string' || !TAG.test(t)) return false
  const [m, d] = t.split('-').map(Number)
  return d <= new Date(Date.UTC(2024, m, 0)).getUTCDate() // 2024 ist ein Schaltjahr: 02-29 ist erlaubt
}
const UHR = /^([01]\d|2[0-3]):[0-5]\d$/
const prozentOk = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= MAX_PROZENT
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

/** Streng für das Speichern: gibt eine Fehlermeldung zurück oder null. */
export function pruefeZuschlaege(roh: unknown): string | null {
  const r = obj(roh)
  const f = obj(r.feiertag), s = obj(r.sonntag), l = obj(r.lohnausgleich), n = obj(r.nacht), ma = obj(r.mehrarbeit)
  if (typeof n.aktiv !== 'boolean' || typeof ma.aktiv !== 'boolean') return 'Zuschläge: Ein/Aus ungültig.'
  if (!prozentOk(n.prozent) || typeof n.von !== 'string' || typeof n.bis !== 'string' || !UHR.test(n.von) || !UHR.test(n.bis) || n.von === n.bis) return 'Nachtzuschlag: bitte Prozent und zwei verschiedene Uhrzeiten (HH:MM) eingeben.'
  if (!prozentOk(ma.prozent) || !(ma.grenzeStunden === null || (typeof ma.grenzeStunden === 'number' && Number.isFinite(ma.grenzeStunden) && ma.grenzeStunden > 0 && ma.grenzeStunden <= 80))) return 'Mehrarbeitszuschlag: bitte Prozent und eine Wochengrenze zwischen 1 und 80 Stunden (oder leer) eingeben.'
  if (typeof f.aktiv !== 'boolean' || typeof s.aktiv !== 'boolean' || typeof l.aktiv !== 'boolean') return 'Zuschläge: Ein/Aus ungültig.'
  if (!prozentOk(f.prozent) || !prozentOk(f.prozentSonntag)) return `Feiertagszuschlag: bitte Prozent zwischen 0 und ${MAX_PROZENT} eingeben.`
  if (!prozentOk(s.prozent)) return `Sonntagszuschlag: bitte Prozent zwischen 0 und ${MAX_PROZENT} eingeben.`
  if (!Array.isArray(l.tage) || l.tage.length > 30 || !l.tage.every(tagGueltig)) return 'Lohnausgleich: Tage bitte als Monat und Tag angeben (z. B. 24.12.).'
  return null
}

/** Tolerant zum Lesen: fehlende oder kaputte Werte werden AUS. */
export function normalisiereZuschlaege(roh: unknown): ZuschlagEinstellungen {
  const r = obj(roh)
  const f = obj(r.feiertag), s = obj(r.sonntag), l = obj(r.lohnausgleich), n = obj(r.nacht), ma = obj(r.mehrarbeit)
  const p = (v: unknown) => (prozentOk(v) ? (v as number) : 0)
  const tage = Array.isArray(l.tage) ? [...new Set(l.tage.filter(tagGueltig))].sort() : []
  return {
    feiertag: { aktiv: f.aktiv === true, prozent: p(f.prozent), prozentSonntag: p(f.prozentSonntag) },
    sonntag: { aktiv: s.aktiv === true, prozent: p(s.prozent) },
    nacht: { aktiv: n.aktiv === true, prozent: p(n.prozent), von: typeof n.von === 'string' && UHR.test(n.von) ? n.von : '20:00', bis: typeof n.bis === 'string' && UHR.test(n.bis) ? n.bis : '05:00' },
    mehrarbeit: { aktiv: ma.aktiv === true, prozent: p(ma.prozent), grenzeStunden: typeof ma.grenzeStunden === 'number' && ma.grenzeStunden > 0 && ma.grenzeStunden <= 80 ? ma.grenzeStunden : null },
    lohnausgleich: { aktiv: l.aktiv === true, tage },
  }
}

export const zuschlagSpalteFehlt = (text: string) => /\bzuschlaege\b/.test(text) && /(column|schema cache|PGRST204|42703)/i.test(text)

/** „12-24“ → „24.12.“ */
export const tagAnzeige = (t: string) => `${t.slice(3)}.${t.slice(0, 2)}.`

const berlinFmt = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
function berlin(iso: string): { datum: string; min: number } | null {
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return null
  const teile = Object.fromEntries(berlinFmt.formatToParts(new Date(t)).map((x) => [x.type, x.value]))
  return { datum: `${teile.year}-${teile.month}-${teile.day}`, min: Number(teile.hour) * 60 + Number(teile.minute) }
}
const uhrMin = (u: string) => Number(u.slice(0, 2)) * 60 + Number(u.slice(3))

/** Stunden einer Stempelzeit (Beginn/Ende, ISO) im Nachtfenster von–bis (HH:MM, Berlin, auch über Mitternacht). Sommer-/Winterzeit-Umstellung wird nicht berücksichtigt (höchstens 1 Stunde in zwei Nächten). */
export function nachtStunden(start: string | null | undefined, ende: string | null | undefined, von: string, bis: string): number {
  if (!start || !ende) return 0
  const a = berlin(start), b = berlin(ende)
  if (!a || !b) return 0
  const tageDazwischen = Math.round((Date.parse(b.datum) - Date.parse(a.datum)) / 86400000)
  const s = a.min, e = tageDazwischen * 1440 + b.min
  if (e <= s) return 0
  const v = uhrMin(von), bs = uhrMin(bis)
  const laenge = bs > v ? bs - v : bs + 1440 - v
  let summe = 0
  for (let k = -1; k <= tageDazwischen + 1; k++) {
    const f1 = k * 1440 + v, f2 = f1 + laenge
    summe += Math.max(0, Math.min(e, f2) - Math.max(s, f1))
  }
  return summe / 60
}
