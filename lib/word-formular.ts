// ============================================================
// SCAFFOLD OS – Word-Formulare (docx) lesen und ausfüllen, ohne das Dokument zu verändern (reine Logik)
//
// Formblätter der Vergabestellen sind geschützte Word-Dokumente mit Formularfeldern (Textfeld, Ankreuzfeld, Auswahlliste).
// leseFormular   liest aus word/document.xml den Text in Lesereihenfolge (Absätze, Tabellen) und alle Felder mit ihrem Stand.
// fuelleFormular schreibt Werte in genau diese Felder zurück. Alles andere im Dokument bleibt Zeichen für Zeichen gleich:
//                Schrift, Tabellen, Kopf- und Fußzeilen, Schutz. So bleibt das Originalformular erhalten.
// Es wird bewusst kein XML-Baum aufgebaut und neu geschrieben (das würde das Dokument umformatieren), sondern gezielt ersetzt.
// ============================================================

export type FeldArt = 'text' | 'kreuz' | 'liste'
export interface Feld {
  /** laufende Nummer im Dokument (0, 1, 2 …): der Schlüssel beim Ausfüllen */
  index: number
  art: FeldArt
  /** Name aus dem Dokument (oft leer) */
  name: string
  /** aktueller Text (Textfeld) bzw. gewählter Eintrag (Liste); leer, wenn nur die Vorgabe oder Leerzeichen drinstehen */
  wert: string
  angekreuzt: boolean
  /** Vorgabetext des Formulars, z. B. Unterstriche */
  vorgabe: string
  maxLaenge: number | null
  optionen: string[]
  /** Text um das Feld herum, zum Erkennen der Bedeutung */
  kontext: { davor: string; danach: string; absatzDavor: string; absatzDanach: string; links: string; rechts: string; oben: string }
}
export type Inhalt = { t: 'text'; text: string; fett: boolean } | { t: 'feld'; index: number } | { t: 'umbruch' }
export interface Absatz { art: 'absatz'; inhalt: Inhalt[] }
export interface Zelle { bloecke: Block[]; spanne: number }
export interface Tabelle { art: 'tabelle'; zeilen: Zelle[][] }
export type Block = Absatz | Tabelle
export interface Formular { bloecke: Block[]; felder: Feld[] }

const entschluessle = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&')
const verschluessle = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const attr = (tag: string, name: string): string | null => { const m = tag.match(new RegExp(`${name}="([^"]*)"`)); return m ? entschluessle(m[1]) : null }
const istAn = (tag: string) => { const v = attr(tag, 'w:val'); return v === null || v === '1' || v === 'true' || v === 'on' }
const nurLeer = (s: string) => s.replace(/[\s     ]/g, '') === ''

function leseFeldDaten(ff: string, index: number): Feld {
  const name = attr((ff.match(/<w:name\b[^>]*>/) || [''])[0], 'w:val') ?? ''
  const leer = { davor: '', danach: '', absatzDavor: '', absatzDanach: '', links: '', rechts: '', oben: '' }
  const kreuz = ff.match(/<w:checkBox\s*\/>|<w:checkBox\b[^>]*>[\s\S]*?<\/w:checkBox>/)
  if (kreuz) {
    const gesetzt = kreuz[0].match(/<w:checked\b[^>]*>/), vorgabe = kreuz[0].match(/<w:default\b[^>]*>/)
    return { index, art: 'kreuz', name, wert: '', angekreuzt: gesetzt ? istAn(gesetzt[0]) : vorgabe ? istAn(vorgabe[0]) && attr(vorgabe[0], 'w:val') !== '0' : false, vorgabe: '', maxLaenge: null, optionen: [], kontext: { ...leer } }
  }
  const liste = ff.match(/<w:ddList\b[\s\S]*?<\/w:ddList>/)
  if (liste) {
    const optionen = [...liste[0].matchAll(/<w:listEntry\b[^>]*>/g)].map((m) => attr(m[0], 'w:val') ?? '')
    const erg = liste[0].match(/<w:result\b[^>]*>/), vor = liste[0].match(/<w:default\b[^>]*>/)
    const nr = Number(attr((erg || vor || [''])[0], 'w:val') ?? 0) || 0
    return { index, art: 'liste', name, wert: optionen[nr] ?? '', angekreuzt: false, vorgabe: optionen[0] ?? '', maxLaenge: null, optionen, kontext: { ...leer } }
  }
  const text = (ff.match(/<w:textInput\s*\/>|<w:textInput\b[^>]*>[\s\S]*?<\/w:textInput>/) || [''])[0]
  const max = Number(attr((text.match(/<w:maxLength\b[^>]*>/) || [''])[0], 'w:val'))
  return { index, art: 'text', name, wert: '', angekreuzt: false, vorgabe: attr((text.match(/<w:default\b[^>]*>/) || [''])[0], 'w:val') ?? '', maxLaenge: Number.isFinite(max) && max > 0 ? max : null, optionen: [], kontext: { ...leer } }
}

