// ============================================================
// SCAFFOLD OS – Bedarfsanalyse und Anforderungsprotokoll an der Anfrage (reine Logik)
// Gespeichert in projects.data.bedarf = { antworten: { <schluessel>: { wert, notiz } }, anforderungen: [ … ] }.
//   Bedarfsanalyse:        feste Fragen, je Frage ja / nein / unklar und eine kurze Notiz
//   Anforderungsprotokoll: was der Kunde wann und worüber verlangt hat; „berücksichtigt“ hakt ab, was im Angebot steht
// Die Fragen sind hersteller- und systemneutral. Es ist eine Gedächtnisstütze ohne Sperre: Sie hindert kein Angebot.
// ============================================================

export const BEDARF_FRAGEN = [
  { key: 'zufahrt', gruppe: 'Baustelle', text: 'Ist die Baustelle mit dem Lkw erreichbar (Zufahrt, Wendemöglichkeit)?' },
  { key: 'untergrund', gruppe: 'Baustelle', text: 'Gibt es eine tragfähige, ebene Aufstellfläche für das Gerüst?' },
  { key: 'oeffentlich', gruppe: 'Baustelle', text: 'Steht das Gerüst auf öffentlichem Grund (Genehmigung, Sperrung, Beschilderung)?' },
  { key: 'nachbar', gruppe: 'Baustelle', text: 'Ist ein Nachbargrundstück betroffen?' },
  { key: 'hindernisse', gruppe: 'Baustelle', text: 'Gibt es Hindernisse (Bäume, Leitungen, Vordächer, Balkone, Anbauten)?' },
  { key: 'bestand', gruppe: 'Baustelle', text: 'Steht schon ein Gerüst, das umgebaut oder zurückgebaut werden muss?' },
  { key: 'schutz', gruppe: 'Ausstattung', text: 'Werden Schutzdach, Netz oder Plane gewünscht?' },
  { key: 'zugang', gruppe: 'Ausstattung', text: 'Werden Treppenturm, Aufstieg oder Materialaufzug gebraucht?' },
  { key: 'lasten', gruppe: 'Ausstattung', text: 'Gibt es besondere Lasten oder Lastklassen (Material auf dem Gerüst)?' },
  { key: 'termin', gruppe: 'Ablauf', text: 'Gibt es einen festen Termin oder eine Abhängigkeit zu anderen Gewerken?' },
  { key: 'standzeit', gruppe: 'Ablauf', text: 'Ist die gewünschte Standzeit bekannt?' },
  { key: 'auflagen', gruppe: 'Ablauf', text: 'Gibt es Auflagen (Denkmalschutz, Lärm-/Arbeitszeiten, Statik des Bauherrn)?' },
  { key: 'ansprechpartner', gruppe: 'Ablauf', text: 'Ist ein Ansprechpartner vor Ort mit Telefonnummer bekannt?' },
] as const

export type BedarfKey = (typeof BEDARF_FRAGEN)[number]['key']
export type BedarfWert = 'ja' | 'nein' | 'unklar'
export interface BedarfAntwort { wert: BedarfWert; notiz: string }

export const QUELLEN = ['telefon', 'mail', 'vor_ort', 'sonstiges'] as const
export type AnforderungQuelle = (typeof QUELLEN)[number]
export const QUELLE_LABEL: Record<AnforderungQuelle, string> = { telefon: 'Telefon', mail: 'E-Mail', vor_ort: 'Vor Ort', sonstiges: 'Sonstiges' }

export interface Anforderung { id: string; datum: string; quelle: AnforderungQuelle; text: string; beruecksichtigt: boolean }
export interface Bedarf { antworten: Partial<Record<BedarfKey, BedarfAntwort>>; anforderungen: Anforderung[] }

export const NOTIZ_MAX = 300
export const ANFORDERUNG_MAX = 1000
export const ANFORDERUNGEN_MAX = 200
export const LEERER_BEDARF = (): Bedarf => ({ antworten: {}, anforderungen: [] })

const ISO = /^\d{4}-\d{2}-\d{2}$/
const SCHLUESSEL = BEDARF_FRAGEN.map((f) => f.key) as readonly string[]
const WERTE: readonly string[] = ['ja', 'nein', 'unklar']

