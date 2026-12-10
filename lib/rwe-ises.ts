// ============================================================
// SCAFFOLD OS – RWE: iSES-Beleg (Leistungserfassung, „LAB“-PDF) aus dem PDF lesen (reine Logik)
// Der Beleg ist ein Text-PDF mit Kopfblock (Beschriftung links, Wert rechts daneben) und einer Positionstabelle.
// Gelesen wird über die Lage der Textteile. Was nicht eindeutig gefunden wird, bleibt leer. Der Beleg nennt Netto-Werte ohne Umsatzsteuer.
// Geprüft ist das Lesen bisher an einem einzigen echten Beleg (zwei Positionen, ein Werk).
// ============================================================
import type { PdfText } from './rwe-anforderung'
import { datumIso } from './rwe-anforderung'

export interface IsesPosition { pos: number; leistungsnr: string; leistungstext: string; kontierung: string; menge: number; einheit: string; einzelpreis: number; wert: number }
export interface IsesBeleg {
  erkannt: boolean
  sesNr: string; datum: string; lieferantenNr: string; bestellposition: string; bestelldatum: string; kurztext: string
  zeitraumVon: string; zeitraumBis: string; werk: string; status: string; nettowert: number | null
  positionen: IsesPosition[]
}
const LEER: IsesBeleg = { erkannt: false, sesNr: '', datum: '', lieferantenNr: '', bestellposition: '', bestelldatum: '', kurztext: '', zeitraumVon: '', zeitraumBis: '', werk: '', status: '', nettowert: null, positionen: [] }

