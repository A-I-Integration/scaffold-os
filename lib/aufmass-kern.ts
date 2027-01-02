// ============================================================
// SCAFFOLD OS – Aufmaß-Kern (reine Logik, kein UI, keine Datenbank)
//
// EIN Modell für Aufmaß, Zusammenstellung zur Rechnung und Vorhaltung (Miete):
//
//   Aufmaßbereich   Teil der Baustelle (z. B. ein Gebäudeteil) mit eigenen, datierten Ereignissen:
//                   Aufbau (der erste ist der Erstaufbau, danach 2., 3. … Teilaufbau) und
//                   Abbau (1., 2. … Teilabbau; der letzte kann als Schlussabbau gekennzeichnet sein).
//   LV-Position     Leistung mit Ordnungszahl, Kurz- und Langtext und Einheit. Eine Leistungsposition kann auf ihre
//                   Vorhalteposition zeigen (Miete) und eine Grundvorhaltezeit in Wochen haben.
//   Maßzeile        gehört zu einer Leistungsposition und einem Bereich: Kennung, Bezeichnung, Anzahl × Länge × Höhe,
//                   Aufbau-Ereignis und (wenn abgebaut) Abbau-Ereignis.
//   Teilabbau-Zeile gehört zu einer Maßzeile und nimmt einen Teil ihrer Menge zu einem eigenen Abbau-Ereignis heraus.
//
// Regeln (allgemein, an durchgerechneten Abrechnungen geprüft – nicht an eine einzelne Datei angepasst):
//   • Menge       = Produkt der angegebenen Faktoren (leer = nicht beteiligt), auf 3 Nachkommastellen. Abzüge haben Anzahl −1.
//                   Ein Faktor darf eine einfache Rechnung sein: „2,65+2,5+2,65“ oder „2*9,0“.
//   • stehend     = Menge − Summe der Teilabbauten dieser Zeile. Abgebaut = stehende Menge, sobald die Zeile ein Abbau-Ereignis hat.
//   • Mietbeginn  = Aufbaudatum + Grundvorhaltezeit (Wochen × 7 Tage). Ohne Grundvorhaltezeit ab dem Aufbautag.
//   • Mietende    = Abbaudatum der Zeile bzw. des Teilabbaus; steht das Gerüst noch, das Abrechnungsende.
//   • Mietwochen  = abgebaut: jede angefangene Woche zählt voll (aufrunden);
//                   steht noch („vorläufig“): nur volle Wochen bis zum Abrechnungsende (abrunden).
//   • Mietmenge   = Basismenge (stehende Menge bzw. Menge des Teilabbaus) × Mietwochen. Einheit: m²Wo, mWo, StWo …
//   • Mietzeilen ohne Mietwoche (Abbau vor Mietbeginn) entfallen.
//   • Stichtag: Ereignisse nach dem Abrechnungsende gelten für diese Zusammenstellung als noch nicht eingetreten.
// ============================================================
import { istIso, plusTage, tageZwischen } from '@/lib/vorhaltung'

export type AmEreignisArt = 'aufbau' | 'abbau'
export interface AmEreignis { id: string; bereichId: string; art: AmEreignisArt; datum: string; /** nur Abbau: letzter Abbau des Bereichs */ schluss?: boolean }
export interface AmBereich { id: string; nr: number; bezeichnung: string }

export type AmPositionArt = 'titel' | 'leistung' | 'miete'
export interface AmPosition {
  id: string
  /** Ordnungszahl, z. B. „1.1.2“ */
  oz: string
  art: AmPositionArt
  kurztext: string
  langtext?: string
  /** Einheit der Leistung (m², m, St, Std, km, psch …); bei Mietpositionen leer – sie ergibt sich aus der Leistung */
  einheit?: string
  /** nur Leistung: zugehörige Vorhalteposition */
  mietPositionId?: string
  /** nur Leistung: freie Vorhaltezeit in Wochen ab Aufbau (0 oder leer = Miete ab Aufbau) */
  grundvorhaltungWochen?: number
  /** Leistung und Vorhaltung: Einheitspreis netto je Einheit (bei Vorhaltung je Einheit und Woche) */
  einheitspreis?: number
  /** Leistung und Vorhaltung: Menge laut Leistungsverzeichnis (Angebotsmenge); die abgerechnete Menge kommt aus dem Aufmaß */
  lvMenge?: number
}

export interface AmZeile {
  id: string
  /** Kennung auf dem Aufmaß, z. B. „1-G0010“ */
  kennung: string
  positionId: string
  bereichId: string
  bezeichnung: string
  /** Faktoren als Zahl oder einfache Rechnung („2,65+2,5+2,65“); leer = nicht beteiligt */
  anzahl?: string | number | null
  laenge?: string | number | null
  hoehe?: string | number | null
  aufbauEreignisId?: string | null
  abbauEreignisId?: string | null
  /** gesetzt = Teilabbau-Zeile: nimmt ihre Menge aus dieser Maßzeile heraus */
  teilabbauVon?: string | null
  /** Woher die Zeile stammt, wenn sie übernommen wurde (z. B. „vorort-2“ = dritter Abschnitt des Aufmaßes vor Ort); von Hand erfasst: leer */
  herkunft?: string
}

export interface Aufmass { bereiche: AmBereich[]; ereignisse: AmEreignis[]; positionen: AmPosition[]; zeilen: AmZeile[] }
export const LEERES_AUFMASS: Aufmass = { bereiche: [], ereignisse: [], positionen: [], zeilen: [] }

