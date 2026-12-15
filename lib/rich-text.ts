// ============================================================
// SCAFFOLD OS – Einfache Textformatierung für Angebotstexte (reine Logik)
//
// Der Text bleibt einfacher Text mit Markierungen: [b]fett[/b], [i]kursiv[/i], [u]unterstrichen[/u] und die Farben
// [rot] [blau] [gruen] [orange] (je mit [/…] beendet). Verschachteln ist erlaubt. Ohne Markierungen ändert sich nichts.
// Gedruckt wird das im PDF (drawRich), angezeigt auf der Kundenseite (components/RichText) und in der Maske über die Knöpfe
// (umschliesse). Unbekannte oder nicht geschlossene Markierungen schaden nicht.
// ============================================================

export type Farbe = 'rot' | 'blau' | 'gruen' | 'orange'
export const FARBEN: Record<Farbe, [number, number, number]> = { rot: [220, 38, 38], blau: [29, 78, 216], gruen: [22, 163, 74], orange: [217, 72, 15] }
export const FARB_NAMEN: Record<Farbe, string> = { rot: 'Rot', blau: 'Blau', gruen: 'Grün', orange: 'Orange' }
export type Format = 'b' | 'i' | 'u' | Farbe
const TAG = /\[(\/?)(b|i|u|rot|blau|gruen|orange)\]/g

export interface Span { text: string; b?: boolean; i?: boolean; u?: boolean; farbe?: Farbe }

/** Zerlegt den Text in Abschnitte mit Format. */
export function parseRich(text: string): Span[] {
  const aus: Span[] = []
  const offen = { b: 0, i: 0, u: 0 }
  const farben: Farbe[] = []
  let pos = 0
  const add = (t: string) => {
    if (!t) return
    aus.push({ text: t, ...(offen.b ? { b: true } : {}), ...(offen.i ? { i: true } : {}), ...(offen.u ? { u: true } : {}), ...(farben.length ? { farbe: farben[farben.length - 1] } : {}) })
  }
  for (const m of String(text ?? '').matchAll(TAG)) {
    add(text.slice(pos, m.index))
    pos = (m.index ?? 0) + m[0].length
    const schliessen = m[1] === '/'
    const name = m[2]
    if (name === 'b' || name === 'i' || name === 'u') offen[name] = Math.max(0, offen[name] + (schliessen ? -1 : 1))
    else if (schliessen) { const k = farben.lastIndexOf(name as Farbe); if (k >= 0) farben.splice(k, 1) }
    else farben.push(name as Farbe)
  }
  add(text.slice(pos))
  return aus
}

/** Text ohne Markierungen (für Mail, Vorschau, Suche). */
export function ohneFormat(text: string): string { return String(text ?? '').replace(TAG, '') }

/** Umschließt die Markierung im Feld: mit Auswahl um den Text, ohne Auswahl wird ein leeres Paar mit Cursor dazwischen eingefügt. */
export function umschliesse(text: string, start: number, ende: number, format: Format): { text: string; start: number; ende: number } {
  const a = Math.max(0, Math.min(start, ende)), b = Math.min(text.length, Math.max(start, ende))
  const auf = `[${format}]`, zu = `[/${format}]`
  return { text: text.slice(0, a) + auf + text.slice(a, b) + zu + text.slice(b), start: a + auf.length, ende: b + auf.length }
}

/** Fügt Text an der Cursorposition ein (bei Absätzen mit Leerzeile davor/danach, wenn schon Text da ist). */
export function fuegeEin(text: string, pos: number, einzufuegen: string): { text: string; cursor: number } {
  const p = Math.max(0, Math.min(pos, text.length))
  const davor = text.slice(0, p), danach = text.slice(p)
  const vorn = davor && !davor.endsWith('\n\n') ? (davor.endsWith('\n') ? '\n' : '\n\n') : ''
  const hinten = !danach ? '' : danach.startsWith('\n\n') ? '' : danach.startsWith('\n') ? '\n' : '\n\n'
  const neu = davor + vorn + einzufuegen + hinten + danach
  return { text: neu, cursor: (davor + vorn + einzufuegen).length }
}

