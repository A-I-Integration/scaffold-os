// ============================================================
// SCAFFOLD OS – Leistungsverzeichnis (LV) einlesen
//
// Liest aus dem TEXT eines LV (PDF-Text, OCR, GAEB, Excel) nur Angaben, die dort
// ausdrücklich stehen. Jeder Wert hat eine Fundstelle mit dem Originalsatz.
// Steht ein Wert mehrfach mit unterschiedlichen Zahlen im LV, wird er NICHT
// übernommen (uneindeutig) – der Nutzer entscheidet. Nichts wird geraten.
// Abgeleitete Werte (Länge = Fläche ÷ Höhe) sind getrennt markiert und nie vorausgewählt.
// ============================================================

export interface LbTextBlock { text: string; fundstelle: string }

export type LbFeld = 'laenge' | 'breite' | 'hoehe' | 'traufhoehe' | 'dachform' | 'lastklasse' | 'breitenklasse'

export interface LbFund {
  feld: LbFeld
  label: string
  /** Wert, wie er ins Aufmaß geschrieben wird (Zahl oder Text) */
  wert: number | string
  /** Anzeigetext, z. B. „12,5 m“ */
  anzeige: string
  fundstelle: string
  /** Originalausschnitt aus dem LV */
  zitat: string
  /** true = aus anderen Angaben gerechnet, nicht wörtlich im LV */
  abgeleitet?: boolean
}

export interface LbUneindeutig { label: string; werte: string[] }

export interface LbPosition {
  nr: string; text: string; menge: number; einheit: string; fundstelle: string
  /** Einheitspreis netto, nur wenn er im LV ausdrücklich steht (und bei Text-Quellen durch Menge × EP = GP bestätigt ist) */
  einzelpreis?: number | null
  /** Nur bei fremdsprachigem LV: Titel im Original, Abschnitt, ob ins Deutsche übersetzt und ob die Übersetzung geprüft werden soll */
  textOriginal?: string
  abschnitt?: string
  uebersetzt?: boolean
  pruefen?: boolean
}

export interface LbErgebnis {
  funde: LbFund[]
  uneindeutig: LbUneindeutig[]
  nichtGefunden: string[]
  positionen: LbPosition[]
}

const zahl = (s: string): number => {
  const t = s.trim()
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) return parseFloat(t.replace(/\./g, '').replace(',', '.'))
  return parseFloat(t.replace(',', '.'))
}
/** Preis in deutscher Schreibweise („1.234,56“, „97,80“). */
const PREIS = '(\\d{1,3}(?:\\.\\d{3})*,\\d{2}|\\d+,\\d{2})'
const preisZahl = (t: string): number => parseFloat(t.replace(/\./g, '').replace(',', '.'))
const runde2 = (n: number) => Math.round(n * 100) / 100

/**
 * Preise hinter Menge und Einheit einer LV-Zeile. Nichts wird geraten:
 *  – zwei Preise (EP, GP): gelten nur, wenn Menge × EP ≈ GP (in beiden Spaltenfolgen geprüft);
 *  – ein Preis: nur, wenn „EP“ oder „Einheitspreis“ in der Zeile steht;
 *  – sonst: kein Preis (die Position bleibt ohne Preis).
 */
export function preisAusZeilenRest(rest: string, menge: number, zeile: string): number | null {
  const re = new RegExp(`${PREIS}\\s*(?:€|EUR)?`, 'g')
  const zahlen: number[] = []
  let m: RegExpExecArray | null
  while ((m = re.exec(rest)) && zahlen.length < 2) zahlen.push(preisZahl(m[1]))
  if (zahlen.length === 2) {
    const [a, b] = zahlen
    const passt = (ep: number, gp: number) => ep > 0 && Math.abs(menge * ep - gp) <= Math.max(0.05, gp * 0.002)
    if (passt(a, b)) return runde2(a)
    if (passt(b, a)) return runde2(b)
    return null
  }
  if (zahlen.length === 1 && /\b(?:EP|Einheitspreis)\b/i.test(zeile) && zahlen[0] > 0) return runde2(zahlen[0])
  return null
}

