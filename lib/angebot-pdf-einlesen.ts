// ============================================================
// SCAFFOLD OS – eigenes Angebot (PDF mit Preisen) einlesen – reine Logik
//
// Eingabe ist der Text je Seite aus der PDF-Textebene (Zeilen von oben nach unten, Spalten durch Leerzeichen getrennt).
// Gelesen wird das Layout „Pos. Menge EH Beschreibung Einzelpreis € Gesamtpreis €“: Positionen, Eventualpositionen („nur EP“),
// der Text zwischen der Einleitung und den Positionen (Einleitung), freie Hinweise unter den Positionen und der Schlusstext nach der Summe.
// Kopf- und Fußzeilen der Seiten, Seitenzahlen und die Allgemeinen Geschäftsbedingungen werden nicht übernommen.
// Es wird nichts erfunden: Was nicht gelesen werden kann, bleibt leer, und die Hinweise sagen es.
// Getestet gegen das Angebotslayout von SCAFFOLD OS / Optimus; andere Layouts können unvollständig gelesen werden.
// ============================================================

export interface GeleseneZeile { text: string; menge: string; einheit: string; ep: string; eventual: boolean; hinweis?: boolean }
export interface AngebotLesung {
  zeilen: GeleseneZeile[]
  einleitung: string
  schlusstext: string
  /** Nettosumme laut PDF (Euro), falls gelesen */
  nettoPdf: number | null
  /** Nettosumme der gelesenen festen Positionen (Euro) */
  nettoGelesen: number
  hinweise: string[]
}

const ZAHL = '\\d{1,3}(?:\\.\\d{3})*,\\d{2}|\\d+,\\d{2}'
const POS = new RegExp(`^(\\d+)\\.\\s+(${ZAHL})\\s+(\\S+)\\s+(.+?)\\s+(${ZAHL})\\s+(${ZAHL}|nur EP)$`)
const EVENTUAL = new RegExp(`^(${ZAHL})\\s+(\\S+)\\s+Eventuell kommt zur Ausführung:\\s+(${ZAHL})\\s+nur EP$`)
const KOPF_TABELLE = /^Pos\.\s+Menge\s+EH\s+Beschreibung/
const SEITE_VON = /^Seite \d+ von \d+/
const SEITE_ZUM = /^\d+\. Seite zum Angebot/
const FUSS = /•|^Amtsgericht|^Geschäftsführung|^Tel\.|^Steuer-?Nr/
const NETTO = new RegExp(`^Nettosumme\\s+EUR\\s+(${ZAHL})`)
const zahl = (s: string) => Number(s.replace(/\./g, '').replace(',', '.'))
const runde = (n: number) => Math.round(n * 100) / 100

/** Zeilen aller Seiten ohne Fußzeilen, Seitenzahlen und wiederholte Tabellenköpfe (der erste Tabellenkopf bleibt als Marke). */
function bereinigt(seiten: string[]): string[] {
  const aus: string[] = []
  let kopfGesehen = false
  for (const seite of seiten) {
    let zeilen = seite.split('\n').map((z) => z.replace(/\s+/g, ' ').trim()).filter(Boolean)
    const ende = zeilen.findIndex((z) => SEITE_VON.test(z))
    if (ende >= 0) {
      let k = ende
      while (k > 0 && FUSS.test(zeilen[k - 1])) k--
      zeilen = zeilen.slice(0, k)
    }
    for (const z of zeilen) {
      if (SEITE_ZUM.test(z) || SEITE_VON.test(z)) continue
      if (KOPF_TABELLE.test(z)) { if (kopfGesehen) continue; kopfGesehen = true }
      aus.push(z)
    }
  }
  return aus
}

