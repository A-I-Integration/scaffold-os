// ============================================================
// SCAFFOLD OS – RWE: Gutschrift (Gutschriftsverfahren) aus dem PDF lesen und mit dem Einsatz abgleichen (reine Logik)
// RWE rechnet im Gutschriftsverfahren selbst ab: Das PDF nennt Beleg, Referenz, Positionen mit RWE-Materialnummer, Netto, Umsatzsteuer,
// Endbetrag und die Skonto-Bedingung. Gelesen wird über die Lage der Textteile. Was nicht eindeutig gefunden wird, bleibt leer.
// Geprüft ist das Lesen bisher an einer einzigen echten Gutschrift (zwei Positionen, ein Werk).
// Annahme: Die ersten zehn Ziffern der Referenz („3000254050__P010660_0“) sind die SES-Nr. des iSES-Belegs. Das ist nicht bestätigt.
// ============================================================
import { datumIso, type PdfText } from './rwe-anforderung'
import { deZahl } from './rwe-ises'
import { runde2 } from './rwe'

export interface GutschriftPosition { pos: number; text: string; material: string; menge: number; einheit: string; einzelpreis: number; wert: number; leistungsdatum: string }
export interface Gutschrift {
  erkannt: boolean
  belegNr: string; buchungsdatum: string; datum: string
  referenz: string; sesNr: string; bestellung: string; weBeleg: string
  werk: string; betrieb: string; kraftwerk: string; zeitraumVon: string; zeitraumBis: string
  positionen: GutschriftPosition[]
  nettowert: number | null; steuersatz: number | null; steuerbasis: number | null; steuerbetrag: number | null; endbetrag: number | null
  bezugsdatum: string; skontoTage: number | null; skontoProzent: number | null; skontoBis: string
}
const LEER: Gutschrift = {
  erkannt: false, belegNr: '', buchungsdatum: '', datum: '', referenz: '', sesNr: '', bestellung: '', weBeleg: '', werk: '', betrieb: '', kraftwerk: '', zeitraumVon: '', zeitraumBis: '',
  positionen: [], nettowert: null, steuersatz: null, steuerbasis: null, steuerbetrag: null, endbetrag: null, bezugsdatum: '', skontoTage: null, skontoProzent: null, skontoBis: '',
}
const ZEILE = 3
const DATUM = /^\d{2}\.\d{2}\.\d{4}$/
type Teil = PdfText & { seite: number }

/** ISO-Datum plus n Tage (rechnet in UTC, damit keine Sommerzeit stört) */
export function plusTage(iso: string, tage: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso); if (!m) return ''
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + tage))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}