const textVon = (b: Block | undefined): string => (!b ? '' : b.art === 'absatz' ? b.inhalt.map((i) => (i.t === 'text' ? i.text : i.t === 'umbruch' ? ' ' : '')).join('') : b.zeilen.map((z) => z.map((c) => c.bloecke.map(textVon).join(' ')).join(' ')).join(' ')).replace(/\s+/g, ' ').trim()

/** Liest das Formular aus word/document.xml. */
export function leseFormular(documentXml: string): Formular {
  const felder: Feld[] = []
  const wurzel: Block[] = []
  // Stapel der Behälter: Dokument, Tabellenzelle …
  const behaelter: Block[][] = [wurzel]
  const tabellen: Tabelle[] = []
  let absatz: Absatz | null = null
  let fett = false, inRPr = false, inPPr = false, inText = false, ueberspringe = 0
  // Feldzustände (auch verschachtelt): Formularfeld? und ob schon hinter „separate“
  const feldStapel: { feld: Feld | null; ergebnis: boolean }[] = []
  const aktiv = () => feldStapel[feldStapel.length - 1]
  const schreibe = (text: string) => {
    const f = aktiv()
    if (f?.feld && f.ergebnis) { f.feld.wert += text; return }
    if (f?.feld && !f.ergebnis) return
    if (!absatz || !text) return
    const letzter = absatz.inhalt[absatz.inhalt.length - 1]
    if (letzter && letzter.t === 'text' && letzter.fett === fett) letzter.text += text
    else absatz.inhalt.push({ t: 'text', text, fett })
  }

  const re = /<w:ffData>([\s\S]*?)<\/w:ffData>|<(\/?)((?:w|mc):[A-Za-z0-9]+)\b([^>]*?)(\/?)>|([^<]+)/g
  let m: RegExpExecArray | null
  let offenesFeld: Feld | null = null
  while ((m = re.exec(documentXml))) {
    if (m[1] !== undefined) { if (!ueberspringe) { offenesFeld = leseFeldDaten(m[1], felder.length); felder.push(offenesFeld) } continue }
    if (m[6] !== undefined) { if (inText && !ueberspringe) schreibe(entschluessle(m[6])); continue }
    const zu = m[2] === '/', tag = m[3], rest = m[4], leerTag = m[5] === '/'
    // gelöschter Text (Änderungsverfolgung) und die Ersatzdarstellung von Textfeldern werden nicht gelesen
    if (tag === 'w:del' || tag === 'mc:Fallback' || tag === 'w:delText') { if (!leerTag) ueberspringe += zu ? -1 : 1; continue }
    if (ueberspringe) continue
    switch (tag) {
      case 'w:p':
        if (leerTag) { behaelter[behaelter.length - 1].push({ art: 'absatz', inhalt: [] }); break }
        if (!zu) { absatz = { art: 'absatz', inhalt: [] }; behaelter[behaelter.length - 1].push(absatz); const f = aktiv(); if (f?.feld && f.ergebnis && f.feld.wert) f.feld.wert += '\n' }
        else absatz = null
        break
      case 'w:tbl':
        if (!zu) { const t: Tabelle = { art: 'tabelle', zeilen: [] }; behaelter[behaelter.length - 1].push(t); tabellen.push(t) } else tabellen.pop()
        break
      case 'w:tr': if (!zu && !leerTag) tabellen[tabellen.length - 1]?.zeilen.push([]); break
      case 'w:tc':
        if (!zu && !leerTag) { const z: Zelle = { bloecke: [], spanne: 1 }; const t = tabellen[tabellen.length - 1]; t?.zeilen[t.zeilen.length - 1]?.push(z); behaelter.push(z.bloecke) }
        else if (zu && behaelter.length > 1) behaelter.pop()
        break
      case 'w:gridSpan': { const t = tabellen[tabellen.length - 1], zeile = t?.zeilen[t.zeilen.length - 1], z = zeile?.[zeile.length - 1]; const n = Number(attr(`<x${rest}>`, 'w:val')); if (z && n > 1) z.spanne = n; break }
      case 'w:pPr': inPPr = !zu && !leerTag; break
      case 'w:r': if (!zu) fett = false; break
      case 'w:rPr': inRPr = !zu && !leerTag; break
      case 'w:b': if (inRPr && !inPPr) fett = istAn(`<x${rest}>`); break
      case 'w:t': inText = !zu && !leerTag; break
      case 'w:tab': if (!inPPr) schreibe(' '); break
      case 'w:br': case 'w:cr': { const f = aktiv(); if (f?.feld) { if (f.ergebnis) f.feld.wert += '\n' } else if (absatz) absatz.inhalt.push({ t: 'umbruch' }); break }
      case 'w:noBreakHyphen': schreibe('-'); break
      case 'w:fldChar': {
        const typ = attr(`<x${rest}>`, 'w:fldCharType')
        if (typ === 'begin') { feldStapel.push({ feld: null, ergebnis: false }); offenesFeld = null }
        else if (typ === 'separate') { const f = aktiv(); if (f) f.ergebnis = true }
        else if (typ === 'end') { feldStapel.pop(); offenesFeld = null }
        break
      }
      default: break
    }
    // Die Felddaten stehen innerhalb des „begin“-Zeichens: nach dem Lesen dem offenen Feld zuordnen und im Absatz vermerken
    if (offenesFeld && tag === 'w:fldChar' && zu) {
      const f = aktiv()
      if (f && !f.feld) { f.feld = offenesFeld; if (absatz) absatz.inhalt.push({ t: 'feld', index: offenesFeld.index }) }
      offenesFeld = null
    }
  }

  for (const f of felder) {
    if (f.art !== 'text') continue
    f.wert = f.wert.replace(/\n+$/, '')
    if (nurLeer(f.wert) || f.wert === f.vorgabe) f.wert = ''
  }
  setzeKontext(wurzel, felder, '', '', '')
  return { bloecke: wurzel, felder }
}