const de = (n: number): string => n.toLocaleString('de-DE', { maximumFractionDigits: 2 })
const GERUEST = /ger(?:ü|ue)st|einr(?:ü|ue)st|fassade/i

function zitatAus(text: string, index: number, laenge: number): string {
  const von = Math.max(0, index - 40)
  const bis = Math.min(text.length, index + laenge + 40)
  return (von > 0 ? '…' : '') + text.slice(von, bis).replace(/\s+/g, ' ').trim() + (bis < text.length ? '…' : '')
}

interface Treffer { wert: number | string; roh: string; fundstelle: string; zitat: string }

function sammle(blocks: LbTextBlock[], re: RegExp, wert: (m: RegExpExecArray) => number | string | null, kontext?: RegExp): Treffer[] {
  const out: Treffer[] = []
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g')
  for (const b of blocks) {
    g.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = g.exec(b.text))) {
      if (m[0].length === 0) { g.lastIndex++; continue }
      const w = wert(m)
      if (w === null || (typeof w === 'number' && !(w > 0))) continue
      const zitat = zitatAus(b.text, m.index, m[0].length)
      if (kontext && !kontext.test(zitat)) continue
      out.push({ wert: w, roh: m[0], fundstelle: b.fundstelle, zitat })
    }
  }
  return out
}

/** Einheitlicher Wert → Fund; mehrere verschiedene Werte → uneindeutig; keiner → nichtGefunden. */
function entscheide(
  r: LbErgebnis, feld: LbFeld, label: string, treffer: Treffer[], anzeige: (w: number | string) => string,
): void {
  if (treffer.length === 0) { r.nichtGefunden.push(label); return }
  const verschieden = Array.from(new Set(treffer.map((t) => String(t.wert))))
  if (verschieden.length > 1) {
    r.uneindeutig.push({ label, werte: verschieden.map((v) => anzeige(typeof treffer[0].wert === 'number' ? Number(v) : v)) })
    return
  }
  const t = treffer[0]
  r.funde.push({ feld, label, wert: t.wert, anzeige: anzeige(t.wert), fundstelle: t.fundstelle, zitat: t.zitat })
}

const M = '(\\d{1,3}(?:[.,]\\d{1,2})?)\\s*m(?![²2a-zäöü])'

/** Positionen, die schon strukturiert vorliegen (GAEB-XML): Einheitspreis steht dort im Element <UP>. */
export interface LbGaebPosition { oz: string; menge: number; einheit: string; text: string; lvPreis: number | null }