/** seiten: je Seite die Textteile (x, y in PDF-Punkten) */
export function leseGutschrift(seiten: PdfText[][]): Gutschrift {
  const alle: Teil[] = seiten.flatMap((s, seite) => s.filter((i) => i.str.trim()).map((i) => ({ ...i, str: i.str.trim(), seite })))
  const finde = (b: string) => alle.find((i) => i.str.toLowerCase() === b.toLowerCase())
  if (!finde('Gutschrift') || !finde('Belegnr / Budat.:')) return { ...LEER, positionen: [] }
  const zeileVon = (l: Teil) => alle.filter((i) => i.seite === l.seite && i !== l && Math.abs(i.y - l.y) <= ZEILE).sort((a, b) => a.x - b.x)
  const rechtsVon = (label: string): string => { const l = finde(label); return l ? zeileVon(l).filter((i) => i.x > l.x + 20).map((i) => i.str).join(' ').trim() : '' }
  const g: Gutschrift = { ...LEER, positionen: [], erkannt: true }

  const beleg = rechtsVon('Belegnr / Budat.:').split('/').map((t) => t.trim())
  g.belegNr = beleg[0] || ''; g.buchungsdatum = datumIso(beleg[1] || ''); g.datum = datumIso(rechtsVon('Datum:'))

  const ref = alle.find((i) => /^\d{10}__\S+$/.test(i.str)); if (ref) { g.referenz = ref.str; g.sesNr = ref.str.slice(0, 10) }
  const zr = alle.find((i) => /^\d{2}\.\d{2}\.\d{4}\s*-\s*\d{2}\.\d{2}\.\d{4}$/.test(i.str))
  if (zr) { const [v, b] = zr.str.split('-').map((t) => t.trim()); g.zeitraumVon = datumIso(v); g.zeitraumBis = datumIso(b) }
  const best = alle.find((i) => /^\d{10}$/.test(i.str) && i.x >= 280 && i.x <= 295); if (best) g.bestellung = best.str
  const we = alle.find((i) => /^L\d{6,}(-\S+)?$/.test(i.str)); if (we) g.weBeleg = we.str
  const wl = finde('Abrechnung Werk:')
  if (wl) { const m = /^(\d+),?\s*(.*)$/.exec(zeileVon(wl).filter((i) => i.x > wl.x + 20).map((i) => i.str).join(' ').trim()); if (m) { g.werk = m[1]; g.betrieb = m[2] } }
  const kw = alle.find((i) => i.x < 70 && /^\d{5}$/.test(i.str) && wl && i.seite === wl.seite && i.y < wl.y && wl.y - i.y < 30)
  if (kw) g.kraftwerk = zeileVon(kw).filter((i) => i.x > 100).map((i) => i.str).join(' ').trim()

  // Positionen: je Seite zwischen Spaltenkopf („Nettowert in EUR“) und „Gesamtnettowert“. Jede beginnt mit fünfstelliger Nummer in der Materialspalte.
  seiten.forEach((_, seite) => {
    const teile = alle.filter((i) => i.seite === seite)
    const kopf = teile.find((i) => i.str === 'Nettowert in EUR')
    const gesamt = teile.find((i) => i.str.toLowerCase() === 'gesamtnettowert')
    const oben = kopf ? kopf.y - 2 : Infinity, unten = gesamt ? gesamt.y : 110
    const innen = teile.filter((i) => i.y < oben && i.y > unten)
    const startX = kopf ? teile.find((i) => i.str === 'Material')?.x ?? 110.6 : 110.6
    const nummern = innen.filter((i) => /^\d{5}$/.test(i.str) && Math.abs(i.x - startX) <= 6).sort((a, b) => b.y - a.y)
    nummern.forEach((p, k) => {
      const naechste = nummern[k + 1]
      const block = innen.filter((i) => i.y <= p.y + ZEILE && (!naechste || i.y > naechste.y + ZEILE))
      const text = block.filter((i) => Math.abs(i.y - p.y) <= ZEILE && i.x > p.x + 10).sort((a, b) => a.x - b.x).map((i) => i.str).join(' ').trim()
      const material = block.find((i) => /^\d{10}$/.test(i.str) && Math.abs(i.x - p.x) <= 6)?.str || ''
      const ld = block.find((i) => DATUM.test(i.str) && Math.abs(i.x - p.x) <= 6)?.str || ''
      const me = block.find((i) => Math.abs(i.y - p.y) > ZEILE + 2 && i.x >= 195 && i.x <= 225 && /^[A-Za-z]{1,3}\d?$/.test(i.str))
      if (!me) return
      const zeile = block.filter((i) => Math.abs(i.y - me.y) <= ZEILE).sort((a, b) => a.x - b.x)
      if (zeile.length < 5) return
      const menge = deZahl(zeile[0].str), preis = deZahl(zeile[2].str), wert = deZahl(zeile[zeile.length - 1].str)
      if (menge === null || preis === null || wert === null) return
      g.positionen.push({ pos: Number(p.str), text, material, menge, einheit: me.str, einzelpreis: preis, wert, leistungsdatum: datumIso(ld) })
    })
  })

  const gn = finde('Gesamtnettowert'); if (gn) { const z = zeileVon(gn).filter((i) => i.x > gn.x + 20); g.nettowert = z.length ? deZahl(z[z.length - 1].str) : null }
  const sb = finde('Steuerbetrag')
  if (sb) {
    const zahlen = alle.filter((i) => i.seite === sb.seite && i.y < sb.y - 3 && i.y > sb.y - 30 && deZahl(i.str) !== null).sort((a, b) => a.x - b.x)
    if (zahlen.length >= 2) { g.steuerbasis = deZahl(zahlen[0].str); g.steuerbetrag = deZahl(zahlen[zahlen.length - 1].str) }
  }
  const satz = alle.map((i) => /Standard\s+(\d+(?:,\d+)?)\s?%/.exec(i.str)).find(Boolean); if (satz) g.steuersatz = deZahl(satz[1])
  const eb = finde('Endbetrag'); if (eb) { const z = zeileVon(eb).filter((i) => i.x > eb.x + 20); g.endbetrag = z.length ? deZahl(z[z.length - 1].str) : null }

  for (const i of alle) {
    const b = /Zahlungsbedingungen bezogen auf den (\d{2}\.\d{2}\.\d{4})/.exec(i.str); if (b) g.bezugsdatum = datumIso(b[1])
    const s = /innerhalb von (\d+) Tagen (\d+(?:,\d+)?)\s*% Skonto/.exec(i.str); if (s) { g.skontoTage = Number(s[1]); g.skontoProzent = deZahl(s[2]) }
  }
  if (g.bezugsdatum && g.skontoTage !== null) g.skontoBis = plusTage(g.bezugsdatum, g.skontoTage)
  return g
}