/** Trägt je Feld ein, was davor, danach, im Absatz darüber/darunter, in den Zellen links und rechts und in der Zeile darüber steht. */
function setzeKontext(bloecke: Block[], felder: Feld[], links: string, oben: string, rechts: string) {
  bloecke.forEach((b, i) => {
    if (b.art === 'absatz') {
      const davorAbs = textVon(bloecke.slice(0, i).reverse().find((x) => textVon(x)))
      const danachAbs = textVon(bloecke.slice(i + 1).find((x) => textVon(x)))
      b.inhalt.forEach((teil, n) => {
        if (teil.t !== 'feld') return
        const seite = (liste: Inhalt[]) => liste.map((x) => (x.t === 'text' ? x.text : ' ')).join('').replace(/\s+/g, ' ').trim()
        const f = felder[teil.index]
        if (f) f.kontext = { davor: seite(b.inhalt.slice(0, n)), danach: seite(b.inhalt.slice(n + 1)), absatzDavor: davorAbs, absatzDanach: danachAbs, links, rechts, oben }
      })
      return
    }
    b.zeilen.forEach((zeile, z) => zeile.forEach((zelle, s) => {
      const l = zeile.slice(0, s).reverse().map((c) => c.bloecke.map(textVon).join(' ').trim()).find(Boolean) ?? ''
      // Spalte über Zellbreiten bestimmen (verbundene Zellen zählen mehrfach)
      const spalte = zeile.slice(0, s).reduce((a, c) => a + c.spanne, 0)
      let o = ''
      for (let r = z - 1; r >= 0 && !o; r--) { let pos = 0; for (const c of b.zeilen[r]) { if (pos <= spalte && spalte < pos + c.spanne) { o = c.bloecke.map(textVon).join(' ').trim(); break } pos += c.spanne } }
      // rechts: die Texte der folgenden Zellen der Zeile, mit „ | “ getrennt (bei Ankreuzlisten steht die Beschriftung rechts vom Kästchen)
      const r = zeile.slice(s + 1).map((c) => c.bloecke.map(textVon).join(' ').trim()).filter(Boolean).join(' | ')
      setzeKontext(zelle.bloecke, felder, l, o, r)
    }))
  })
}

export type FeldWerte = Record<number, string | boolean>

/**
 * Schreibt Werte in die Formularfelder und gibt das neue word/document.xml zurück. Felder ohne Eintrag in `werte` bleiben unverändert.
 * Textfeld: Text (Zeilenumbrüche erlaubt); leerer Text stellt die Vorgabe des Formulars wieder her. Ankreuzfeld: true/false. Liste: Text der Option.
 */
