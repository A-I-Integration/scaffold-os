// ============================================================
// SCAFFOLD OS – Herstellerangebot einlesen (reine Logik, keine KI)
//
// Eingabe sind die Textzeilen der PDF mit ihrer Lage (holePdfZeilen im Browser). Gelesen wird nur, was wörtlich dort steht:
// Positionsnummer, Materialnummer, Bezeichnung, Menge, Einheit, Listenpreis, Rabatt (unser Einkaufsrabatt) und Betrag, dazu
// Nebenkosten wie Fracht unter dem Nettobetrag. Kopfdaten (Anschrift, Ansprechpartner, Belegnummer, Bedingungen) werden nicht gelesen.
// Jede Rechnung wird gegengeprüft (Menge × Listenpreis × (1 − Rabatt) = Betrag; Summe der Beträge = Nettobetrag, Endbetrag).
// Was nicht stimmt, wird als Warnung gemeldet und nicht stillschweigend übernommen.
// ============================================================

import { deZahl, type PdfZeile } from '@/lib/fremdangebot-lesen'
import { preisMitNachlass, type VerkaufPosition } from '@/lib/materialverkauf'

export interface HerstellerUnterposition { pos: string; materialnr: string; bezeichnung: string; menge: number; einheit: string; zusatz: string[] }
export interface HerstellerPosition {
  /** Zusatzzeilen unter dem Artikel (EAN, Stat. Warennummer, Förderhinweis …) wörtlich wie im Herstellerangebot */
  zusatz: string[]
  /** Unterpositionen (Layher: „Unterposition … gehört zu dieser Position“), ohne eigenen Preis; der Preis steht an der Hauptposition */
  unterpositionen: HerstellerUnterposition[]
  pos: string
  materialnr: string
  bezeichnung: string
  menge: number
  einheit: string
  /** Listenpreis je Einheit (€) laut Angebot */
  listenpreis: number | null
  /** Rabatt in %, den wir als Einkäufer bekommen (Einkaufsrabatt, nicht der Nachlass an den Kunden) */
  rabatt: number | null
  /** Betrag der Position nach Rabatt (€) = unser Einkaufsbetrag */
  betrag: number
}
export interface HerstellerNebenkosten { bezeichnung: string; betrag: number }
export interface HerstellerLeseErgebnis {
  positionen: HerstellerPosition[]
  nebenkosten: HerstellerNebenkosten[]
  nettoLaut: number | null
  endLaut: number | null
  /** Lieferzeit laut Angebot, Kürzel ausgeschrieben („ca. 5 Arbeitstage, nach Auftragseingang“) */
  lieferzeit: string | null
  /** Hinweise zur Lieferung, die an den Kunden weitergegeben werden (z. B. Entladung), wörtlich aus dem Angebot */
  hinweise: string[]
  warnungen: string[]
}

/** Layher-Kürzel laut Legende im Angebot: AT = Arbeitstage, AE = Auftragseingang. */
export const lieferzeitLesbar = (t: string) => t.replace(/\bnach AE\b/g, 'nach Auftragseingang').replace(/\bAT\b/g, 'Arbeitstage').replace(/\s+/g, ' ').trim()

const PREIS = /^-?\d{1,3}(?:\.\d{3})*,\d{2}$/
const PROZENT = /^-?\d+(?:,\d+)?\s*%$/
const roh = (z: PdfZeile) => verbinde(z.zellen.map((c) => c.s))
const cent = (n: number) => Math.round(n * 100 + 1e-9)

const UMLAUT = /^[äöüßÄÖÜ]$/
/** pdf.js zerlegt Wörter an Umlauten in mehrere Teile ohne Leerraum-Information: einzelne Umlaut-Teile werden nahtlos angefügt. */
function verbinde(teile: string[]): string {
  let out = ''
  teile.forEach((t, i) => {
    const s = t.trim()
    if (!s) return
    const klebt = i > 0 && (UMLAUT.test(s) || UMLAUT.test(teile[i - 1].trim()))
    out += (out && !klebt ? ' ' : '') + s
  })
  return out.replace(/\s+/g, ' ').trim()
}

const EINHEITEN: Record<string, string> = { ST: 'Stk.', STK: 'Stk.', M: 'm', KG: 'kg', M2: 'm²' }
export const einheitNormal = (e: string) => EINHEITEN[e.trim().toUpperCase()] ?? (e.trim() || 'Stk.')

const istSeitenrand = (t: string) => /^Seite\s+\d+/i.test(t) || /^Belegnr\./i.test(t)

