// ============================================================
// SCAFFOLD OS – Bestehendes Schreiben (Angebot, Auftragsbestätigung, Rechnung aus einer anderen Software) einlesen
//
// Aus dem Text eines solchen PDFs (Textebene oder Texterkennung) werden die Positionstabelle gelesen:
//   Position | Menge | Einheit | Beschreibung | Einzelpreis | Gesamtpreis
// Gelesen wird nur, was dort steht. Preise gelten nur, wenn Menge × Einzelpreis = Gesamtpreis stimmt.
// Steht der Preisblock bei einem Scan getrennt von den Zeilen, werden die Preise der Reihe nach zugeordnet,
// aber nur, wenn die Zahl der Preispaare genau zur Zahl der Positionen passt und jede Zeile rechnerisch stimmt.
// Alles bleibt im Dialog änderbar (Zeilen löschen, Zahlen ergänzen). Nichts wird geraten.
// ============================================================

export interface SchreibenPosition {
  /** Positionsnummer wie im Schreiben, z. B. „1.0“ */
  nr: string
  menge: number | null
  einheit: string
  text: string
  ep: number | null
  gp: number | null
  /** Zeile ohne Menge (Hinweis, Bemerkung) */
  hinweis?: boolean
  /** Preis rechnerisch bestätigt (Menge × EP = GP) */
  preisGeprueft?: boolean
}

export interface SchreibenLesung {
  positionen: SchreibenPosition[]
  /** Nettosumme laut Schreiben, falls gefunden */
  netto: number | null
  hinweise: string[]
}

const DE = (t: string): number => parseFloat(t.replace(/\./g, '').replace(',', '.'))
const PREIS = '(\\d{1,3}(?:\\.\\d{3})*,\\d{2})'
const MENGE = '(\\d{1,3}(?:\\.\\d{3})*(?:,\\d{1,3})?|\\d+)'

const FUSS = /(IBAN|BIC\b|Steuer-?Nr|USt-?Id|Amtsgericht|Gesch(ä|ae)ftsf(ü|ue)hrung|Sparkasse|Volksbank|Seite\s+\d+\s+von\s+\d+|^\s*--\s*\d+\s+of\s+\d+\s*--\s*$|Tel\.?\s*[:\d+])/i
const KOPF = /^\s*Position\s+Menge\b/i
const ENDE = /^\s*(Nettosumme|Netto\s*summe|Zwischensumme|Gesamtsumme|Bruttosumme|Summe\s+netto)\b/i
const ZEILE = new RegExp(`^\\s*(\\d{1,3}(?:\\.\\d{1,2})?)\\s+(?:[A-Za-z|]\\s+)?${MENGE}\\s+([^\\s\\d][^\\s]{0,11})\\s+(.*)$`)
const PREISPAAR_ENDE = new RegExp(`${PREIS}\\s*(?:€|EUR)?\\s+${PREIS}\\s*(?:€|EUR)?\\s*$`)
const EP_OHNE_KOMMA = new RegExp(`\\s(\\d{3,5})\\s+${PREIS}\\s*(?:€|EUR)?\\s*$`)
const PREISPAAR_ZEILE = new RegExp(`^\\s*${PREIS}\\s+${PREIS}\\s*$`)

/** Einheit wie sie im Schreiben steht, Texterkennungsfehler (m?, Ifm …) und Schreibweisen bereinigt. */
export function einheitBereinigen(roh: string): string {
  let e = roh.trim().replace(/[.,;:]+$/, '')
  e = e.replace(/^[Il1]fm/, 'lfm').replace(/^[Il1][i1]m/, 'lfm')
  e = e.replace(/^m[?2²]/i, 'm²').replace(/^m[?3³]/i, 'm³')
  return e
}

const gleich = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.05, Math.abs(b) * 0.002)