export function leseLb(blocks: LbTextBlock[], optionen?: { gaebPositionen?: LbGaebPosition[]; dateiname?: string }): LbErgebnis {
  const r: LbErgebnis = { funde: [], uneindeutig: [], nichtGefunden: [], positionen: [] }
  const meter = (w: number | string) => `${de(Number(w))} m`

  // Lastklasse 1–6
  entscheide(r, 'lastklasse', 'Lastklasse',
    sammle(blocks, /Lastklasse\s*(?:[:=]|nach\s+DIN[^\d]{0,15})?\s*(\d)\b/i, (m) => { const n = Number(m[1]); return n >= 1 && n <= 6 ? n : null }),
    (w) => `Klasse ${w}`)

  // Breitenklasse W06 … W24
  entscheide(r, 'breitenklasse', 'Breitenklasse',
    sammle(blocks, /Breitenklasse\s*[:=]?\s*S?(W\s?\d{2})\b/i, (m) => m[1].replace(/\s/g, '').toUpperCase()),
    (w) => String(w))

  // Gerüsthöhe: nur mit Stichwort davor
  entscheide(r, 'hoehe', 'Höhe (Gerüst/Gebäude)',
    sammle(blocks, new RegExp(`(?:Ger(?:ü|ue)sth(?:ö|oe)he|Arbeitsh(?:ö|oe)he|Standh(?:ö|oe)he|Gesamth(?:ö|oe)he|Geb(?:ä|ae)udeh(?:ö|oe)he|Firsth(?:ö|oe)he)[^\\d\\n]{0,20}${M}`, 'i'), (m) => zahl(m[1])),
    meter)

  entscheide(r, 'traufhoehe', 'Traufhöhe',
    sammle(blocks, new RegExp(`Traufh(?:ö|oe)he[^\\d\\n]{0,20}${M}`, 'i'), (m) => zahl(m[1])),
    meter)

  // Länge: nur mit Stichwort (Fassadenlänge, Gerüstlänge, Gebäudelänge) – „Länge“ allein ist zu unscharf
  entscheide(r, 'laenge', 'Länge (Fassade/Gerüst)',
    sammle(blocks, new RegExp(`(?:Fassadenl(?:ä|ae)nge|Ger(?:ü|ue)stl(?:ä|ae)nge|Geb(?:ä|ae)udel(?:ä|ae)nge)[^\\d\\n]{0,20}${M}`, 'i'), (m) => zahl(m[1])),
    meter)

  entscheide(r, 'breite', 'Breite/Tiefe des Gebäudes',
    sammle(blocks, new RegExp(`(?:Geb(?:ä|ae)udebreite|Geb(?:ä|ae)udetiefe)[^\\d\\n]{0,20}${M}`, 'i'), (m) => zahl(m[1])),
    meter)

  // Hausmaß „12,00 x 9,50 m“ nur mit Stichwort
  const hm = sammle(blocks, /(?:Hausma(?:ß|ss)|Au(?:ß|ss)enma(?:ß|ss)|Geb(?:ä|ae)udema(?:ß|ss)|Geb(?:ä|ae)udeabmessung)[^\d\n]{0,25}(\d{1,3}[.,]\d{1,2})\s*m?\s*[×x]\s*(\d{1,3}[.,]\d{1,2})/i, (m) => `${m[1]}|${m[2]}`)
  if (hm.length === 1 || (hm.length > 1 && new Set(hm.map((t) => t.wert)).size === 1)) {
    const [a, b] = String(hm[0].wert).split('|').map(zahl)
    const lang = Math.max(a, b), kurz = Math.min(a, b)
    for (const [feld, label, w] of [['laenge', 'Länge (Fassade/Gerüst)', lang], ['breite', 'Breite/Tiefe des Gebäudes', kurz]] as const) {
      if (!r.funde.some((f) => f.feld === feld) && !r.uneindeutig.some((u) => u.label === label)) {
        r.nichtGefunden = r.nichtGefunden.filter((x) => x !== label)
        r.funde.push({ feld, label, wert: w, anzeige: meter(w), fundstelle: hm[0].fundstelle, zitat: hm[0].zitat })
      }
    }
  } else if (hm.length > 1) r.uneindeutig.push({ label: 'Hausmaß', werte: Array.from(new Set(hm.map((t) => String(t.wert).replace('|', ' × ')))) })

  // Dachform
  const dach = sammle(blocks, /\b(Satteldach|Flachdach|Pultdach|Walmdach|Mansarddach|Zeltdach)\b/i, (m) => m[1][0].toUpperCase() + m[1].slice(1).toLowerCase())
  entscheide(r, 'dachform', 'Dachform', dach, (w) => String(w))

  // Positionen mit Menge (Zeile: Nummer, Text, Menge, Einheit)
  const posRe = /^\s*(\d{1,2}(?:\.\d{1,4}){1,3})\s+(.{3,160}?)\s+(\d{1,3}(?:\.\d{3})*(?:,\d{1,3})?|\d+(?:\.\d{1,3})?)\s*(m²|m2|qm|lfm|lfdm|m|Stk\.?|St\.?|Stück|psch\.?|Psch|h|to|kg)(?![a-zäöü])(.*)$/i
  for (const b of blocks) {
    b.text.split(/\r?\n/).forEach((zeile, i) => {
      const m = posRe.exec(zeile)
      if (!m) return
      const menge = zahl(m[3])
      if (!(menge > 0)) return
      r.positionen.push({ nr: m[1], text: m[2].trim(), menge, einheit: m[4].replace('m2', 'm²').replace(/^qm$/i, 'm²'), fundstelle: `${b.fundstelle}, Zeile ${i + 1}`, einzelpreis: preisAusZeilenRest(m[5] ?? '', menge, zeile) })
    })
  }

  // GAEB-XML: Positionen kommen strukturiert aus der Datei (Nummer, Menge, Einheit, <UP>); das ist genauer als Zeilen-Text.
  if (optionen?.gaebPositionen?.length) {
    r.positionen = optionen.gaebPositionen
      .filter((p) => p.menge > 0)
      .map((p, i) => ({
        nr: p.oz || String(i + 1), text: p.text.replace(/\s+/g, ' ').trim(), menge: p.menge,
        einheit: p.einheit.replace(/^m2$/i, 'm²').replace(/^qm$/i, 'm²'),
        fundstelle: `${optionen.dateiname ?? 'GAEB-Datei'}, Position ${p.oz || i + 1}`,
        einzelpreis: p.lvPreis != null && p.lvPreis > 0 ? p.lvPreis : null,
      }))
  }

  // Abgeleitet: Länge = Fläche ÷ Höhe – nur bei genau EINER Gerüst-Flächenposition und einheitlicher Höhe, nie vorausgewählt
  const hoehe = r.funde.find((f) => f.feld === 'hoehe')
  const laenge = r.funde.find((f) => f.feld === 'laenge')
  const flaechen = r.positionen.filter((p) => p.einheit === 'm²' && GERUEST.test(p.text))
  if (hoehe && !laenge && flaechen.length === 1) {
    const h = Number(hoehe.wert)
    const l = Math.round((flaechen[0].menge / h) * 100) / 100
    r.nichtGefunden = r.nichtGefunden.filter((x) => x !== 'Länge (Fassade/Gerüst)')
    r.funde.push({
      feld: 'laenge', label: 'Länge (Fassade/Gerüst)', wert: l, anzeige: `${meter(l)} (gerechnet)`, abgeleitet: true,
      fundstelle: flaechen[0].fundstelle, zitat: `Position ${flaechen[0].nr}: ${de(flaechen[0].menge)} m² ÷ Höhe ${de(h)} m`,
    })
  }
  return r
}