/** Säubert einen Bedarf: unbekannte Fragen und Werte fallen weg, Texte werden gekürzt, ungültige Anforderungen verworfen. Doppelte IDs werden ersetzt. */
export function bereinigeBedarf(roh: unknown): Bedarf {
  const o = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  const antworten: Bedarf['antworten'] = {}
  const a = o.antworten && typeof o.antworten === 'object' ? (o.antworten as Record<string, unknown>) : {}
  for (const k of Object.keys(a)) {
    if (!SCHLUESSEL.includes(k)) continue
    const e = a[k] as { wert?: unknown; notiz?: unknown } | null
    if (!e || typeof e !== 'object' || typeof e.wert !== 'string' || !WERTE.includes(e.wert)) continue
    antworten[k as BedarfKey] = { wert: e.wert as BedarfWert, notiz: typeof e.notiz === 'string' ? e.notiz.trim().slice(0, NOTIZ_MAX) : '' }
  }
  const anforderungen: Anforderung[] = []
  const ids = new Set<string>()
  const liste = Array.isArray(o.anforderungen) ? o.anforderungen : []
  for (const x of liste.slice(0, ANFORDERUNGEN_MAX)) {
    const r = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
    const text = typeof r.text === 'string' ? r.text.trim().slice(0, ANFORDERUNG_MAX) : ''
    if (!text) continue
    const quelle = QUELLEN.includes(r.quelle as AnforderungQuelle) ? (r.quelle as AnforderungQuelle) : 'sonstiges'
    const datum = typeof r.datum === 'string' && ISO.test(r.datum) ? r.datum : ''
    let id = typeof r.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(r.id) ? r.id : ''
    if (!id || ids.has(id)) id = `a${anforderungen.length + 1}-${Math.abs(hash(text + datum)).toString(36)}`
    while (ids.has(id)) id += 'x'
    ids.add(id)
    anforderungen.push({ id, datum, quelle, text, beruecksichtigt: r.beruecksichtigt === true })
  }
  return { antworten, anforderungen }
}

function hash(s: string): number { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h }

export function bedarfAusData(data: unknown): Bedarf {
  return bereinigeBedarf((data as { bedarf?: unknown } | null | undefined)?.bedarf)
}

export interface BedarfStand {
  beantwortet: number
  gesamt: number
  unklar: number
  offeneAnforderungen: number
  anforderungen: number
  text: string
}

export function bedarfStand(b: Bedarf): BedarfStand {
  const gesamt = BEDARF_FRAGEN.length
  const werte = Object.values(b.antworten)
  const beantwortet = werte.filter((w) => w && (w.wert === 'ja' || w.wert === 'nein')).length
  const unklar = werte.filter((w) => w?.wert === 'unklar').length
  const offene = b.anforderungen.filter((x) => !x.beruecksichtigt).length
  const teile = [`${beantwortet} von ${gesamt} Fragen beantwortet`]
  if (unklar > 0) teile.push(`${unklar} unklar`)
  if (b.anforderungen.length > 0) teile.push(offene === 0 ? 'alle Anforderungen berücksichtigt' : `${offene} Anforderung${offene === 1 ? '' : 'en'} noch nicht berücksichtigt`)
  return { beantwortet, gesamt, unklar, offeneAnforderungen: offene, anforderungen: b.anforderungen.length, text: teile.join(' · ') }
}

/** Neue Anforderung anhängen; leerer Text wird abgelehnt */
export function fuegeAnforderungHinzu(b: Bedarf, eintrag: { datum: string; quelle: AnforderungQuelle; text: string }, id: string): { ok: true; bedarf: Bedarf } | { ok: false; fehler: string } {
  const text = eintrag.text.trim()
  if (!text) return { ok: false, fehler: 'Bitte die Anforderung eintragen.' }
  if (text.length > ANFORDERUNG_MAX) return { ok: false, fehler: `Die Anforderung darf höchstens ${ANFORDERUNG_MAX} Zeichen haben.` }
  if (b.anforderungen.length >= ANFORDERUNGEN_MAX) return { ok: false, fehler: `Es sind höchstens ${ANFORDERUNGEN_MAX} Anforderungen möglich.` }
  if (!ISO.test(eintrag.datum)) return { ok: false, fehler: 'Bitte ein gültiges Datum angeben.' }
  return { ok: true, bedarf: { ...b, anforderungen: [...b.anforderungen, { id, datum: eintrag.datum, quelle: eintrag.quelle, text, beruecksichtigt: false }] } }
}

/** Anforderungen nach Datum, neueste zuerst; offene vor berücksichtigten */
export function sortiereAnforderungen(l: Anforderung[]): Anforderung[] {
  return [...l].sort((a, b) => Number(a.beruecksichtigt) - Number(b.beruecksichtigt) || b.datum.localeCompare(a.datum))
}

/** Text für Angebot oder Mail: offene Anforderungen als Liste (leer, wenn nichts offen ist) */
export function offeneAnforderungenText(b: Bedarf): string {
  return sortiereAnforderungen(b.anforderungen.filter((x) => !x.beruecksichtigt)).map((x) => `- ${x.text}`).join('\n')
}