// ─── PDF ───

export interface Stueck { text: string; b?: boolean; i?: boolean; u?: boolean; farbe?: Farbe }
/** Eine Zeile; leer = Leerzeile (Absatz). */
export type RichZeile = Stueck[]

/** Minimal, was jsPDF hier können muss (zum Messen): Schrift setzen und Breite lesen. */
export interface Messer { setFont: (name: string, style: string) => unknown; getTextWidth: (t: string) => number }

const stil = (s: Omit<Stueck, 'text'>) => (s.b && s.i ? 'bolditalic' : s.b ? 'bold' : s.i ? 'italic' : 'normal')

/** Bricht den Text auf Zeilen der Breite maxB (mm) um. Der Zeilenumbruch im Text bleibt erhalten; zu lange Wörter werden getrennt. */
export function umbrechen(doc: Messer, text: string, maxB: number): RichZeile[] {
  const zeilen: RichZeile[] = [[]]
  let breite = 0
  const neueZeile = () => { zeilen.push([]); breite = 0 }
  const setze = (s: Span, wort: string) => {
    const st = { b: s.b, i: s.i, u: s.u, farbe: s.farbe }
    doc.setFont('helvetica', stil(st))
    const w = doc.getTextWidth(wort)
    const zeile = zeilen[zeilen.length - 1]
    zeile.push({ text: wort, ...st })
    breite += w
    return w
  }
  for (const s of parseRich(text)) {
    doc.setFont('helvetica', stil(s))
    // in Wörter (mit Leerzeichen dahinter) und Zeilenumbrüche zerlegen
    for (const teil of s.text.split(/(\n)/)) {
      if (teil === '\n') { neueZeile(); continue }
      for (const wort of teil.match(/\S+\s*|\s+/g) ?? []) {
        doc.setFont('helvetica', stil(s))
        const w = doc.getTextWidth(wort.replace(/\s+$/, ''))
        if (breite + w > maxB && breite > 0) neueZeile()
        if (w > maxB) {
          // einzelnes Wort länger als die Zeile: zeichenweise trennen
          let rest = wort
          while (rest) {
            let n = rest.length
            while (n > 1 && doc.getTextWidth(rest.slice(0, n)) > maxB - breite) n--
            setze(s, rest.slice(0, n)); rest = rest.slice(n)
            if (rest) neueZeile()
          }
        } else setze(s, wort)
      }
    }
  }
  // Leerzeichen am Zeilenende entfernen (verschiebt nichts, nur sauberer)
  for (const z of zeilen) { const l = z[z.length - 1]; if (l) l.text = l.text.replace(/\s+$/, ''); while (z.length && !z[z.length - 1].text) z.pop() }
  return zeilen
}

export interface Zeichner extends Messer {
  text: (t: string, x: number, y: number) => unknown
  setTextColor: (r: number, g: number, b: number) => unknown
  setDrawColor: (r: number, g: number, b: number) => unknown
  setLineWidth: (w: number) => unknown
  line: (x1: number, y1: number, x2: number, y2: number) => unknown
}

/** Zeichnet eine umbrochene Zeile ab (x, y); danach sind Schrift und Farbe wieder Normal/Grundfarbe. */
export function zeichneZeile(doc: Zeichner, zeile: RichZeile, x: number, y: number, grund: [number, number, number] = [15, 23, 42]) {
  let cx = x
  for (const s of zeile) {
    doc.setFont('helvetica', stil(s))
    const f = s.farbe ? FARBEN[s.farbe] : grund
    doc.setTextColor(f[0], f[1], f[2])
    doc.text(s.text, cx, y)
    const w = doc.getTextWidth(s.text)
    if (s.u) { doc.setDrawColor(f[0], f[1], f[2]); doc.setLineWidth(0.2); doc.line(cx, y + 0.7, cx + w, y + 0.7) }
    cx += w
  }
  doc.setFont('helvetica', 'normal'); doc.setTextColor(grund[0], grund[1], grund[2])
}