// ─── Zahlen ───────────────────────────────────────────────────────────────
/** Rundung mit Toleranz gegen Gleitkomma-Fehler (300,3945 → 300,395 statt 300,394). */
export function runde(n: number, stellen = 3): number {
  const f = 10 ** stellen
  return Math.round((n + Math.sign(n) * 1e-9) * f) / f
}

/**
 * Faktor aus Eingabe: Zahl oder Rechnung mit +, −, * (auch x, ×), / (auch :) und Klammern, Punkt vor Strich,
 * deutsches Komma erlaubt (z. B. „3,2*2,77“, „(4,5+6)/2“, „2 x (3+1,5)“). Ein Vorzeichen ist nur ganz am Anfang oder direkt
 * nach einer öffnenden Klammer erlaubt. Leer → null (nicht beteiligt). Unlesbar (auch Division durch 0, offene Klammer,
 * Einheiten wie „m“) → NaN (wird als Hinweis gemeldet, nie stillschweigend als 0 oder 1 gerechnet).
 */
export function faktor(v: string | number | null | undefined): number | null {
  if (v === null || v === undefined) return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN
  const s = v.replace(/\s+/g, '').replace(/[x×]/gi, '*').replace(/−/g, '-').replace(/:/g, '/')
  if (s === '') return null
  let i = 0
  const zahl = (): number => {
    const m = /^\d+(?:[.,]\d+)?/.exec(s.slice(i))
    if (!m) return NaN
    i += m[0].length
    return Number(m[0].replace(',', '.'))
  }
  const klammer = (): number => {
    if (s[i] === '(') { i++; const w = ausdruck(); if (s[i] !== ')') return NaN; i++; return w }
    return zahl()
  }
  const produkt = (): number => {
    let w = klammer()
    while (s[i] === '*' || s[i] === '/') {
      const op = s[i++]
      const r = klammer()
      w = op === '*' ? w * r : (r === 0 ? NaN : w / r)
    }
    return w
  }
  const ausdruck = (): number => {
    let vorz = 1
    if (s[i] === '-' || s[i] === '+') { vorz = s[i] === '-' ? -1 : 1; i++ }
    let w = vorz * produkt()
    while (s[i] === '+' || s[i] === '-') {
      const op = s[i++]
      const r = produkt()
      w = op === '+' ? w + r : w - r
    }
    return w
  }
  const ergebnis = ausdruck()
  if (i !== s.length) return NaN
  return Number.isFinite(ergebnis) ? ergebnis : NaN
}

/** Ergebnistext für ein Maßfeld mit Rechnung („= 3,85“); leer, wenn das Feld nur eine Zahl oder leer ist. Unlesbar → „Nicht lesbar“. */
export function rechnungHinweis(v: string | number | null | undefined): string {
  if (typeof v !== 'string') return ''
  const f = faktor(v)
  if (f === null) return ''
  if (Number.isNaN(f)) return 'Nicht lesbar'
  if (!/[-+*/x×:()]/i.test(v.trim().replace(/^[-+]/, ''))) return ''
  return `= ${String(runde(f, 4)).replace('.', ',')}`
}

/** Menge der Zeile: Produkt der beteiligten Faktoren. Kein Faktor angegeben → 0. Unlesbarer Faktor → NaN. */
export function zeilenMenge(z: Pick<AmZeile, 'anzahl' | 'laenge' | 'hoehe'>): number {
  const f = [faktor(z.anzahl), faktor(z.laenge), faktor(z.hoehe)].filter((x): x is number => x !== null)
  if (f.length === 0) return 0
  if (f.some((x) => Number.isNaN(x))) return NaN
  return runde(f.reduce((p, x) => p * x, 1))
}

