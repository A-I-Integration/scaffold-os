// ============================================================
// SCAFFOLD OS – GAEB 90 (Dateiendung D83): Leistungsverzeichnis der Ausschreibung lesen
//
// GAEB 90 ist zeilenorientiert: Sätze zu 80 Zeichen, Satzart in Spalte 1-2, Satznummer in Spalte 75-80, die Kennung „90“ in Spalte 72-73
// des Satzes 00. gaeb90NachXml macht daraus ein GAEB-XML (X83) mit denselben Titeln und Positionen, damit Anzeige, Kalkulation und
// Rückgabe (X84) wie bei XML-Ausschreibungen laufen.
//
// Gesichert (Beschreibungen von GAEB-Schnittstellen): Satzlänge 80, Satznummer Spalte 75-80 fortlaufend, 00 mit Kennung 90 (Spalte 72-73),
// 11/12 Gliederung (Beginn/Bezeichnung), 21 Position, 25 Kurztext, 26 Langtext, 31 Ende der Gliederung, 99 Dateiende.
// Aus einem Beispiel einer D83-Datei abgeleitet, NICHT gegen die amtliche Spezifikation geprüft: in Satz 21 stehen hinter der Ordnungszahl
// die Menge (11 Ziffern, davon 3 Nachkommastellen) und unmittelbar danach die Einheit (4 Zeichen). Deshalb wird die Lage der Menge aus der Datei
// selbst bestimmt und muss bei allen Positionen gleich sein; sonst bricht das Lesen mit einer Meldung ab, statt falsche Werte zu liefern.
// Nicht ausgewertet: Preise, Hinweise (20), Los-Aufbau, Wahl-/Bedarfskennzeichen. Zeichensatz: DOS (Codepage 437/850) oder Windows-1252.
// ============================================================

const SATZ = 80
const TEXT_VON = 2, TEXT_BIS = 74

/** Zerlegt die Datei in Sätze: nach Zeilenumbrüchen, sonst nach je 80 Zeichen. */
function saetze(text: string): string[] {
  const roh = /[\r\n]/.test(text) ? text.split(/\r\n|\n|\r/) : text.match(new RegExp(`.{1,${SATZ}}`, 'gs')) ?? []
  return roh.filter((z) => z.trim() !== '').map((z) => z.padEnd(SATZ, ' '))
}

/** Sieht die Datei nach GAEB 90 aus (Satz 00 mit „90“ in Spalte 72-73)? */
export function istGaeb90Text(text: string): boolean {
  if (/<GAEB\b|<\?xml/.test(text.slice(0, 2000))) return false
  return saetze(text.slice(0, 4000)).slice(0, 40).some((z) => z.startsWith('00') && z.slice(71, 73) === '90')
}
export function istGaeb90(daten: Uint8Array): boolean { return istGaeb90Text(dekodiereGaeb90(daten.slice(0, 4000))) }