export interface VergleichsZeile { ises_nr: string; leistungsnr: string; leistungstext: string; menge: number; einzelpreis: number; wert: number }
export interface VergleichsEinsatz { ses_nr?: string | null; zeilen: VergleichsZeile[] }
const eur = (n: number) => `${n.toFixed(2).replace('.', ',')} €`
const zahl = (n: number) => String(n).replace('.', ',')

/** Hinweise zur gelesenen Gutschrift. Leere Liste heißt: keine Auffälligkeit gefunden (nicht: fachlich oder steuerlich geprüft). */
export function pruefeGutschrift(g: Gutschrift, einsatz?: VergleichsEinsatz | null): string[] {
  if (!g.erkannt) return ['Das ist keine RWE-Gutschrift. Es wurde nichts übernommen.']
  const h: string[] = []
  if (!g.belegNr) h.push('Belegnummer nicht gefunden.')
  if (!g.positionen.length) h.push('Keine Positionen gefunden.')
  const summe = runde2(g.positionen.reduce((a, p) => a + p.wert, 0))
  if (g.nettowert === null) h.push('Gesamtnettowert nicht gefunden.')
  else if (g.positionen.length && Math.abs(summe - g.nettowert) > 0.005) h.push(`Die Positionen ergeben ${eur(summe)}, die Gutschrift nennt ${eur(g.nettowert)} netto.`)
  for (const p of g.positionen) if (Math.abs(runde2(p.menge * p.einzelpreis) - p.wert) > 0.005) h.push(`Position ${p.pos}: Menge × Einzelpreis ergibt nicht den Wert in der Gutschrift.`)
  if (g.steuerbasis !== null && g.nettowert !== null && Math.abs(g.steuerbasis - g.nettowert) > 0.005) h.push(`Die Steuerbasis (${eur(g.steuerbasis)}) weicht vom Nettowert (${eur(g.nettowert)}) ab.`)
  if (g.steuersatz !== null && g.steuerbasis !== null && g.steuerbetrag !== null && Math.abs(runde2(g.steuerbasis * g.steuersatz / 100) - g.steuerbetrag) > 0.005) h.push(`Der Steuerbetrag (${eur(g.steuerbetrag)}) passt nicht zu ${zahl(g.steuersatz)} % auf ${eur(g.steuerbasis)}.`)
  if (g.nettowert !== null && g.steuerbetrag !== null && g.endbetrag !== null && Math.abs(runde2(g.nettowert + g.steuerbetrag) - g.endbetrag) > 0.005) h.push(`Netto plus Steuer ergibt ${eur(runde2(g.nettowert + g.steuerbetrag))}, der Endbetrag ist ${eur(g.endbetrag)}.`)
  if (g.endbetrag === null) h.push('Endbetrag nicht gefunden.')
  if (g.skontoProzent !== null && !g.skontoBis) h.push('Die Skontofrist konnte nicht berechnet werden (Bezugsdatum fehlt).')

  if (einsatz) {
    if (einsatz.ses_nr && g.sesNr && einsatz.ses_nr.trim() !== g.sesNr) h.push(`Die Gutschrift bezieht sich auf SES ${g.sesNr}, dieser Einsatz hat SES ${einsatz.ses_nr.trim()}.`)
    const eNetto = runde2(einsatz.zeilen.reduce((a, z) => a + z.wert, 0))
    if (g.nettowert !== null && einsatz.zeilen.length && Math.abs(eNetto - g.nettowert) > 0.005) h.push(`Die Gutschrift (${eur(g.nettowert)} netto) weicht vom Einsatz (${eur(eNetto)} netto) ab. Differenz ${eur(runde2(g.nettowert - eNetto))}.`)
    const gefunden = new Set<VergleichsZeile>()
    for (const p of g.positionen) {
      const z = einsatz.zeilen.find((x) => !gefunden.has(x) && (x.ises_nr === p.material || x.leistungsnr === p.material))
      if (!z) { h.push(`Position ${p.pos} der Gutschrift (${p.text || p.material}) steht nicht im Einsatz.`); continue }
      gefunden.add(z)
      if (Math.abs(z.menge - p.menge) > 0.005) h.push(`Position ${p.pos} (${p.text || p.material}): Menge ${zahl(p.menge)} in der Gutschrift, ${zahl(z.menge)} im Einsatz.`)
      if (Math.abs(z.einzelpreis - p.einzelpreis) > 0.005) h.push(`Position ${p.pos} (${p.text || p.material}): Preis ${eur(p.einzelpreis)} in der Gutschrift, ${eur(z.einzelpreis)} im Einsatz.`)
    }
    for (const z of einsatz.zeilen) if (z.menge > 0 && !gefunden.has(z)) h.push(`Position „${z.leistungstext || z.leistungsnr}“ des Einsatzes fehlt in der Gutschrift.`)
  }
  return h
}