export function leseAngebotAusSeiten(seiten: string[]): AngebotLesung {
  const hinweise: string[] = []
  const zeilen = bereinigt(seiten)
  const kopfIdx = zeilen.findIndex((z) => KOPF_TABELLE.test(z))
  if (kopfIdx < 0) return { zeilen: [], einleitung: '', schlusstext: '', nettoPdf: null, nettoGelesen: 0, hinweise: ['Die Positionstabelle („Pos. Menge EH Beschreibung …“) wurde nicht gefunden. Diese Datei hat ein anderes Layout und kann nicht gelesen werden.'] }

  // Einleitung: Text nach der Anrede („Sehr geehrte …“) bis zur Tabelle
  const vor = zeilen.slice(0, kopfIdx)
  const anrede = vor.findIndex((z) => /^Sehr geehrte/i.test(z))
  const einleitung = anrede >= 0 ? vor.slice(anrede + 1).join('\n').trim() : ''

  const nettoIdx = zeilen.findIndex((z, i) => i > kopfIdx && NETTO.test(z))
  const tabelle = zeilen.slice(kopfIdx + 1, nettoIdx >= 0 ? nettoIdx : undefined)
  const nettoPdf = nettoIdx >= 0 ? zahl(NETTO.exec(zeilen[nettoIdx])![1]) : null
  if (nettoIdx < 0) hinweise.push('Die Nettosumme wurde im PDF nicht gefunden; die Summe lässt sich nicht gegenprüfen.')

  const aus: GeleseneZeile[] = []
  let aktuell: GeleseneZeile | null = null
  let eventualZeilen = 0
  const rest: string[] = []
  for (const z of tabelle) {
    const e = EVENTUAL.exec(z)
    const p = e ? null : POS.exec(z)
    if (e) { aktuell = { text: '', menge: e[1], einheit: e[2], ep: e[3], eventual: true }; aus.push(aktuell); eventualZeilen = 0; continue }
    if (p) { aktuell = { text: p[4].trim(), menge: p[2], einheit: p[3], ep: p[5], eventual: false }; aus.push(aktuell); eventualZeilen = 0; continue }
    if (!aktuell) continue
    // Eventualpositionen haben unter „Eventuell kommt zur Ausführung:“ nur eine kurze Textzeile; alles danach ist freier Text
    if (aktuell.eventual) { if (eventualZeilen < 1) { aktuell.text = z; eventualZeilen++ } else rest.push(z); continue }
    // Fortsetzung der Beschreibung; steht zwischen den Positionen freier Text, hängt er an der letzten festen Position
    aktuell.text += `\n${z}`
  }
  const fest = aus.filter((x) => !x.eventual)
  if (!aus.length) hinweise.push('Es wurden keine Positionen gelesen.')
  const nettoGelesen = runde(fest.reduce((s, x) => s + zahl(x.menge) * zahl(x.ep), 0))
  if (nettoPdf !== null && Math.abs(nettoPdf - nettoGelesen) > 0.01) hinweise.push(`Die Summe der gelesenen festen Positionen (${nettoGelesen.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €) weicht von der Nettosumme im PDF (${nettoPdf.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €) ab. Bitte Positionen prüfen.`)
  const eventualOhneText = aus.filter((x) => x.eventual && !x.text).length
  if (eventualOhneText) hinweise.push(`${eventualOhneText} Eventualposition(en) ohne gelesenen Text.`)
  if (rest.length) aus.push({ text: rest.join('\n'), menge: '', einheit: '', ep: '', eventual: false, hinweis: true })

  // Schlusstext: nach den Summen bis zu den Allgemeinen Geschäftsbedingungen (diese hängt die Software selbst an)
  let schlusstext = ''
  if (nettoIdx >= 0) {
    const nach = zeilen.slice(nettoIdx + 1).filter((z) => !/^(USt\.|Bruttosumme)(\s|$)/.test(z))
    const agb = nach.findIndex((z) => /^Allgemeine Geschäftsbedingungen$/i.test(z))
    schlusstext = (agb >= 0 ? nach.slice(0, agb) : nach).join('\n').trim()
  }
  hinweise.push('Verweise auf Positionsnummern und Beträge in den Texten (Einleitung, Hinweise) bitte prüfen: Sie werden unverändert übernommen.')
  return { zeilen: aus, einleitung, schlusstext, nettoPdf, nettoGelesen, hinweise }
}