// DOS-Codepage 437/850: nur die Zeichen, die in Leistungsverzeichnissen vorkommen (ä ö ü Ä Ö Ü ß é è à â ê ô ° ² ³ ± ½ µ §)
const DOS: Record<number, string> = { 0x80: 'Ç', 0x81: 'ü', 0x82: 'é', 0x83: 'â', 0x84: 'ä', 0x85: 'à', 0x87: 'ç', 0x88: 'ê', 0x8a: 'è', 0x8e: 'Ä', 0x94: 'ö', 0x99: 'Ö', 0x9a: 'Ü', 0xe1: 'ß', 0xe6: 'µ', 0xf1: '±', 0xf8: '°', 0xfd: '²', 0xfc: '³', 0xab: '½' }
/** Bytes → Text: Windows-1252, wenn dessen Umlaute überwiegen, sonst DOS-Zeichensatz. */
export function dekodiereGaeb90(daten: Uint8Array): string {
  let ansi = 0, dos = 0
  for (const b of daten) { if ([0xe4, 0xf6, 0xfc, 0xc4, 0xd6, 0xdc, 0xdf].includes(b)) ansi++; if ([0x84, 0x94, 0x81, 0x8e, 0x99, 0x9a, 0xe1].includes(b)) dos++ }
  if (ansi >= dos) return new TextDecoder('windows-1252').decode(daten)
  let aus = ''
  for (const b of daten) aus += b < 0x80 ? String.fromCharCode(b) : DOS[b] ?? '?'
  return aus
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const textteil = (z: string) => z.slice(TEXT_VON, TEXT_BIS).replace(/\s+$/, '')
/** Ordnungszahl-Teile aus dem Bereich hinter der Satzart; ein abschließendes Kennzeichen aus 1-3 Großbuchstaben (z. B. „NNN“) gehört nicht dazu. */
function ozTeile(roh: string): string[] {
  const t = roh.trim().split(/\s+/).filter(Boolean)
  if (t.length > 1 && /^[A-Z]{1,3}$/.test(t[t.length - 1])) t.pop()
  return t
}

interface Pos { oz: string[]; menge: number; einheit: string; kurz: string[]; lang: string[] }
interface Gruppe { oz: string[]; text: string; kinder: (Gruppe | Pos)[] }

/** Wandelt eine GAEB-90-Datei (Text) in GAEB-XML (X83). Wirft mit verständlicher Meldung, wenn die Datei nicht eindeutig lesbar ist. */
export function gaeb90NachXml(text: string): string {
  const alle = saetze(text)
  if (!alle.some((z) => z.startsWith('00') && z.slice(71, 73) === '90')) throw new Error('Das ist keine GAEB-90-Datei (Satz 00 mit Kennung 90 fehlt).')
  // Satznummern (Spalte 75-80) müssen lückenlos hochzählen; sonst ist die Datei beschädigt oder anders aufgebaut als erwartet
  const nummern = alle.map((z) => z.slice(74, 80).trim())
  if (nummern.some((n) => !/^\d+$/.test(n))) throw new Error('Die GAEB-90-Datei hat nicht den erwarteten Aufbau (Satznummern in Spalte 75-80 fehlen).')
  for (let i = 1; i < nummern.length; i++) if (Number(nummern[i]) !== Number(nummern[i - 1]) + 1) throw new Error(`Die GAEB-90-Datei ist beschädigt: Die Satznummern brechen bei Satz ${nummern[i - 1]} ab.`)
  if (!alle.some((z) => z.startsWith('99'))) throw new Error('Die GAEB-90-Datei ist unvollständig (Endsatz 99 fehlt).')

  // Lage der Menge in Satz 21: aus der Datei bestimmen und bei allen Positionen gleich verlangen
  const posSaetze = alle.filter((z) => z.startsWith('21'))
  const mengenStart = (z: string) => { const m = /(?<![\d])\d{11}(?=\S)/.exec(z.slice(2, TEXT_BIS)); return m ? m.index + 2 : -1 }
  if (!posSaetze.length) throw new Error('In der GAEB-90-Datei wurden keine Positionen (Satz 21) gefunden.')
  const starts = new Set(posSaetze.map(mengenStart))
  if (starts.size !== 1 || starts.has(-1)) throw new Error('Der Aufbau der Positionszeilen (Satz 21) in dieser GAEB-90-Datei ist nicht eindeutig lesbar. Bitte die Ausschreibung als XML (X83) anfordern.')
  const ms = [...starts][0]

  let projekt = '', bezeichnung = ''
  const wurzel: Gruppe = { oz: [], text: '', kinder: [] }
  const stapel: Gruppe[] = [wurzel]
  let pos: Pos | null = null
  let letzterTitel: Gruppe | null = null
  for (const z of alle) {
    const art = z.slice(0, 2)
    if (art === '01' && !projekt) projekt = z.slice(2, 32).trim()
    else if (art === '02' && !bezeichnung) bezeichnung = textteil(z).trim()
    else if (art === '11') { const g: Gruppe = { oz: ozTeile(z.slice(2, TEXT_BIS)), text: '', kinder: [] }; stapel[stapel.length - 1].kinder.push(g); stapel.push(g); letzterTitel = g; pos = null }
    else if (art === '12' && letzterTitel && !letzterTitel.text) letzterTitel.text = textteil(z).trim()
    else if (art === '31') { if (stapel.length > 1) stapel.pop(); pos = null }
    else if (art === '21') {
      const m = /^(\d{11})(.{0,4})/.exec(z.slice(ms, TEXT_BIS))
      pos = { oz: ozTeile(z.slice(2, ms)), menge: Number(m?.[1] ?? 0) / 1000, einheit: (m?.[2] ?? '').trim(), kurz: [], lang: [] }
      stapel[stapel.length - 1].kinder.push(pos)
    }
    else if (art === '25' && pos) pos.kurz.push(textteil(z).trim())
    else if (art === '26' && pos) pos.lang.push(textteil(z.slice(0, 2) + z.slice(2, 5).replace(/^\d{2}[A-Z]$/, '   ') + z.slice(5)).trim())
  }

  const absatz = (zeilen: string[]) => zeilen.filter((x, i, a) => x !== '' || (i > 0 && a[i - 1] !== '')).map((x) => `<p>${esc(x)}</p>`).join('')
  // Der Teil der Ordnungszahl, der nicht schon beim übergeordneten Titel steht
  const eigene = (oz: string[], eltern: string[]) => {
    if (eltern.length && oz.length > eltern.length && eltern.every((t, i) => oz[i] === t)) return oz.slice(eltern.length).join('.')
    // Ausgeschriebene Nummern („02“ → „0201“ → „02010010“): der Elternteil steht als Anfang derselben Zahl
    const kopf = eltern.join('')
    if (kopf && oz.length === 1 && oz[0].length > kopf.length && oz[0].startsWith(kopf)) return oz[0].slice(kopf.length)
    return oz.join('.')
  }
  const schreibeKinder = (g: Gruppe): string => {
    let xml = '', pend = ''
    const leere = () => { if (pend) { xml += `<Itemlist>${pend}</Itemlist>`; pend = '' } }
    for (const k of g.kinder) {
      if ('kinder' in k) { leere(); xml += `<BoQCtgy RNoPart="${esc(eigene(k.oz, g.oz))}"><LblTx>${absatz([k.text])}</LblTx><BoQBody>${schreibeKinder(k)}</BoQBody></BoQCtgy>` }
      else pend += `<Item RNoPart="${esc(eigene(k.oz, g.oz))}"><Qty>${k.menge.toFixed(3)}</Qty><QU>${esc(k.einheit)}</QU><Description><CompleteText><OutlineText><OutlTxt><TextOutlTxt>${absatz(k.kurz)}</TextOutlTxt></OutlTxt></OutlineText><DetailTxt><Text>${absatz(k.lang)}</Text></DetailTxt></CompleteText></Description></Item>`
    }
    leere()
    return xml
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<GAEB><GAEBInfo><Version>3.1</Version></GAEBInfo><PrjInfo><LblPrj>${esc(projekt)}</LblPrj><Cur>EUR</Cur></PrjInfo><Award><DP>83</DP><BoQ><BoQInfo><Name>${esc(bezeichnung)}</Name></BoQInfo><BoQBody>${schreibeKinder(wurzel)}</BoQBody></BoQ></Award></GAEB>`
}