/** Welcher Einsatz gehört zur Gutschrift? Über die SES-Nr. aus der Referenz; nur ein eindeutiger Treffer zählt. */
export function findeEinsatzZurGutschrift<T extends { ses_nr?: string | null }>(g: Gutschrift, einsaetze: T[]): T | null {
  if (!g.sesNr) return null
  const t = einsaetze.filter((e) => (e.ses_nr || '').trim() === g.sesNr)
  return t.length === 1 ? t[0] : null
}

/**
 * Skonto wird bei der Zahlung vom BRUTTOBETRAG (Endbetrag der Gutschrift) abgezogen.
 * Liefert den Skontobetrag und den Betrag, der nach Abzug überwiesen wird (auf Cent gerundet).
 */
export function skontoBetraege(endbetrag: number | null | undefined, prozent: number | null | undefined): { skonto: number; zahlbetrag: number } | null {
  if (typeof endbetrag !== 'number' || !Number.isFinite(endbetrag) || endbetrag <= 0) return null
  if (typeof prozent !== 'number' || !Number.isFinite(prozent) || prozent <= 0 || prozent > 100) return null
  const skonto = Math.round(endbetrag * prozent) / 100
  return { skonto, zahlbetrag: Math.round((endbetrag - skonto) * 100) / 100 }
}