/** Liest die Positionstabelle aus den Seitentexten eines Schreibens. */
export function leseSchreiben(seiten: string[]): SchreibenLesung {
  const hinweise: string[] = []
  const pos: SchreibenPosition[] = []
  const lose: { ep: number; gp: number }[] = []
  let netto: number | null = null
  let aktuell: SchreibenPosition | null = null
  let erwartet = 1
  let tabelleEnde = false

  for (const seite of seiten) {
    for (const roh of seite.split(/\r?\n/)) {
      const zeile = roh.replace(/\s+$/, '')
      if (!zeile.trim()) continue
      if (netto === null) { const n = new RegExp(`^\\s*Nettosumme\\b.*?${PREIS}\\s*$`, 'i').exec(zeile); if (n) netto = DE(n[1]) }
      if (ENDE.test(zeile)) { tabelleEnde = true; aktuell = null; continue }
      if (KOPF.test(zeile) || FUSS.test(zeile)) continue
      const m = ZEILE.exec(zeile)
      if (m && !tabelleEnde) {
        // Positionsnummer: bei Texterkennung fehlt manchmal der Punkt („40“ statt „4.0“)
        let nr = m[1]
        if (!nr.includes('.') && nr.length >= 2 && nr === `${erwartet}0`) nr = `${erwartet}.0`
        const zahl = parseFloat(nr)
        if (Math.floor(zahl) === erwartet || Math.floor(zahl) === erwartet + 1 || pos.length === 0) {
          erwartet = Math.floor(zahl) + 1
          const menge = DE(m[2])
          let rest = m[4]
          let ep: number | null = null, gp: number | null = null
          const p = PREISPAAR_ENDE.exec(rest)
          if (p) { ep = DE(p[1]); gp = DE(p[2]); rest = rest.slice(0, p.index).trim() }
          else {
            // Texerkennung verliert manchmal das Komma im Einzelpreis („325“ statt „3,25“): nur übernehmen, wenn Menge × EP = GP stimmt
            const q = EP_OHNE_KOMMA.exec(` ${rest}`)
            if (q) { const e2 = parseInt(q[1], 10) / 100, g2 = DE(q[2]); if (gleich(menge * e2, g2)) { ep = e2; gp = g2; rest = rest.slice(0, rest.length - (q[0].length - 1)).trim() } }
          }
          aktuell = { nr, menge, einheit: einheitBereinigen(m[3]), text: rest.trim(), ep, gp }
          pos.push(aktuell)
          continue
        }
      }
      if (!tabelleEnde && PREISPAAR_ZEILE.test(zeile)) { const q = PREISPAAR_ZEILE.exec(zeile)!; lose.push({ ep: DE(q[1]), gp: DE(q[2]) }); continue }
      if (!tabelleEnde && /^\s*Hinweis\s*:/i.test(zeile)) { aktuell = { nr: '', menge: null, einheit: '', text: zeile.trim(), ep: null, gp: null, hinweis: true }; pos.push(aktuell); continue }
      if (!tabelleEnde && aktuell) { aktuell.text += `\n${zeile.trim()}`; continue }
      if (tabelleEnde && /^\s*Hinweis(?!texte)/i.test(zeile)) { pos.push({ nr: '', menge: null, einheit: '', text: zeile.trim(), ep: null, gp: null, hinweis: true }); aktuell = pos[pos.length - 1]; continue }
      if (tabelleEnde && aktuell?.hinweis && !/^\s*(Zahlungsziel|Wir danken|Sehr|Mit freundlichen)/i.test(zeile) && aktuell.text.split('\n').length < 4) { aktuell.text += `\n${zeile.trim()}`; continue }
      aktuell = null
    }
  }

  const echte = pos.filter((p) => !p.hinweis)
  // Preise: rechnerisch bestätigen
  for (const p of echte) {
    if (p.ep != null && p.gp != null && p.menge != null) {
      if (gleich(p.menge * p.ep, p.gp)) p.preisGeprueft = true
      else { hinweise.push(`Position ${p.nr}: Menge × Einzelpreis ergibt nicht den Gesamtpreis, der Preis wurde nicht übernommen.`); p.ep = null; p.gp = null }
    }
  }
  // Getrennter Preisblock (typisch bei Scans): Preispaare der Reihe nach zuordnen, aber nur wenn Menge × Einzelpreis = Gesamtpreis für genau diese Zeile stimmt.
  // Fehlt ein Paar (schlecht erkannt), bleibt nur diese Position ohne Preis.
  const ohnePreis = echte.filter((p) => p.ep == null)
  if (lose.length && ohnePreis.length) {
    let j = 0
    for (const p of ohnePreis) {
      if (j >= lose.length) break
      if (p.menge != null && gleich(p.menge * lose[j].ep, lose[j].gp)) { p.ep = lose[j].ep; p.gp = lose[j].gp; p.preisGeprueft = true; j++ }
    }
    const rest = echte.filter((p) => p.ep == null).length
    if (rest) hinweise.push(`Bei ${rest} Position(en) konnte der Preis nicht sicher zugeordnet werden. Bitte die Einzelpreise dort selbst eintragen.`)
  }
  if (netto !== null) {
    const summe = echte.reduce((s, p) => s + (p.gp ?? 0), 0)
    if (echte.every((p) => p.gp != null) && !gleich(summe, netto)) hinweise.push(`Die Summe der gelesenen Positionen (${summe.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €) weicht von der Nettosumme im Schreiben ab (${netto.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €). Bitte prüfen.`)
  }
  if (!echte.length) hinweise.push('Im Schreiben wurde keine Positionstabelle (Position, Menge, Einheit, Beschreibung) erkannt.')
  return { positionen: pos, netto, hinweise }
}