// ---------- Quellformate → Textblöcke ----------

export type LbTyp = 'pdf' | 'gaeb' | 'excel' | 'unbekannt'

export function lbTypVonName(name: string): LbTyp {
  const n = name.toLowerCase()
  if (n.endsWith('.pdf')) return 'pdf'
  if (/\.(x8[0-9]|d8[0-9]|p8[0-9]|xml|gaeb)$/.test(n)) return 'gaeb'
  if (/\.(xlsx|xls|xlsm)$/.test(n)) return 'excel'
  return 'unbekannt'
}

export function blockAusPdfText(text: string, dateiname: string): LbTextBlock[] {
  return text.split(/\f/).map((seite, i) => ({ text: seite, fundstelle: `${dateiname}, Seite ${i + 1}` })).filter((b) => b.text.trim())
}

export function bloeckeAusBlaettern(blaetter: { name: string; zeilen: (string | number | boolean | null | undefined)[][] }[]): LbTextBlock[] {
  const out: LbTextBlock[] = []
  for (const b of blaetter) {
    b.zeilen.forEach((z, i) => {
      const zeile = z.filter((c) => c !== null && c !== undefined && String(c).trim() !== '').map((c) => String(c).trim()).join('  ')
      if (zeile) out.push({ text: zeile, fundstelle: `Blatt „${b.name}“, Zeile ${i + 1}` })
    })
  }
  return out
}

export function bloeckeAusGaebPositionen(pos: { oz: string; menge: number; einheit: string; text: string }[], dateiname: string): LbTextBlock[] {
  return pos.map((p, i) => ({
    text: `${p.oz} ${p.text.replace(/\s+/g, ' ').trim()} ${String(p.menge).replace('.', ',')} ${p.einheit}`,
    fundstelle: `${dateiname}, Position ${p.oz || i + 1}`,
  }))
}