export function leseHerstellerangebot(seiten: PdfZeile[][]): HerstellerLeseErgebnis {
  const e: HerstellerLeseErgebnis = { positionen: [], nebenkosten: [], nettoLaut: null, endLaut: null, lieferzeit: null, hinweise: [], warnungen: [] }
  const zeilen = seiten.flat().map((z) => ({ ...z, t: roh(z) }))
  // Lieferzeit (Kopf des Angebots) und der Hinweis zur Entladung: unabhängig von der Positionstabelle lesen
  const lz = zeilen.find((z) => /^Lieferzeit\s+\S/i.test(z.t))
  if (lz) e.lieferzeit = lieferzeitLesbar(lz.t.replace(/^Lieferzeit\s*/i, '')) || null
  for (const z of zeilen) if (/Entladen|Entladung/i.test(z.t) && /Warenempf/i.test(z.t) && !e.hinweise.includes(z.t)) e.hinweise.push(z.t)
  // Spalten aus der Kopfzeile (Pos | Materialnummer / Bezeichnung | Menge | Preis … Betrag …)
  const kopf = zeilen.find((z) => /Materialnummer/i.test(z.t) && /Menge/.test(z.t))
  if (!kopf) { e.warnungen.push('In dieser PDF wurde keine Positionstabelle mit „Materialnummer“ und „Menge“ gefunden. Bitte die Positionen von Hand eintragen.'); return e }
  const xv = (re: RegExp) => kopf.zellen.find((c) => re.test(c.s))?.x
  const posX = xv(/^Pos/), textX = xv(/^Materialnummer/), mengeX = xv(/^Menge/)
  if (posX === undefined || textX === undefined || mengeX === undefined) { e.warnungen.push('Die Spalten der Positionstabelle konnten nicht erkannt werden.'); return e }

  type UnterOffen = { pos: string; materialnr: string; teile: string[]; menge: number; einheit: string; zusatz: string[] }
  type Offen = { pos: string; materialnr: string; teile: string[]; menge: number; einheit: string; listen: number | null; rabatt: number | null; betrag: number; zusatz: string[]; unter: UnterOffen[]; bis: number | null }
  let cur: Offen | null = null
  let curSub: UnterOffen | null = null
  let beschreibung = false
  const subFertig = () => { if (cur && curSub) cur.unter.push(curSub); curSub = null }
  const fertig = () => {
    subFertig()
    if (!cur) return
    const c = cur
    e.positionen.push({
      pos: c.pos, materialnr: c.materialnr, bezeichnung: verbinde(c.teile), menge: c.menge, einheit: c.einheit, listenpreis: c.listen, rabatt: c.rabatt, betrag: c.betrag, zusatz: c.zusatz,
      unterpositionen: c.unter.map((u) => ({ pos: u.pos, materialnr: u.materialnr, bezeichnung: verbinde(u.teile), menge: u.menge, einheit: u.einheit, zusatz: u.zusatz })),
    })
    cur = null
  }
  // Zusatzzeilen unter einem Artikel, die im Herstellerangebot stehen und wörtlich übernommen werden
  const ZUSATZ = /^(EAN\b|Stat\.\s*Warennummer|Zolltarif|Beitragsabh|\d+\s*%\s*der Anschaffungskosten|Gesamtst)/i
  let ende = false
  for (const z of zeilen) {
    if (z === kopf || ende) continue
    const t = z.t
    if (!t || istSeitenrand(t)) continue
    // Fußbereich: Nettobetrag, Nebenkosten, Steuer, Endbetrag
    if (/^Nettobetrag/i.test(t)) { fertig(); const p = z.zellen.filter((c) => PREIS.test(c.s.trim())).pop(); e.nettoLaut = p ? deZahl(p.s.trim()) : null; ende = true; continue }
    // Zeile mit Positionsnummer und Materialnummer
    const posZelle = z.zellen.find((c) => c.x < textX - 10 && /^\d+$/.test(c.s.trim()))
    const textZelle = z.zellen.find((c) => Math.abs(c.x - textX) <= 4 && /^\d{5,}\b/.test(c.s.trim()))
    if (posZelle && textZelle) {
      const erste = verbinde(z.zellen.filter((c) => c.x >= textX - 4 && c.x < mengeX - 15).map((c) => c.s))
      const m = erste.match(/^(\d{5,})\s*(.*)$/)!
      const mengeTeile = z.zellen.filter((c) => c.x >= mengeX - 15 && c.x < mengeX + 55 && !PREIS.test(c.s.trim())).map((c) => c.s.trim()).join(' ')
      const mm = mengeTeile.match(/^(\d+(?:\.\d{3})*(?:,\d+)?)\s*([A-Za-z.²³]+)?$/)
      const preise = z.zellen.filter((c) => c.x > mengeX + 20 && PREIS.test(c.s.trim())).sort((a, b) => a.x - b.x)
      // Ohne Preis: Unterposition der Hauptposition davor (Layher: „Unterposition … gehört zu dieser Position“)
      if (mm && preise.length === 0 && cur) {
        subFertig()
        curSub = { pos: posZelle.s.trim(), materialnr: m[1], teile: m[2] ? [m[2]] : [], menge: deZahl(mm[1]), einheit: einheitNormal(mm[2] ?? ''), zusatz: [] }
        beschreibung = true
        continue
      }
      fertig()
      if (!mm || preise.length === 0) { e.warnungen.push(`Position ${posZelle.s.trim()} (${m[1]}): Menge oder Preis nicht lesbar, bitte von Hand eintragen.`); cur = null; beschreibung = false; continue }
      const neu: Offen = {
        pos: posZelle.s.trim(), materialnr: m[1], teile: m[2] ? [m[2]] : [], menge: deZahl(mm[1]), einheit: einheitNormal(mm[2] ?? ''),
        listen: preise.length >= 2 ? deZahl(preise[0].s.trim()) : null, rabatt: null, betrag: deZahl(preise[preise.length - 1].s.trim()), zusatz: [], unter: [], bis: null,
      }
      cur = neu
      if (preise.length === 1) e.warnungen.push(`Position ${neu.pos} (${m[1]}): Es steht nur ein Preis im Angebot, der Listenpreis fehlt. Bitte von Hand ergänzen.`)
      // weitere Textteile der Zeile (Bezeichnung in eigenen Zellen)
      beschreibung = true
      continue
    }
    if (!cur) continue
    // „Unterposition 000020 bis 000130 gehört zu dieser Position“: Hauptposition endet nach der letzten Unterposition
    const bisM = t.match(/^Unterposition\s+(\d+)\s+bis\s+(\d+)/i)
    if (bisM) { cur.bis = Number(bisM[2]); beschreibung = false; continue }
    const links = z.zellen.filter((c) => c.x >= textX - 4 && c.x < mengeX - 10)
    const linksText = verbinde(links.map((c) => c.s))
    // Zusatzzeilen (EAN, Warennummer, Förderhinweis …) gehören zur Unterposition, sonst zur Hauptposition
    if (links.length && Math.abs(links[0].x - textX) <= 4 && ZUSATZ.test(linksText)) {
      const ziel = curSub ?? cur
      if (!ziel.zusatz.includes(linksText)) ziel.zusatz.push(linksText)
      // Rabatt steht in derselben Zeile rechts neben der EAN
      const pz = z.zellen.find((c) => PROZENT.test(c.s.trim()))
      if (pz && z.zellen.some((c) => /^Rabatt$/i.test(c.s.trim())) && !curSub) cur.rabatt = Math.abs(deZahl(pz.s.trim().replace(/\s*%$/, '')))
      beschreibung = false
      continue
    }
    // Rabatt (Einkaufsrabatt), steht neben „Rabatt“ in der Zeile unter der Position
    if (z.zellen.some((c) => /^Rabatt$/i.test(c.s.trim()))) {
      const pz = z.zellen.find((c) => PROZENT.test(c.s.trim()))
      if (pz && !curSub) cur.rabatt = Math.abs(deZahl(pz.s.trim().replace(/\s*%$/, '')))
      beschreibung = false
      continue
    }
    if (/^(Lieferzeit)/i.test(t)) { beschreibung = false; continue }
    // Zweite Zeile der Förderhinweise („50 % der Anschaffungskosten bis max. …“) ist oben schon als Zusatzzeile erfasst
    // Fortsetzungszeilen der Bezeichnung (gleiche Spalte, keine Zahlen in den Spalten rechts)
    const rechts = z.zellen.some((c) => c.x >= mengeX - 15)
    if (beschreibung && links.length && !rechts && Math.abs(z.zellen[0].x - textX) <= 4) (curSub ?? cur).teile.push(linksText)
  }
  fertig()

  // Zeilen nach dem Nettobetrag: Nebenkosten und Endbetrag
  const i0 = zeilen.findIndex((z) => /^Nettobetrag/i.test(z.t))
  let ust: number | null = null
  if (i0 >= 0) {
    for (const z of zeilen.slice(i0 + 1)) {
      const t = z.t
      if (/^Endbetrag/i.test(t)) { const p = z.zellen.filter((c) => PREIS.test(c.s.trim())).pop(); e.endLaut = p ? deZahl(p.s.trim()) : null; break }
      if (/^USt\.?/i.test(t)) { const u = z.zellen.filter((c) => PREIS.test(c.s.trim())).pop(); if (u) ust = deZahl(u.s.trim()); continue }
      if (/%/.test(t)) continue
      const name = z.zellen[0]?.s.trim()
      const p = z.zellen.filter((c) => PREIS.test(c.s.trim())).pop()
      if (name && p && z.zellen[0].x <= posX + 10 && !PREIS.test(name)) e.nebenkosten.push({ bezeichnung: name.replace(/\s*(abs\.|:)\s*$/i, '').trim(), betrag: deZahl(p.s.trim()) })
    }
  }

  // Gegenprüfungen
  if (e.positionen.length === 0) e.warnungen.push('Es wurden keine Positionen erkannt. Bitte von Hand eintragen.')
  for (const p of e.positionen) {
    if (p.listenpreis !== null) {
      const soll = Math.round(p.menge * p.listenpreis * (1 - (p.rabatt ?? 0) / 100) * 100 + 1e-9)
      if (Math.abs(soll - cent(p.betrag)) > Math.max(2, Math.ceil(p.menge))) e.warnungen.push(`Position ${p.pos} (${p.materialnr}): Menge × Listenpreis${p.rabatt ? ' abzüglich Rabatt' : ''} ergibt nicht den Betrag der Position. Bitte Preise prüfen (z. B. Preis je 100 Stück).`)
    }
  }
  const summe = e.positionen.reduce((s, p) => s + cent(p.betrag), 0)
  if (e.nettoLaut !== null && e.positionen.length > 0 && Math.abs(summe - cent(e.nettoLaut)) > 1) e.warnungen.push('Die Summe der gelesenen Positionen stimmt nicht mit dem Nettobetrag der PDF überein. Es fehlt vermutlich eine Position oder ein Wert wurde falsch gelesen.')
  if (e.nettoLaut === null && e.positionen.length > 0) e.warnungen.push('Der Nettobetrag der PDF wurde nicht gefunden, die Summe konnte nicht gegengeprüft werden.')
  if (e.endLaut !== null && e.nettoLaut !== null && ust !== null) {
    const nk = e.nebenkosten.reduce((x, n) => x + cent(n.betrag), 0)
    if (Math.abs(cent(e.nettoLaut) + nk + cent(ust) - cent(e.endLaut)) > 1) e.warnungen.push('Nettobetrag, Nebenkosten, Steuer und Endbetrag der PDF passen nicht zusammen, bitte die Nebenkosten prüfen.')
  }
  return e
}