const ZEILE = 3
const runde2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
/** „1.152,00“ → 1152; Unlesbares → null */
export function deZahl(t: string): number | null {
  const s = t.trim().replace(/\s*EUR$/i, '').replace(/\s/g, '')
  if (!/^-?\d{1,3}(\.\d{3})*(,\d+)?$|^-?\d+(,\d+)?$/.test(s)) return null
  const n = Number(s.replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

/** seiten: je Seite die Textteile (x, y in PDF-Punkten). Kopfdaten stehen auf Seite 1, Positionen können auf Folgeseiten weitergehen. */
export function leseIses(seiten: PdfText[][]): IsesBeleg {
  const s1 = (seiten[0] || []).filter((i) => i.str.trim()).map((i) => ({ ...i, str: i.str.trim() }))
  const finde = (items: PdfText[], b: string) => items.find((i) => i.str.toLowerCase() === b.toLowerCase())
  if (!finde(s1, 'SES Nr.') || !finde(s1, 'Leistungsnr.')) return { ...LEER, positionen: [] }
  const rechtsVon = (label: string, nurRechts = true): string => {
    const l = finde(s1, label); if (!l) return ''
    return s1.filter((i) => i !== l && Math.abs(i.y - l.y) <= ZEILE && i.x > l.x + (nurRechts ? 20 : 0) && (l.x >= 300 || i.x < 480)).sort((a, b) => a.x - b.x).map((i) => i.str).join(' ').trim()
  }
  const b: IsesBeleg = { ...LEER, positionen: [], erkannt: true }
  b.sesNr = rechtsVon('SES Nr.'); b.datum = datumIso(rechtsVon('Datum'))
  b.lieferantenNr = rechtsVon('Lieferanten Nr.')
  const bp = rechtsVon('Bestellposition/Datum').split('/').map((t) => t.trim())
  b.bestellposition = bp[0] || ''; b.bestelldatum = datumIso(bp[1] || '')
  b.kurztext = rechtsVon('Kurztext Bestellung'); b.werk = rechtsVon('Werk / Werkname')
  const z = rechtsVon('Zeitraum').split('-').map((t) => t.trim()); b.zeitraumVon = datumIso(z[0] || ''); b.zeitraumBis = datumIso(z[1] || '')
  b.status = rechtsVon('Status'); const nw = rechtsVon('Nettowert'); b.nettowert = nw ? deZahl(nw) : null

  // Positionstabelle: jede Zeile beginnt mit Positionsnummer und zehnstelliger Leistungsnummer und endet mit Menge, ME, Einzelpreis, Wert
  for (const seite of seiten) {
    const items = seite.filter((i) => i.str.trim()).map((i) => ({ ...i, str: i.str.trim() }))
    const kopf = finde(items, 'Leistungsnr.')
    const obergrenze = kopf ? kopf.y - 2 : Infinity
    const nummern = items.filter((i) => /^\d{7,12}$/.test(i.str) && i.y < obergrenze && kopf && Math.abs(i.x - kopf.x) <= 6)
    for (const n of nummern.sort((a, c) => c.y - a.y)) {
      const zeile = items.filter((i) => Math.abs(i.y - n.y) <= ZEILE).sort((a, c) => a.x - c.x)
      const posTeil = zeile.find((i) => i.x < n.x && /^\d+$/.test(i.str))
      const rest = zeile.filter((i) => i.x > n.x).map((i) => i.str)
      if (rest.length < 5) continue
      const wert = deZahl(rest[rest.length - 1]), preis = deZahl(rest[rest.length - 2]), me = rest[rest.length - 3], menge = deZahl(rest[rest.length - 4])
      if (wert === null || preis === null || menge === null) continue
      const davor = rest.slice(0, -4)
      const kont = davor.length && /^\d{4,}$/.test(davor[davor.length - 1]) ? davor.pop()! : ''
      b.positionen.push({ pos: posTeil ? Number(posTeil.str) : (b.positionen.length + 1) * 10, leistungsnr: n.str, leistungstext: davor.join(' '), kontierung: kont, menge, einheit: me, einzelpreis: preis, wert })
    }
  }
  return b
}

export interface PreisZeile { leistungsnr: string; ises_nr?: string | null; einzelpreis: number | string; aktiv?: boolean }
/** Hinweise zum gelesenen Beleg. Leere Liste heißt: keine Auffälligkeit gefunden (nicht: fachlich geprüft). */
export function pruefeIses(b: IsesBeleg, preisliste: PreisZeile[]): string[] {
  const h: string[] = []
  if (!b.erkannt) return ['Das ist kein iSES-Beleg. Es wurde nichts übernommen.']
  if (!b.sesNr) h.push('SES-Nr. nicht gefunden.')
  if (!b.positionen.length) h.push('Keine Positionen gefunden.')
  const summe = runde2(b.positionen.reduce((a, p) => a + p.wert, 0))
  if (b.nettowert !== null && b.positionen.length && Math.abs(summe - b.nettowert) > 0.005) h.push(`Die Positionen ergeben ${summe.toFixed(2).replace('.', ',')} €, der Beleg nennt ${b.nettowert.toFixed(2).replace('.', ',')} € netto.`)
  for (const p of b.positionen) {
    if (Math.abs(runde2(p.menge * p.einzelpreis) - p.wert) > 0.005) h.push(`Position ${p.pos}: Menge × Einzelpreis ergibt nicht den Wert im Beleg.`)
    const l = preisliste.find((x) => x.ises_nr === p.leistungsnr || x.leistungsnr === p.leistungsnr)
    if (!l) h.push(`Position ${p.pos}: Leistung ${p.leistungsnr} steht nicht in der Rahmenpreisliste.`)
    else if (Math.abs(Number(l.einzelpreis) - p.einzelpreis) > 0.005) h.push(`Position ${p.pos}: Der Preis im Beleg (${p.einzelpreis.toFixed(2).replace('.', ',')} €) weicht von der Rahmenpreisliste (${Number(l.einzelpreis).toFixed(2).replace('.', ',')} €) ab.`)
  }
  if (/anstehend|offen|entwurf/i.test(b.status)) h.push(`Status im Beleg: „${b.status}“. Der Beleg ist noch nicht freigegeben. Bitte erst nach der Freigabe abrechnen.`)
  else if (!b.status) h.push('Status nicht gefunden.')
  const ks = new Set(b.positionen.map((p) => p.kontierung).filter(Boolean)); if (ks.size > 1) h.push('Die Positionen haben unterschiedliche Kontierungen.')
  return h
}