// ─── Datum / Kalenderwoche ────────────────────────────────────────────────
const TAGE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa']
/** ISO-Kalenderwoche mit Wochentag und Jahr der Woche: 26.09.2025 → „39.KW-Fr-25“. */
export function kwText(iso: string): string {
  if (!istIso(iso)) return ''
  const d = new Date(iso + 'T12:00:00Z')
  const wt = d.getUTCDay()
  const do_ = new Date(d); do_.setUTCDate(d.getUTCDate() + 4 - (wt || 7)) // Donnerstag derselben ISO-Woche
  const jahr = do_.getUTCFullYear()
  const tagImJahr = Math.round((do_.getTime() - Date.UTC(jahr, 0, 1, 12)) / 86400000) + 1
  const kw = Math.ceil(tagImJahr / 7)
  return `${String(kw).padStart(2, '0')}.KW-${TAGE[wt]}-${String(jahr).slice(2)}`
}
export const datumKurz = (iso: string) => (istIso(iso) ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(2, 4)}` : '')

// ─── Ereignisse eines Bereichs: Reihenfolge und Bezeichnung ───────────────
export interface AmEreignisText extends AmEreignis { nr: number; kuerzel: string; titel: string; kw: string }

/** Ereignisse je Bereich nach Datum nummeriert: Erstaufbau „E“, danach 2., 3. … Teilaufbau; 1., 2. … Teilabbau; Schlussabbau „S“. */
export function ereignisTexte(a: Aufmass): Map<string, AmEreignisText> {
  const aus = new Map<string, AmEreignisText>()
  const reihen = new Map<string, AmEreignis[]>()
  a.ereignisse.forEach((e) => { if (istIso(e.datum)) reihen.set(`${e.bereichId}|${e.art}`, [...(reihen.get(`${e.bereichId}|${e.art}`) ?? []), e]) })
  for (const liste of reihen.values()) {
    // stabil nach Datum; bei gleichem Datum bleibt die Erfassungsreihenfolge
    const sortiert = liste.map((e, i) => ({ e, i })).sort((x, y) => x.e.datum.localeCompare(y.e.datum) || x.i - y.i).map((x) => x.e)
    let nr = 0
    for (const e of sortiert) {
      const schluss = e.art === 'abbau' && !!e.schluss
      if (!schluss) nr++
      const erst = e.art === 'aufbau' && nr === 1
      const kuerzel = erst ? 'E' : schluss ? 'S' : String(nr)
      const titel = erst ? 'Erstaufbau' : schluss ? 'Schlussabbau' : `${nr}. ${e.art === 'aufbau' ? 'Teilaufbau' : 'Teilabbau'}`
      aus.set(e.id, { ...e, nr, kuerzel, titel, kw: kwText(e.datum) })
    }
  }
  return aus
}

// ─── Ergebnis ─────────────────────────────────────────────────────────────
export interface AmZeileErgebnis {
  zeile: AmZeile
  teilabbau: boolean
  /** Menge der Zeile (Teilabbau: herausgenommene Menge) */
  menge: number
  /** bereits abgebaute Menge dieser Zeile zum Stichtag */
  abgebaut: number
  /** noch stehende Menge dieser Zeile zum Stichtag (Teilabbau-Zeilen: 0) */
  stehend: number
  beginn: AmEreignisText | null
  ende: AmEreignisText | null
}
export interface AmMietZeile {
  kennung: string
  bezeichnung: string
  bereichId: string
  quelleZeileId: string
  beginn: string
  beginnKuerzel: string
  ende: string
  /** Kürzel des Abbaus („4“, „S“) oder „A“ für das Abrechnungsende */
  endeKuerzel: string
  vorlaeufig: boolean
  wochen: number
  basismenge: number
  menge: number
}
export interface AmPositionErgebnis {
  position: AmPosition
  einheit: string
  zeilen: AmZeileErgebnis[]
  mietZeilen: AmMietZeile[]
  summeMenge: number
  summeAbgebaut: number
}
export interface AmHinweis { zeileId?: string; positionId?: string; text: string }
export interface AufmassErgebnis {
  abrechnungsende: string | null
  bereiche: { bereich: AmBereich; aufbauten: AmEreignisText[]; abbauten: AmEreignisText[] }[]
  positionen: AmPositionErgebnis[]
  hinweise: AmHinweis[]
}

/** Mietwochen: abgebaut = angefangene Woche zählt (aufrunden); steht noch = nur volle Wochen (abrunden). Ende vor Beginn → 0. */
export function mietWochen(beginn: string, ende: string, vorlaeufig: boolean): number {
  const tage = tageZwischen(beginn, ende) + 1
  if (tage <= 0) return 0
  return vorlaeufig ? Math.floor(tage / 7) : Math.ceil(tage / 7)
}

/** Ordnungszahlen natürlich sortieren: 1.2.10 nach 1.2.9. */
export function vergleicheOz(a: string, b: string): number {
  const x = a.split('.'), y = b.split('.')
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if (x[i] === undefined) return -1
    if (y[i] === undefined) return 1
    const d = Number(x[i]) - Number(y[i])
    if (Number.isFinite(d) && d !== 0) return d
    if (!Number.isFinite(d)) { const s = x[i].localeCompare(y[i], 'de'); if (s !== 0) return s }
  }
  return 0
}

/**
 * Rechnet das ganze Aufmaß zum Abrechnungsende (Stichtag).
 * Ohne Abrechnungsende zählen alle Ereignisse; noch stehende Zeilen bekommen dann keine Miete (und einen Hinweis).
 */
export function berechneAufmass(a: Aufmass, opts: { abrechnungsende?: string | null } = {}): AufmassErgebnis {
  const stichtag = istIso(opts.abrechnungsende) ? opts.abrechnungsende : null
  const hinweise: AmHinweis[] = []
  const texte = ereignisTexte(a)
  const eingetreten = (id?: string | null): AmEreignisText | null => {
    const e = id ? texte.get(id) : undefined
    return e && (!stichtag || e.datum <= stichtag) ? e : null
  }
  const posVon = new Map(a.positionen.map((p) => [p.id, p]))
  const zeileVon = new Map(a.zeilen.map((z) => [z.id, z]))

  // 1. Mengen je Zeile; Teilabbauten je Mutterzeile sammeln
  const menge = new Map<string, number>()
  for (const z of a.zeilen) {
    const m = zeilenMenge(z)
    if (Number.isNaN(m)) { hinweise.push({ zeileId: z.id, text: `${z.kennung}: Ein Maß ist nicht lesbar. Die Zeile wird nicht gerechnet.` }); menge.set(z.id, 0) } else menge.set(z.id, m)
  }
  const teilabbauten = new Map<string, AmZeile[]>()
  for (const z of a.zeilen) {
    if (!z.teilabbauVon) continue
    const mutter = zeileVon.get(z.teilabbauVon)
    if (!mutter || mutter.teilabbauVon) { hinweise.push({ zeileId: z.id, text: `${z.kennung}: Der Teilabbau gehört zu keiner Maßzeile.` }); continue }
    if (!z.abbauEreignisId || !texte.get(z.abbauEreignisId)) hinweise.push({ zeileId: z.id, text: `${z.kennung}: Dem Teilabbau fehlt das Abbau-Ereignis.` })
    teilabbauten.set(mutter.id, [...(teilabbauten.get(mutter.id) ?? []), z])
  }

  // 2. Zeilen je Position
  const zeilenErgebnis = new Map<string, AmZeileErgebnis>()
  for (const z of a.zeilen) {
    if (z.teilabbauVon) continue
    const beginn = eingetreten(z.aufbauEreignisId)
    if (z.aufbauEreignisId && !texte.get(z.aufbauEreignisId)) hinweise.push({ zeileId: z.id, text: `${z.kennung}: Das Aufbau-Ereignis fehlt.` })
    if (z.aufbauEreignisId && texte.get(z.aufbauEreignisId) && !beginn) continue // erst nach dem Abrechnungsende aufgebaut: noch nicht Teil dieser Zusammenstellung
    const ende = eingetreten(z.abbauEreignisId)
    if (beginn && ende && ende.datum < beginn.datum) hinweise.push({ zeileId: z.id, text: `${z.kennung}: Der Abbau liegt vor dem Aufbau.` })
    const m = menge.get(z.id) ?? 0
    const teile = (teilabbauten.get(z.id) ?? []).filter((t) => eingetreten(t.abbauEreignisId))
    const herausgenommen = runde(teile.reduce((s, t) => s + (menge.get(t.id) ?? 0), 0))
    if (Math.abs(herausgenommen) > Math.abs(m) + 1e-6) hinweise.push({ zeileId: z.id, text: `${z.kennung}: Die Teilabbauten sind zusammen größer als die Menge der Zeile.` })
    const rest = runde(m - herausgenommen)
    zeilenErgebnis.set(z.id, { zeile: z, teilabbau: false, menge: m, abgebaut: ende ? rest : 0, stehend: ende ? 0 : rest, beginn, ende })
    for (const t of teile) {
      const tm = menge.get(t.id) ?? 0
      zeilenErgebnis.set(t.id, { zeile: t, teilabbau: true, menge: tm, abgebaut: tm, stehend: 0, beginn, ende: eingetreten(t.abbauEreignisId) })
    }
  }

  // 3. Mietzeilen je Vorhalteposition
  const miete = new Map<string, AmMietZeile[]>()
  let ohneEnde = 0
  for (const z of a.zeilen) {
    const e = zeilenErgebnis.get(z.id)
    if (!e) continue
    const mutter = z.teilabbauVon ? zeileVon.get(z.teilabbauVon)! : z
    const leistung = posVon.get(mutter.positionId)
    if (!leistung?.mietPositionId || !posVon.get(leistung.mietPositionId)) continue
    if (!e.beginn) continue
    const basis = e.teilabbau ? e.menge : runde(e.menge - (teilabbauten.get(z.id) ?? []).filter((t) => eingetreten(t.abbauEreignisId)).reduce((s, t) => s + (menge.get(t.id) ?? 0), 0))
    if (basis === 0) continue
    const gvh = Math.max(0, Math.floor(Number(leistung.grundvorhaltungWochen) || 0))
    const beginn = plusTage(e.beginn.datum, gvh * 7)
    const vorlaeufig = !e.ende
    if (vorlaeufig && !stichtag) { ohneEnde++; continue }
    const ende = e.ende ? e.ende.datum : stichtag!
    const wochen = mietWochen(beginn, ende, vorlaeufig)
    if (wochen <= 0) continue
    miete.set(leistung.mietPositionId, [...(miete.get(leistung.mietPositionId) ?? []), {
      kennung: `${z.kennung}M`, bezeichnung: z.bezeichnung, bereichId: mutter.bereichId, quelleZeileId: z.id,
      beginn, beginnKuerzel: e.beginn.kuerzel, ende, endeKuerzel: e.ende ? e.ende.kuerzel : 'A', vorlaeufig, wochen, basismenge: basis, menge: runde(basis * wochen),
    }])
  }
  if (ohneEnde > 0) hinweise.push({ text: `${ohneEnde} ${ohneEnde === 1 ? 'Zeile steht' : 'Zeilen stehen'} noch und ${ohneEnde === 1 ? 'hat' : 'haben'} ohne Abrechnungsende keine Miete.` })

  // 4. Positionen in LV-Reihenfolge mit Summen
  const leistungZuMiete = new Map<string, AmPosition>()
  for (const p of a.positionen) if (p.art === 'leistung' && p.mietPositionId) leistungZuMiete.set(p.mietPositionId, p)
  const bereichNr = new Map(a.bereiche.map((b) => [b.id, b.nr]))
  const positionen: AmPositionErgebnis[] = [...a.positionen].sort((x, y) => vergleicheOz(x.oz, y.oz)).map((p) => {
    if (p.art === 'miete') {
      const zeilen = miete.get(p.id) ?? []
      const leistung = leistungZuMiete.get(p.id)
      if (!leistung) hinweise.push({ positionId: p.id, text: `Position ${p.oz}: Zur Vorhalteposition gehört keine Leistungsposition.` })
      return { position: p, einheit: `${leistung?.einheit ?? ''}Wo`, zeilen: [], mietZeilen: zeilen, summeMenge: runde(zeilen.reduce((s, z) => s + z.menge, 0)), summeAbgebaut: 0 }
    }
    // Maßzeilen in Erfassungsreihenfolge je Bereich; Teilabbau direkt hinter seiner Maßzeile
    const eigene = a.zeilen.filter((z) => !z.teilabbauVon && z.positionId === p.id && zeilenErgebnis.has(z.id))
      .map((z, i) => ({ z, i })).sort((x, y) => (bereichNr.get(x.z.bereichId) ?? 0) - (bereichNr.get(y.z.bereichId) ?? 0) || x.i - y.i).map((x) => x.z)
    const zeilen: AmZeileErgebnis[] = []
    for (const z of eigene) {
      zeilen.push(zeilenErgebnis.get(z.id)!)
      for (const t of teilabbauten.get(z.id) ?? []) { const te = zeilenErgebnis.get(t.id); if (te) zeilen.push(te) }
    }
    return {
      position: p, einheit: p.einheit ?? '', zeilen, mietZeilen: [],
      summeMenge: runde(zeilen.filter((z) => !z.teilabbau).reduce((s, z) => s + z.menge, 0)),
      summeAbgebaut: runde(zeilen.reduce((s, z) => s + z.abgebaut, 0)),
    }
  })

  const bereiche = [...a.bereiche].sort((x, y) => x.nr - y.nr).map((bereich) => {
    const eigene = [...texte.values()].filter((e) => e.bereichId === bereich.id && (!stichtag || e.datum <= stichtag))
    const ordnung = (x: AmEreignisText, y: AmEreignisText) => x.datum.localeCompare(y.datum) || x.nr - y.nr
    return { bereich, aufbauten: eigene.filter((e) => e.art === 'aufbau').sort(ordnung), abbauten: eigene.filter((e) => e.art === 'abbau').sort(ordnung) }
  })
  return { abrechnungsende: stichtag, bereiche, positionen, hinweise }
}

// ─── Speichern und Bearbeiten (reine Logik für die Erfassung) ────────────
/** Stand je Auftrag (liegt in projects.data.aufmassStand): das Aufmaß und bis wann abgerechnet wird. */
/** Festgehaltener Abrechnungsstand: die bis zum Stichtag aufgelaufene Menge je Position, wie sie abgerechnet wurde. */
export interface AmAbrechnungsStand { id: string; stichtag: string; rechnungNr: string; festgehaltenAm: string; mengen: Record<string, number>; netto: number }
export interface AufmassStand { aufmass: Aufmass; abrechnungsende: string; rechnungNr: string; angebotNr: string; abrechnungen: AmAbrechnungsStand[] }
export const LEERER_STAND: AufmassStand = { aufmass: LEERES_AUFMASS, abrechnungsende: '', rechnungNr: '', angebotNr: '', abrechnungen: [] }

const txt = (v: unknown, max: number) => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '').slice(0, max)
const idVon = (v: unknown) => txt(v, 60).trim()
const fak = (v: unknown): string | null => { const t = txt(v, 60).trim(); return t === '' ? null : t }
const liste = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : [])

/** Gespeicherten Stand lesen: Unbekanntes fällt weg, Verweise auf nicht (mehr) vorhandene Einträge werden gelöst. Nie ein Fehler. */
export function normalisiereStand(roh: unknown): AufmassStand {
  const r = roh && typeof roh === 'object' ? (roh as Record<string, unknown>) : {}
  const a = r.aufmass && typeof r.aufmass === 'object' ? (r.aufmass as Record<string, unknown>) : {}
  const einmal = <T extends { id: string }>(xs: T[]) => { const s = new Set<string>(); return xs.filter((x) => x.id && !s.has(x.id) && !!s.add(x.id)) }
  const bereiche = einmal(liste(a.bereiche).map((b, i) => ({ id: idVon(b.id), nr: Math.max(1, Math.floor(Number(b.nr)) || i + 1), bezeichnung: txt(b.bezeichnung, 120) })))
  const bIds = new Set(bereiche.map((b) => b.id))
  const ereignisse = einmal(liste(a.ereignisse).map((e): AmEreignis => ({ id: idVon(e.id), bereichId: idVon(e.bereichId), art: e.art === 'abbau' ? 'abbau' : 'aufbau', datum: istIso(e.datum) ? e.datum : '', ...(e.art === 'abbau' && e.schluss === true ? { schluss: true } : {}) }))).filter((e) => bIds.has(e.bereichId))
  const eIds = new Set(ereignisse.map((e) => e.id))
  const positionenRoh = einmal(liste(a.positionen).map((p): AmPosition => {
    const art: AmPositionArt = p.art === 'titel' || p.art === 'miete' ? p.art : 'leistung'
    const gvh = Math.max(0, Math.min(520, Math.floor(Number(p.grundvorhaltungWochen)) || 0))
    const ep = typeof p.einheitspreis === 'string' ? Number(p.einheitspreis.replace(',', '.')) : Number(p.einheitspreis)
    const preis = art !== 'titel' && p.einheitspreis !== null && p.einheitspreis !== undefined && p.einheitspreis !== '' && Number.isFinite(ep) && ep >= 0 ? { einheitspreis: runde(ep, 4) } : {}
    const lm = typeof p.lvMenge === 'string' ? Number(p.lvMenge.replace(',', '.')) : Number(p.lvMenge)
    const lvMenge = art !== 'titel' && p.lvMenge !== null && p.lvMenge !== undefined && p.lvMenge !== '' && Number.isFinite(lm) && lm >= 0 ? { lvMenge: runde(lm) } : {}
    return { id: idVon(p.id), oz: txt(p.oz, 30).trim(), art, kurztext: txt(p.kurztext, 200), langtext: txt(p.langtext, 6000), ...(art === 'leistung' ? { einheit: txt(p.einheit, 12).trim(), mietPositionId: idVon(p.mietPositionId) || undefined, grundvorhaltungWochen: gvh } : {}), ...preis, ...lvMenge }
  }))
  const mietIds = new Set(positionenRoh.filter((p) => p.art === 'miete').map((p) => p.id))
  const positionen = positionenRoh.map((p) => (p.mietPositionId && !mietIds.has(p.mietPositionId) ? { ...p, mietPositionId: undefined } : p))
  const leistungIds = new Set(positionen.filter((p) => p.art === 'leistung').map((p) => p.id))
  const zeilenRoh = einmal(liste(a.zeilen).map((z): AmZeile => ({
    id: idVon(z.id), kennung: txt(z.kennung, 30).trim(), positionId: idVon(z.positionId), bereichId: idVon(z.bereichId), bezeichnung: txt(z.bezeichnung, 300),
    anzahl: fak(z.anzahl), laenge: fak(z.laenge), hoehe: fak(z.hoehe),
    aufbauEreignisId: eIds.has(idVon(z.aufbauEreignisId)) ? idVon(z.aufbauEreignisId) : null,
    abbauEreignisId: eIds.has(idVon(z.abbauEreignisId)) ? idVon(z.abbauEreignisId) : null,
    teilabbauVon: idVon(z.teilabbauVon) || null,
    ...(idVon(z.herkunft) ? { herkunft: idVon(z.herkunft) } : {}),
  }))).filter((z) => leistungIds.has(z.positionId) && bIds.has(z.bereichId))
  const mutterIds = new Set(zeilenRoh.filter((z) => !z.teilabbauVon).map((z) => z.id))
  const zeilen = zeilenRoh.filter((z) => !z.teilabbauVon || mutterIds.has(z.teilabbauVon))
  const pIds = new Set(positionen.map((p) => p.id))
  const abrechnungen = einmal(liste(r.abrechnungen).map((x): AmAbrechnungsStand => {
    const roh = x.mengen && typeof x.mengen === 'object' ? (x.mengen as Record<string, unknown>) : {}
    const mengen: Record<string, number> = {}
    for (const [k, v] of Object.entries(roh)) if (pIds.has(k) && typeof v === 'number' && Number.isFinite(v)) mengen[k] = runde(v)
    return { id: idVon(x.id), stichtag: istIso(x.stichtag) ? x.stichtag : '', rechnungNr: txt(x.rechnungNr, 40).trim(), festgehaltenAm: istIso(x.festgehaltenAm) ? x.festgehaltenAm : '', mengen, netto: typeof x.netto === 'number' && Number.isFinite(x.netto) ? runde(x.netto, 2) : 0 }
  })).filter((x) => x.stichtag).sort((x, y) => x.stichtag.localeCompare(y.stichtag) || x.festgehaltenAm.localeCompare(y.festgehaltenAm))
  return { aufmass: { bereiche, ereignisse, positionen, zeilen }, abrechnungsende: istIso(r.abrechnungsende) ? r.abrechnungsende : '', rechnungNr: txt(r.rechnungNr, 40).trim(), angebotNr: txt(r.angebotNr, 40).trim(), abrechnungen }
}

/** Nächste freie Kennung im Bereich: „<Bereichsnummer>-G0010“, in Zehnerschritten weiter (Platz für spätere Einschübe). */
export function naechsteKennung(a: Aufmass, bereichId: string): string {
  const nr = a.bereiche.find((b) => b.id === bereichId)?.nr ?? 0
  const vor = `${nr}-G`
  const hoechste = a.zeilen.reduce((m, z) => { const t = z.kennung.startsWith(vor) ? Number(z.kennung.slice(vor.length)) : NaN; return Number.isFinite(t) && t > m ? t : m }, 0)
  return `${vor}${String(Math.floor(hoechste / 10) * 10 + 10).padStart(4, '0')}`
}

/** Entfernt eine Maßzeile samt ihrer Teilabbau-Zeilen. */
export const ohneZeile = (a: Aufmass, id: string): Aufmass => ({ ...a, zeilen: a.zeilen.filter((z) => z.id !== id && z.teilabbauVon !== id) })
/** Entfernt ein Ereignis; Zeilen, die darauf zeigen, verlieren nur den Verweis (die Maße bleiben). */
export const ohneEreignis = (a: Aufmass, id: string): Aufmass => ({
  ...a, ereignisse: a.ereignisse.filter((e) => e.id !== id),
  zeilen: a.zeilen.map((z) => ({ ...z, aufbauEreignisId: z.aufbauEreignisId === id ? null : z.aufbauEreignisId, abbauEreignisId: z.abbauEreignisId === id ? null : z.abbauEreignisId })),
})
/** Bereich oder Position mit Maßzeilen lassen sich nicht entfernen (erst die Zeilen löschen): liefert dann den Grund. */
export function entfernbar(a: Aufmass, art: 'bereich' | 'position', id: string): string | null {
  const n = a.zeilen.filter((z) => (art === 'bereich' ? z.bereichId : z.positionId) === id).length
  if (n > 0) return `Dazu ${n === 1 ? 'gehört noch 1 Maßzeile' : `gehören noch ${n} Maßzeilen`}. Bitte zuerst die Zeilen löschen.`
  if (art === 'position' && a.positionen.some((p) => p.mietPositionId === id)) return 'Diese Vorhalteposition ist einer Leistung zugeordnet. Bitte dort zuerst die Zuordnung lösen.'
  return null
}
export const ohneBereich = (a: Aufmass, id: string): Aufmass => (entfernbar(a, 'bereich', id) ? a : { ...a, bereiche: a.bereiche.filter((b) => b.id !== id), ereignisse: a.ereignisse.filter((e) => e.bereichId !== id) })
export const ohnePosition = (a: Aufmass, id: string): Aufmass => (entfernbar(a, 'position', id) ? a : { ...a, positionen: a.positionen.filter((p) => p.id !== id) })

// ─── Leistungsstand in Euro und Übergabe an die Rechnung ─────────────────
export interface AmBetragZeile { positionId: string; oz: string; kurztext: string; art: AmPositionArt; menge: number; einheit: string; einheitspreis: number | null; betrag: number | null }
export interface AmLeistungsstand { zeilen: AmBetragZeile[]; netto: number; ohnePreis: string[] }

/** Leistungsstand zum Abrechnungsende: je Position Menge × Einheitspreis (kaufmännisch auf Cent). Positionen ohne Preis werden genannt, nie mit 0 gerechnet. */
export function leistungsstand(e: AufmassErgebnis): AmLeistungsstand {
  const zeilen: AmBetragZeile[] = []
  const ohnePreis: string[] = []
  for (const p of e.positionen) {
    if (p.position.art === 'titel') continue
    const n = p.position.art === 'miete' ? p.mietZeilen.length : p.zeilen.length
    if (n === 0) continue
    const ep = typeof p.position.einheitspreis === 'number' && Number.isFinite(p.position.einheitspreis) ? p.position.einheitspreis : null
    if (ep === null) ohnePreis.push(p.position.oz || p.position.kurztext)
    zeilen.push({ positionId: p.position.id, oz: p.position.oz, kurztext: p.position.kurztext, art: p.position.art, menge: p.summeMenge, einheit: p.einheit, einheitspreis: ep, betrag: ep === null ? null : runde(p.summeMenge * ep, 2) })
  }
  return { zeilen, netto: runde(zeilen.reduce((s, z) => s + (z.betrag ?? 0), 0), 2), ohnePreis }
}

export interface AmRechnungsPosition { bezeichnung: string; menge: number; einheit: string; einzelpreis: number; art: 'geruest' | 'miete' | 'sonstiges' }
/**
 * Rechnungspositionen aus dem Leistungsstand: eine Zeile je LV-Position mit der bis zum Abrechnungsende aufgelaufenen Menge.
 * Übernommen wird nur, was Menge und Preis hat; alles andere steht in „uebersprungen“ (mit Grund), damit nichts stillschweigend fehlt.
 */
export function rechnungsPositionen(e: AufmassErgebnis): { positionen: AmRechnungsPosition[]; uebersprungen: string[]; netto: number } {
  const positionen: AmRechnungsPosition[] = []
  const uebersprungen: string[] = []
  for (const z of leistungsstand(e).zeilen) {
    const name = `${z.oz} ${z.kurztext}`.trim()
    if (z.einheitspreis === null) { uebersprungen.push(`${name}: kein Einheitspreis`); continue }
    if (z.menge === 0) { uebersprungen.push(`${name}: Menge 0`); continue }
    positionen.push({ bezeichnung: name, menge: z.menge, einheit: z.einheit, einzelpreis: z.einheitspreis, art: z.art === 'miete' ? 'miete' : /^m[²2]$/i.test(z.einheit) ? 'geruest' : 'sonstiges' })
  }
  return { positionen, uebersprungen, netto: runde(positionen.reduce((s, p) => s + runde(p.menge * p.einzelpreis, 2), 0), 2) }
}

// ─── Angebot aus dem Leistungsverzeichnis ────────────────────────────────
/** Einheit einer Position: Leistung = ihre Einheit, Vorhaltung = Einheit der zugehörigen Leistung + „Wo“. */
export function positionsEinheit(a: Aufmass, p: AmPosition): string {
  if (p.art === 'leistung') return p.einheit ?? ''
  if (p.art === 'miete') { const l = a.positionen.find((x) => x.art === 'leistung' && x.mietPositionId === p.id); return `${l?.einheit ?? ''}Wo` }
  return ''
}
export interface AmAngebotZeile { art: AmPositionArt; oz: string; kurztext: string; langtext: string; menge: number | null; einheit: string; einheitspreis: number | null; gesamt: number | null }
export interface AmAngebot { zeilen: AmAngebotZeile[]; netto: number; /** Positionen mit Preis, aber ohne LV-Menge: stehen als Einheitspreis im Angebot und zählen nicht in die Summe */ nurEinheitspreis: string[]; /** Positionen ohne Preis */ ohnePreis: string[] }

/** Angebot: je Position LV-Menge × Einheitspreis (auf Cent); Titel als Gliederung. Gerechnet wird nur, was Menge und Preis hat. */
export function angebot(a: Aufmass): AmAngebot {
  const zeilen: AmAngebotZeile[] = []
  const nurEinheitspreis: string[] = [], ohnePreis: string[] = []
  for (const p of [...a.positionen].sort((x, y) => vergleicheOz(x.oz, y.oz))) {
    if (p.art === 'titel') { zeilen.push({ art: 'titel', oz: p.oz, kurztext: p.kurztext, langtext: '', menge: null, einheit: '', einheitspreis: null, gesamt: null }); continue }
    const ep = typeof p.einheitspreis === 'number' && Number.isFinite(p.einheitspreis) ? p.einheitspreis : null
    const menge = typeof p.lvMenge === 'number' && Number.isFinite(p.lvMenge) ? p.lvMenge : null
    if (ep === null) ohnePreis.push(p.oz || p.kurztext)
    else if (menge === null) nurEinheitspreis.push(p.oz || p.kurztext)
    zeilen.push({ art: p.art, oz: p.oz, kurztext: p.kurztext, langtext: p.langtext ?? '', menge, einheit: positionsEinheit(a, p), einheitspreis: ep, gesamt: ep !== null && menge !== null ? runde(menge * ep, 2) : null })
  }
  return { zeilen, netto: runde(zeilen.reduce((s, z) => s + (z.gesamt ?? 0), 0), 2), nurEinheitspreis, ohnePreis }
}

// ─── Abrechnungsstände: was bereits abgerechnet ist und was seither dazukam ─
/** Letzter festgehaltener Stand (nach Stichtag, dann nach Erfassung). */
export const letzterStand = (abrechnungen: AmAbrechnungsStand[]): AmAbrechnungsStand | null => abrechnungen.length ? [...abrechnungen].sort((x, y) => x.stichtag.localeCompare(y.stichtag) || x.festgehaltenAm.localeCompare(y.festgehaltenAm))[abrechnungen.length - 1] : null

/** Hält den Leistungsstand zum Abrechnungsende fest. Liefert den Grund, wenn das nicht geht (kein Stichtag, Stichtag vor dem letzten Stand). */
export function haltStandFest(e: AufmassErgebnis, bisher: AmAbrechnungsStand[], a: { id: string; rechnungNr: string; heute: string }): { ok: true; stand: AmAbrechnungsStand } | { ok: false; grund: string } {
  if (!e.abrechnungsende) return { ok: false, grund: 'Bitte zuerst das Abrechnungsende eintragen.' }
  const letzter = letzterStand(bisher)
  if (letzter && e.abrechnungsende < letzter.stichtag) return { ok: false, grund: `Das Abrechnungsende liegt vor dem letzten festgehaltenen Stand (${datumKurz(letzter.stichtag)}).` }
  const l = leistungsstand(e)
  if (l.zeilen.length === 0) return { ok: false, grund: 'Es gibt noch keine Menge zum Festhalten.' }
  const mengen: Record<string, number> = {}
  for (const z of l.zeilen) mengen[z.positionId] = z.menge
  return { ok: true, stand: { id: a.id, stichtag: e.abrechnungsende, rechnungNr: a.rechnungNr.trim().slice(0, 40), festgehaltenAm: a.heute, mengen, netto: l.netto } }
}

export interface AmZuwachsZeile extends AmBetragZeile { bisher: number; zuwachs: number; /** Zuwachs × Einheitspreis; ohne Preis null */ zuwachsBetrag: number | null }
/** Je Position: bisher abgerechnete Menge (letzter Stand), aufgelaufene Menge und die Differenz. Ohne Stand ist alles Zuwachs. */
export function zuwachs(e: AufmassErgebnis, letzter: AmAbrechnungsStand | null): { zeilen: AmZuwachsZeile[]; netto: number } {
  const zeilen = leistungsstand(e).zeilen.map((z): AmZuwachsZeile => {
    const bisher = letzter?.mengen[z.positionId] ?? 0
    const d = runde(z.menge - bisher)
    return { ...z, bisher, zuwachs: d, zuwachsBetrag: z.einheitspreis === null ? null : runde(d * z.einheitspreis, 2) }
  })
  return { zeilen, netto: runde(zeilen.reduce((s, z) => s + (z.zuwachsBetrag ?? 0), 0), 2) }
}

/** Rechnungspositionen nur für den Zuwachs seit dem letzten Stand (Minderung erscheint als negative Menge und wird genannt). */
export function rechnungsPositionenZuwachs(e: AufmassErgebnis, letzter: AmAbrechnungsStand | null): { positionen: AmRechnungsPosition[]; uebersprungen: string[]; netto: number; minderungen: string[] } {
  const positionen: AmRechnungsPosition[] = []
  const uebersprungen: string[] = [], minderungen: string[] = []
  for (const z of zuwachs(e, letzter).zeilen) {
    const name = `${z.oz} ${z.kurztext}`.trim()
    if (z.zuwachs === 0) continue
    if (z.einheitspreis === null) { uebersprungen.push(`${name}: kein Einheitspreis`); continue }
    if (z.zuwachs < 0) minderungen.push(name)
    positionen.push({ bezeichnung: name, menge: z.zuwachs, einheit: z.einheit, einzelpreis: z.einheitspreis, art: z.art === 'miete' ? 'miete' : /^m[²2]$/i.test(z.einheit) ? 'geruest' : 'sonstiges' })
  }
  return { positionen, uebersprungen, minderungen, netto: runde(positionen.reduce((s, p) => s + runde(p.menge * p.einzelpreis, 2), 0), 2) }
}