export function fuelleFormular(documentXml: string, werte: FeldWerte): string {
  // Positionen aller Felder in der Reihenfolge des Dokuments (dieselbe Zählung wie leseFormular; Felder in gelöschtem Text gibt es in Formblättern nicht)
  const stellen: { von: number; bis: number }[] = []
  const re = /<w:ffData>[\s\S]*?<\/w:ffData>/g
  let m: RegExpExecArray | null
  while ((m = re.exec(documentXml))) stellen.push({ von: m.index, bis: m.index + m[0].length })
  let xml = documentXml
  // von hinten nach vorn, damit die vorderen Positionen gültig bleiben
  for (let i = stellen.length - 1; i >= 0; i--) {
    if (!(i in werte)) continue
    const wert = werte[i], { von, bis } = stellen[i]
    const ff = xml.slice(von, bis)
    const naechstesFeld = i + 1 < stellen.length ? stellen[i + 1].von : xml.length
    if (/<w:checkBox\b/.test(ff)) {
      const an = wert === true || wert === 'true' || wert === '1'
      const neu = ff.replace(/<w:checked\b[^>]*\/>/g, '').replace(/<\/w:checkBox>/, `${an ? '<w:checked/>' : '<w:checked w:val="0"/>'}</w:checkBox>`).replace(/<w:checkBox\s*\/>/, `<w:checkBox>${an ? '<w:checked/>' : '<w:checked w:val="0"/>'}</w:checkBox>`)
      xml = xml.slice(0, von) + neu + xml.slice(bis)
      continue
    }
    if (/<w:ddList\b/.test(ff)) {
      const optionen = [...ff.matchAll(/<w:listEntry\b[^>]*>/g)].map((x) => attr(x[0], 'w:val') ?? '')
      const nr = optionen.indexOf(String(wert))
      if (nr < 0) continue
      const neu = ff.replace(/<w:result\b[^>]*\/>/g, '').replace(/<w:ddList>/, `<w:ddList><w:result w:val="${nr}"/>`)
      xml = xml.slice(0, von) + neu + xml.slice(bis)
      continue
    }
    // Textfeld: Ergebnis steht zwischen dem Lauf mit „separate“ und dem Lauf mit „end“
    const vorgabe = attr((ff.match(/<w:default\b[^>]*>/) || [''])[0], 'w:val') ?? ''
    const text = String(wert ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    const inhalt = text === '' ? (vorgabe || '     ') : text
    const endeMarke = xml.indexOf('w:fldCharType="end"', bis)
    if (endeMarke < 0 || endeMarke > naechstesFeld) continue
    const endLauf = Math.max(xml.lastIndexOf('<w:r>', endeMarke), xml.lastIndexOf('<w:r ', endeMarke))
    if (endLauf < bis) continue
    const trennMarke = xml.indexOf('w:fldCharType="separate"', bis)
    const lauf = (rPr: string) => `<w:r>${rPr}<w:t xml:space="preserve">${inhalt.split('\n').map(verschluessle).join('</w:t><w:br/><w:t xml:space="preserve">')}</w:t></w:r>`
    if (trennMarke < 0 || trennMarke > endLauf) {
      // Feld ohne Ergebnis: Trennzeichen und Ergebnis vor dem Ende einfügen
      xml = xml.slice(0, endLauf) + '<w:r><w:fldChar w:fldCharType="separate"/></w:r>' + lauf('') + xml.slice(endLauf)
      continue
    }
    const ergebnisVon = xml.indexOf('</w:r>', trennMarke) + '</w:r>'.length
    if (ergebnisVon < '</w:r>'.length || ergebnisVon > endLauf) continue
    const bereich = xml.slice(ergebnisVon, endLauf)
    // Schrift des bisherigen Ergebnisses übernehmen; nur die Läufe werden ersetzt, Absatzgrenzen im Ergebnis bleiben stehen
    const rPr = (bereich.match(/<w:rPr>[\s\S]*?<\/w:rPr>/) || xml.slice(von - 400 < 0 ? 0 : von - 400, von).match(/<w:rPr>[\s\S]*?<\/w:rPr>(?![\s\S]*<w:rPr>)/) || [''])[0].replace(/<w:noProof\s*\/>/g, '')
    let erster = true
    const ersetzt = bereich.replace(/<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g, () => { if (erster) { erster = false; return lauf(rPr) } return '' })
    xml = xml.slice(0, ergebnisVon) + (erster ? lauf(rPr) + bereich : ersetzt) + xml.slice(endLauf)
  }
  return xml
}