/**
 * Gelesene Positionen als Verkaufspositionen ohne Lager. Einzelpreis = Listenpreis abzüglich Nachlass an den Kunden
 * (Nachlass je Position aus `nachlassJe`, sonst der allgemeine). Nebenkosten (Fracht) werden unverändert als eigene Position übernommen.
 * Der Einkaufsbetrag wird nur intern für die Marge mitgeführt.
 */
export function zuVerkaufsPositionen(e: HerstellerLeseErgebnis, nachlass: number, mitNebenkosten = true): VerkaufPosition[] {
  const pos: VerkaufPosition[] = e.positionen.map((p) => {
    const lp = p.listenpreis ?? (p.menge > 0 ? Math.round((p.betrag / p.menge) * 100) / 100 : 0)
    return {
      inventory_id: '', ohne_lager: true, ...(/^\d+(?:\.\d+){0,3}$/.test(p.pos) ? { hersteller_pos: p.pos } : {}), sku: p.materialnr, bezeichnung: p.bezeichnung, ...(p.zusatz.length ? { beschreibung: p.zusatz.join('\n') } : {}),
      ...(p.unterpositionen.length ? { unterpositionen: p.unterpositionen.map((u) => ({ pos: u.pos, sku: u.materialnr, bezeichnung: u.bezeichnung, einheit: u.einheit, menge: u.menge, ...(u.zusatz.length ? { beschreibung: u.zusatz.join('\n') } : {}) })) } : {}), einheit: p.einheit, menge: p.menge,
      listenpreis: lp, nachlass, einzelpreis: preisMitNachlass(lp, nachlass), ek_betrag: p.betrag,
    }
  })
  if (mitNebenkosten) for (const n of e.nebenkosten) pos.push({ inventory_id: '', ohne_lager: true, sku: '', bezeichnung: n.bezeichnung, einheit: 'psch.', menge: 1, einzelpreis: n.betrag, ek_betrag: n.betrag })
  return pos
}
