// ============================================================
// SCAFFOLD OS – DXF-Linien lesen: Gebäudeumriss aus einer CAD-Zeichnung (Grundriss)
//
// Reine Funktionen, keine KI, kein Netz. Ablauf:
//   1. DXF (ASCII) lesen: LINE, LWPOLYLINE, POLYLINE/VERTEX aus dem Modellbereich (ENTITIES), dazu TEXT/MTEXT.
//   2. Ebenen: Rauschen (Bemaßung, Achsen, Möbel, Rahmen …) wird nach Ebenennamen ignoriert. Sind die Namen
//      nicht eindeutig, wird ALLE Geometrie gelesen.
//   3. Linien zu geschlossenen Umrissen verbinden (Lückentoleranz), Außenkontur der größten Figur bestimmen.
//   4. Ecken erkennen – mit den vorhandenen Umriss-Funktionen (cad-umriss.ts: Kanten, Außen-/Innenecken, Prüfung).
//   5. Rechtwinklige Umrisse in Streifen zerlegen: dasselbe Teile-Modell wie bei OBJ/STL/PLY (GebaeudeTeil,
//      quelle: 'dxf'), damit Abschnitte, Gerüst, Komponenten-Plan und Statiker-Paket unverändert laufen.
//
// Höhen erfindet dieser Leser nie. Reihenfolge: (a) eindeutig beschriftete Höhe im Plantext
// (deterministicFromText, die Zahl muss wörtlich im Text stehen), (b) Eingabe der Person (mitHoehen),
// (c) leer lassen, Teil bekommt hinweis „Höhe ergänzen“.
//
// Ist kein geschlossener, brauchbarer Umriss zu finden, kommt { ok: false, fallbackKi: true } zurück – der
// Aufrufer nimmt dann den bisherigen Weg (Beschriftungen/KI) unverändert. Das Ergebnis ist ein VORSCHLAG.
// ============================================================
import { hauptrichtung, type Punkt2 } from '@/lib/cad/grundriss-erkennung'
import { EINHEIT_FAKTOR, type Einheit } from '@/lib/cad/modell-import'
import type { GebaeudeTeil } from '@/lib/cad/modell-analyse'
import { deterministicFromText, parsePlanNumber, valueInText } from '@/lib/grundriss-parsing'
import { oeffnungenAusAnsichten, type DxfOeffnungen } from '@/lib/cad/dxf-oeffnungen'
import {
  normalisiereUmriss, pruefeUmriss, umrissEcken, umrissKanten, umrissFlaecheSigned, type UmrissPunkt,
} from '@/lib/calculations/cad-umriss'

export type DxfForm = 'rechteck' | 'l-form' | 'u-form' | 't-form' | 'vieleck'
export const DXF_FORM_NAME: Record<DxfForm, string> = { rechteck: 'Rechteck', 'l-form': 'L-Form', 'u-form': 'U-Form', 't-form': 'T-Form', vieleck: 'Vieleck' }

export interface DxfOptionen {
  /** Einheit der Zeichnung; überschreibt $INSUNITS und die Schätzung */
  einheit?: Einheit
  /** Größte Lücke in Metern, die zwischen zwei Linienenden noch geschlossen wird (Standard 0,1 m) */
  luckeM?: number
  /** Herkunft der Teile (Standard 'dxf'); der IFC-Import nutzt dieselbe Formerkennung mit 'ifc' */
  quelle?: 'dxf' | 'ifc'
}

/** Abbildung Quellkoordinaten (Zeichnung / IFC-Grundriss) → Teile-Raum; damit lässt sich zu jedem Teil sagen, wo es in der Quelle liegt */
export interface DxfAbbildung { mx: number; my: number; theta: number; faktor: number; quer: boolean; mitteX: number; mitteZ: number }

export interface DxfTextAngaben {
  /** Gesamter Plantext (TEXT/MTEXT), bereinigt */
  text: string
  traufhoeheM?: number
  hoeheM?: number
  dachform?: string
  /** Ausdrücklich als Gesamtzahl genannt („Geschosse: 2“, „Fenster: 16“); Angaben je Seite zählen nicht */
  geschosse?: number
  fenster?: number
  tueren?: number
}

export interface DxfUmrissErgebnis {
  ok: true
  /** Außenkontur in Metern (x/z wie im CAD, Umlauf wie normalisiereUmriss) */
  umriss: UmrissPunkt[]
  form: DxfForm
  ecken: number
  innenecken: number
  /** Alle Kanten sind parallel zu zwei senkrechten Achsen */
  rechtwinklig: boolean
  laengeM: number
  breiteM: number
  flaecheM2: number
  drehungGrad: number
  einheit: Einheit | null
  einheitQuelle: 'vorgabe' | 'zeichnung' | 'geschaetzt'
  /** Teile (quelle 'dxf'); null = Form nicht in einfache Teile gliederbar → Umriss verwenden */
  teile: GebaeudeTeil[] | null
  /** Zu jedem Teil die Nummer der Figur, aus der es stammt (0 = Hauptgebäude, 1.. = weitere Figuren in der Reihenfolge ihrer Größe) */
  teileFigur?: number[]
  /** Lage der Teile in der Quelle (nur gesetzt, wenn `teile` gesetzt ist) */
  abbildung?: DxfAbbildung
  /** Anzahl der Figuren, die als Teile übernommen wurden (1 = nur das Hauptgebäude) */
  figuren: number
  textAngaben: DxfTextAngaben
  /** Aus den Ansichten des Blatts gemessen (nur wenn ihre Breite zum Grundriss passt): Wandhöhe und, falls höher, der höchste Punkt (First) */
  ansicht?: { wandhoeheM: number; firstM: number | null }
  /** Fenster und Türen mit ihrer Lage, gelesen aus den Ansichten des Blatts */
  oeffnungen?: DxfOeffnungen
  ebenen: { verwendet: string[]; ignoriert: string[]; modus: 'wand-ebenen' | 'ohne-rauschen' | 'alle' }
  hinweise: string[]
}

export type DxfFehlerGrund = 'keine-datei' | 'keine-geometrie' | 'kein-geschlossener-umriss' | 'umriss-unbrauchbar'

export interface DxfFehlschlag {
  ok: false
  grund: DxfFehlerGrund
  /** true = bisherigen Weg (Beschriftungen/KI) nehmen */
  fallbackKi: true
  /** Plantext, falls vorhanden (damit der Aufrufer weiß: Texte da, Geometrie unbrauchbar) */
  text: string
  hinweise: string[]
}

export type DxfLeseErgebnis = DxfUmrissErgebnis | DxfFehlschlag

// ---------------------------------------------------------------- Lesen

interface Segment { ax: number; ay: number; bx: number; by: number; ebene: string }
/** Polylinie (LWPOLYLINE/POLYLINE) als Ganzes: geschlossene Polylinien sind je eine eigene Figur, auch wenn sie sich berühren */
interface Kette { ebene: string; punkte: { x: number; y: number }[]; geschlossen: boolean }
interface TextOrt { text: string; x: number; y: number }
interface Gelesen {
  segmente: Segment[]
  ketten: Kette[]
  texte: string[]
  /** Texte mit ihrem Einfügepunkt (Zeichnungseinheiten): für Blatt-Titel wie „Grundriss“ oder „Vorderansicht“ */
  textOrte?: TextOrt[]
  insunits: number | null
  bogen: boolean
  ignoriert: Record<string, number>
}

const ZAEHLE_ALS_UNGELESEN = ['ARC', 'CIRCLE', 'SPLINE', 'ELLIPSE', 'INSERT', 'HATCH', 'SOLID', '3DFACE']

function zahl(s: string | undefined): number | null {
  if (s === undefined) return null
  const v = parseFloat(s)
  return Number.isFinite(v) ? v : null
}

function bereinigeText(roh: string[]): string {
  return roh.join('\n')
    .replace(/\\P/g, '\n')
    .replace(/\{(\\[^;]+;)?|\}/g, '')
    .replace(/\\[A-Za-z][^;]*;/g, '')
    .replace(/%%[dD]/g, '°').replace(/%%[cC]/g, 'Ø').replace(/%%[pP]/g, '±')
    .replace(/[ \t]+/g, ' ')
    .trim()
}

/** DXF (ASCII) → Segmente, Texte, Einheit. null = keine DXF-Datei. */
export function leseDxf(inhalt: string): Gelesen | null {
  if (!inhalt || inhalt.startsWith('AutoCAD Binary DXF')) return null
  const zeilen = inhalt.split(/\r\n|\n|\r/)
  type Paar = [number, string]
  type Satz = { typ: string; paare: Paar[] }
  const saetze: Satz[] = []
  let kaputt = 0
  let aktuell: Satz | null = null
  for (let i = 0; i + 1 < zeilen.length; i += 2) {
    const code = Number.parseInt(zeilen[i].trim(), 10)
    const wert = zeilen[i + 1].trim()
    if (!Number.isFinite(code)) { kaputt++; continue }
    if (code === 0) { aktuell = { typ: wert.toUpperCase(), paare: [] }; saetze.push(aktuell) }
    else if (aktuell) aktuell.paare.push([code, wert])
  }
  if (saetze.length < 3 || kaputt > saetze.length * 0.05 + 2) return null
  if (!saetze.some((s) => s.typ === 'SECTION')) return null

  const erste = (s: Satz, c: number) => s.paare.find(([k]) => k === c)?.[1]
  const out: Gelesen = { segmente: [], ketten: [], texte: [], textOrte: [], insunits: null, bogen: false, ignoriert: {} }
  let abschnitt = ''
  let poly: { ebene: string; geschlossen: boolean; punkte: { x: number; y: number }[]; netz: boolean } | null = null

  const kette = (ebene: string, p: { x: number; y: number }[], geschlossen: boolean) => {
    if (p.length >= 2) out.ketten.push({ ebene, punkte: p, geschlossen })
  }

  for (const s of saetze) {
    if (s.typ === 'SECTION') {
      abschnitt = (erste(s, 2) ?? '').toUpperCase()
      if (abschnitt === 'HEADER') {
        for (let i = 0; i < s.paare.length - 1; i++) {
          if (s.paare[i][0] === 9 && s.paare[i][1].toUpperCase() === '$INSUNITS') {
            const v = zahl(s.paare[i + 1][1]); if (v !== null) out.insunits = Math.round(v)
          }
        }
      }
      continue
    }
    if (s.typ === 'ENDSEC') { abschnitt = ''; continue }
    if (abschnitt !== 'ENTITIES') continue   // Modellbereich; Blockdefinitionen (BLOCKS) werden nicht gelesen

    const ebene = erste(s, 8) ?? '0'
    if (s.typ === 'VERTEX' && poly) {
      const x = zahl(erste(s, 10)), y = zahl(erste(s, 20)), f = Math.round(zahl(erste(s, 70)) ?? 0)
      if (x !== null && y !== null && (f & 16) === 0 && (f & 128) === 0) poly.punkte.push({ x, y })
      if (zahl(erste(s, 42))) out.bogen = true
      continue
    }
    if (poly && s.typ !== 'VERTEX') {
      if (!poly.netz) kette(poly.ebene, poly.punkte, poly.geschlossen)
      poly = null
    }
    if (s.typ === 'LINE') {
      const ax = zahl(erste(s, 10)), ay = zahl(erste(s, 20)), bx = zahl(erste(s, 11)), by = zahl(erste(s, 21))
      if (ax !== null && ay !== null && bx !== null && by !== null) out.segmente.push({ ax, ay, bx, by, ebene })
    } else if (s.typ === 'LWPOLYLINE') {
      const p: { x: number; y: number }[] = []
      for (const [k, v] of s.paare) {
        if (k === 10) { const x = zahl(v); if (x !== null) p.push({ x, y: NaN }) }
        else if (k === 20 && p.length > 0) { const y = zahl(v); if (y !== null) p[p.length - 1].y = y }
        else if (k === 42 && zahl(v)) out.bogen = true
      }
      const gut = p.filter((q) => Number.isFinite(q.y))
      kette(ebene, gut, ((Math.round(zahl(erste(s, 70)) ?? 0)) & 1) === 1)
    } else if (s.typ === 'POLYLINE') {
      const f = Math.round(zahl(erste(s, 70)) ?? 0)
      poly = { ebene, geschlossen: (f & 1) === 1, punkte: [], netz: (f & (16 | 64)) !== 0 }
    } else if (s.typ === 'TEXT' || s.typ === 'MTEXT' || s.typ === 'ATTRIB') {
      const teile: string[] = []
      for (const [k, v] of s.paare) if (k === 1 || (s.typ === 'MTEXT' && k === 3)) { out.texte.push(v); teile.push(v) }
      const tx = zahl(erste(s, 10)), ty = zahl(erste(s, 20))
      if (teile.length > 0 && tx !== null && ty !== null) out.textOrte!.push({ text: bereinigeText([teile.join('')]), x: tx, y: ty })
    } else if (ZAEHLE_ALS_UNGELESEN.includes(s.typ)) {
      out.ignoriert[s.typ] = (out.ignoriert[s.typ] ?? 0) + 1
    }
  }
  if (poly && !poly.netz) kette(poly.ebene, poly.punkte, poly.geschlossen)
  out.segmente = out.segmente.filter((g) => Math.hypot(g.bx - g.ax, g.by - g.ay) > 1e-9)
  return out
}

// ---------------------------------------------------------------- Ebenen

const RAUSCHEN = /(bema|ma(ss|ß)(e|kette|linie)?$|^ma(ss|ß)|dim|text|txt|[öo]e?ffnung|opening|dach|roof|schraff|hatch|achs|axis|raster|grid|m[öo]e?bel|furn|t[üu]e?r|door|fenst|window|symbol|rahmen|frame|border|titel|title|plankopf|blatt|legend|defpoints|gel[äa]e?nde|terrain|kote|notiz|note|anno|stair|treppe|hilf|aux|sanit)/i
const WAND = /(wand|w[äa]e?nde|wall|mauer|au(ss|ß)en|outline|umriss|contour|kontur|geb[äa]e?ude|building|footprint|grundriss|geometr|bauk[öo]e?rper|rohbau)/i

// ---------------------------------------------------------------- Linien → Umrisse

/** Außenkonturen aller zusammenhängenden Figuren, größte zuerst. Punkte in Zeichnungseinheiten (y nach oben). */
export function findeUmrisse(segmente: Segment[], tol: number): Punkt2[][] {
  if (segmente.length === 0) return []
  // Linienenden innerhalb der Toleranz zu einem Knoten verschmelzen (Raster-Hash)
  const zelle = Math.max(tol, 1e-9)
  const raster = new Map<string, number[]>()
  const nx: number[] = [], ny: number[] = []
  const knoten = (x: number, y: number): number => {
    const cx = Math.floor(x / zelle), cy = Math.floor(y / zelle)
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const l = raster.get(`${cx + dx},${cy + dy}`)
      if (l) for (const k of l) if (Math.hypot(nx[k] - x, ny[k] - y) <= tol) return k
    }
    const k = nx.length
    nx.push(x); ny.push(y)
    const key = `${cx},${cy}`
    const l = raster.get(key); if (l) l.push(k); else raster.set(key, [k])
    return k
  }
  const kanten = new Set<string>()
  const nachbarn = new Map<number, Set<number>>()
  const verbinde = (a: number, b: number) => {
    if (a === b) return
    const key = a < b ? `${a}-${b}` : `${b}-${a}`
    if (kanten.has(key)) return
    kanten.add(key)
    if (!nachbarn.has(a)) nachbarn.set(a, new Set()); if (!nachbarn.has(b)) nachbarn.set(b, new Set())
    nachbarn.get(a)!.add(b); nachbarn.get(b)!.add(a)
  }
  for (const s of segmente) verbinde(knoten(s.ax, s.ay), knoten(s.bx, s.by))

  // Endstücke (Knoten mit nur einer Verbindung) wiederholt entfernen: offene Ketten, Maßhilfslinien …
  const stapel: number[] = []
  for (const [k, n] of nachbarn) if (n.size < 2) stapel.push(k)
  while (stapel.length) {
    const k = stapel.pop()!
    const n = nachbarn.get(k); if (!n) continue
    for (const m of n) { const nm = nachbarn.get(m); if (nm) { nm.delete(k); if (nm.size < 2) stapel.push(m) } }
    nachbarn.delete(k)
  }
  if (nachbarn.size === 0) return []

  // Zusammenhangskomponenten
  const besucht = new Set<number>()
  const ergebnisse: { pkt: Punkt2[]; flaeche: number }[] = []
  for (const start of nachbarn.keys()) {
    if (besucht.has(start)) continue
    const komp: number[] = []
    const q = [start]; besucht.add(start)
    while (q.length) { const k = q.pop()!; komp.push(k); for (const m of nachbarn.get(k)!) if (!besucht.has(m)) { besucht.add(m); q.push(m) } }
    // Außenrand ablaufen: links-unten beginnen, an jedem Knoten die erste Kante im Uhrzeigersinn ab der Rückrichtung nehmen
    let s0 = komp[0]
    for (const k of komp) if (nx[k] < nx[s0] - 1e-12 || (Math.abs(nx[k] - nx[s0]) <= 1e-12 && ny[k] < ny[s0])) s0 = k
    const weg: number[] = []
    let cur = s0, rueck = Math.PI
    let ersteKante: [number, number] | null = null
    const grenze = komp.length * 6 + 12
    for (let schritt = 0; schritt < grenze; schritt++) {
      let best = -1, bestD = Infinity
      for (const m of nachbarn.get(cur)!) {
        const a = Math.atan2(ny[m] - ny[cur], nx[m] - nx[cur])
        let d = (rueck - a) % (2 * Math.PI); if (d < 0) d += 2 * Math.PI
        if (d < 1e-9) d = 2 * Math.PI
        if (d < bestD) { bestD = d; best = m }
      }
      if (best < 0) break
      if (ersteKante && cur === ersteKante[0] && best === ersteKante[1]) break
      if (!ersteKante) ersteKante = [cur, best]
      weg.push(cur)
      // Stichleitung (hin und zurück) herauskürzen
      if (weg.length >= 3 && weg[weg.length - 1] === weg[weg.length - 3]) { weg.pop(); weg.pop() }
      rueck = Math.atan2(ny[cur] - ny[best], nx[cur] - nx[best])
      cur = best
    }
    if (weg.length < 3) continue
    const pkt: Punkt2[] = weg.map((k) => [nx[k], ny[k]])
    let a = 0
    for (let i = 0; i < pkt.length; i++) { const p = pkt[i], r = pkt[(i + 1) % pkt.length]; a += p[0] * r[1] - r[0] * p[1] }
    if (Math.abs(a) / 2 > 0) ergebnisse.push({ pkt, flaeche: Math.abs(a) / 2 })
  }
  return ergebnisse.sort((a, b) => b.flaeche - a.flaeche).map((e) => e.pkt)
}

/** Fläche eines Punktzuges (Betrag) */
function flaecheVon(pkt: Punkt2[]): number {
  let a = 0
  for (let i = 0; i < pkt.length; i++) { const p = pkt[i], r = pkt[(i + 1) % pkt.length]; a += p[0] * r[1] - r[0] * p[1] }
  return Math.abs(a) / 2
}

/**
 * Alle Figuren der Zeichnung, größte zuerst: jede geschlossene Polylinie ist eine eigene Figur (auch wenn sie eine
 * andere berührt), aus losen Linien und offenen Ketten wird die Außenkontur je zusammenhängender Figur gebildet.
 */
export function findeFiguren(segmente: Segment[], ketten: Kette[], tol: number): Punkt2[][] {
  const ringe: Punkt2[][] = []
  const lose: Segment[] = [...segmente]
  for (const k of ketten) {
    let p: Punkt2[] = k.punkte.map((q) => [q.x, q.y] as Punkt2)
    const n = p.length
    // Startpunkt am Ende wiederholt = geschlossen gezeichnet
    if (n >= 3 && Math.hypot(p[0][0] - p[n - 1][0], p[0][1] - p[n - 1][1]) <= tol) p = p.slice(0, -1)
    const schliesst = (k.geschlossen || p.length !== n) && p.length >= 3
    if (schliesst) { if (flaecheVon(p) > 0) ringe.push(p) }
    else for (let i = 0; i + 1 < n; i++) lose.push({ ax: k.punkte[i].x, ay: k.punkte[i].y, bx: k.punkte[i + 1].x, by: k.punkte[i + 1].y, ebene: k.ebene })
  }
  return [...ringe, ...findeUmrisse(lose.filter((g) => Math.hypot(g.bx - g.ax, g.by - g.ay) > 1e-9), tol)]
    .sort((a, b) => flaecheVon(b) - flaecheVon(a))
}

// ---------------------------------------------------------------- Blatt mit Grundriss und Ansichten
//
// Auf einem Zeichnungsblatt stehen oft mehrere Darstellungen nebeneinander: Grundriss, Vorderansicht, Seitenansicht, Schnitt.
// Für den Gebäudeumriss zählt nur der Grundriss; eine Ansicht ist kein Gebäudeteil, liefert aber die Wandhöhe.
// Erkannt wird das an den Titeln („1. GRUNDRISS“, „Ansicht Nord“, „Schnitt A-A“): jede Figur gehört zum nächstgelegenen Titel.
// Ohne Grundriss-Titel UND Ansichts-Titel bleibt alles beim bisherigen Verhalten.

type BlattArt = 'grundriss' | 'ansicht'
const TITEL_GRUNDRISS = /(grundriss|draufsicht|lageplan|floor ?plan|plan ?view)/i
const TITEL_ANSICHT = /(ansicht|schnitt|fassade|elevation|section)/i

/** Titel einer Darstellung: kurzer Text (Nummer plus höchstens drei Wörter, kein Verweis, kein Hinweissatz) mit dem Schlüsselwort. */
export function blattTitelArt(text: string): BlattArt | null {
  const t = text.replace(/\s+/g, ' ').trim().replace(/^\d+\s*[.)]?\s*/, '')
  // Verweise und Hinweise („Türposition siehe Vorderansicht“, „im Grundriss nur schematisch“) sind keine Titel
  if (!t || t.length > 40 || /[:;!?]/.test(t) || t.split(' ').length > 3 || /\b(siehe|s\.|vgl|see|wie|laut|gem|im|in|der|des|aus|zur|zum|nur)\b/i.test(t)) return null
  if (TITEL_GRUNDRISS.test(t)) return 'grundriss'
  if (TITEL_ANSICHT.test(t)) return 'ansicht'
  return null
}

interface Rahmen { x0: number; x1: number; y0: number; y1: number }
const rahmenVon = (f: Punkt2[]): Rahmen => ({ x0: Math.min(...f.map((p) => p[0])), x1: Math.max(...f.map((p) => p[0])), y0: Math.min(...f.map((p) => p[1])), y1: Math.max(...f.map((p) => p[1])) })

/** Abstand Titel → Figur; ein Titel UNTER der Figur zählt anderthalbfach (Titel stehen meist über ihrer Darstellung). */
function titelAbstand(t: TextOrt, r: Rahmen): number {
  const dx = t.x < r.x0 ? r.x0 - t.x : t.x > r.x1 ? t.x - r.x1 : 0
  const dy = t.y > r.y1 ? t.y - r.y1 : t.y < r.y0 ? (r.y0 - t.y) * 1.5 : 0
  return Math.hypot(dx, dy)
}

/** Teilt die Figuren eines Blatts in Grundriss und Ansichten. null = kein Blatt mit beiden Arten von Titeln (oder kein Grundriss gefunden). */
export function teileBlatt(figuren: Punkt2[][], texte: TextOrt[]): { grundriss: Punkt2[][]; ansichten: Punkt2[][]; ansichtTitel: string[] } | null {
  const titel = texte.map((t) => ({ ort: t, art: blattTitelArt(t.text) })).filter((t): t is { ort: TextOrt; art: BlattArt } => t.art !== null)
  if (!titel.some((t) => t.art === 'grundriss') || !titel.some((t) => t.art === 'ansicht')) return null
  const grundriss: Punkt2[][] = [], ansichten: Punkt2[][] = [], ansichtTitel: string[] = []
  for (const f of figuren) {
    const r = rahmenVon(f)
    const naechster = titel.reduce((b, t) => (titelAbstand(t.ort, r) < titelAbstand(b.ort, r) ? t : b), titel[0])
    if (naechster.art === 'grundriss') grundriss.push(f)
    else { ansichten.push(f); ansichtTitel.push(naechster.ort.text) }
  }
  return grundriss.length > 0 ? { grundriss, ansichten, ansichtTitel } : null
}

export interface AnsichtMass { breiteM: number; wandhoeheM: number; gesamtM: number }

/** Maße einer Ansicht: Breite, Gesamthöhe und Wandhöhe (Länge der senkrechten Außenkanten links und rechts; bei einem Giebel ist das die Traufe). */
export function ansichtMass(figur: Punkt2[], faktor: number): AnsichtMass | null {
  const r = rahmenVon(figur)
  const b = (r.x1 - r.x0) * faktor, h = (r.y1 - r.y0) * faktor
  if (!(b > 0.5) || !(h > 0.5)) return null
  const tol = Math.max(r.x1 - r.x0, r.y1 - r.y0) * 0.002
  const kante = (x: number) => { const ys = figur.filter((p) => Math.abs(p[0] - x) <= tol).map((p) => p[1]); return ys.length >= 2 ? (Math.max(...ys) - Math.min(...ys)) * faktor : 0 }
  const links = kante(r.x0), rechts = kante(r.x1)
  const wand = links > 0.5 && rechts > 0.5 ? Math.min(links, rechts) : Math.max(links, rechts)
  const cm = (v: number) => Math.round(v * 100) / 100
  return wand > 0.5 ? { breiteM: cm(b), wandhoeheM: cm(wand), gesamtM: cm(h) } : null
}

/** Wandhöhe aus den Ansichten, deren Breite zu Länge oder Breite des Grundrisses passt. Mehrere Ansichten: die kleinste Wandhöhe (Giebelseite zeigt die Traufe). */
export function hoeheAusAnsichten(ansichten: Punkt2[][], faktor: number, laengeM: number, breiteM: number): { hoeheM: number; firstM: number | null; anzahl: number; uneinig: boolean } | null {
  const passt = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.05, b * 0.01)
  const masse = ansichten.map((f) => ansichtMass(f, faktor)).filter((m): m is AnsichtMass => m !== null && m.wandhoeheM >= 2 && m.wandhoeheM <= 40 && (passt(m.breiteM, laengeM) || passt(m.breiteM, breiteM)))
  if (masse.length === 0) return null
  const hoeheM = Math.min(...masse.map((m) => m.wandhoeheM))
  const first = Math.max(...masse.map((m) => m.gesamtM))
  return { hoeheM, firstM: first > hoeheM + 0.05 ? first : null, anzahl: masse.length, uneinig: masse.some((m) => m.wandhoeheM > hoeheM + 0.1) }
}

// ---------------------------------------------------------------- Geometrie-Helfer

const GRAD = Math.PI / 180
const r2 = (v: number) => Math.round(v * 100) / 100

/** Doppelte Punkte und Punkte auf einer Geraden (Abweichung < 1,5°) entfernen. */
function ohneGerade(p: UmrissPunkt[]): UmrissPunkt[] {
  const q = p.filter((a, i) => { const b = p[(i + 1) % p.length]; return Math.hypot(b.x - a.x, b.z - a.z) > 1e-6 })
  let geaendert = true
  while (geaendert && q.length > 3) {
    geaendert = false
    for (let i = 0; i < q.length; i++) {
      const a = q[(i + q.length - 1) % q.length], b = q[i], c = q[(i + 1) % q.length]
      const ux = b.x - a.x, uz = b.z - a.z, vx = c.x - b.x, vz = c.z - b.z
      const lu = Math.hypot(ux, uz), lv = Math.hypot(vx, vz)
      if (lu < 1e-9 || lv < 1e-9) { q.splice(i, 1); geaendert = true; break }
      const kreuz = (ux * vz - uz * vx) / (lu * lv), punkt = (ux * vx + uz * vz) / (lu * lv)
      if (Math.abs(kreuz) < Math.sin(1.5 * GRAD) && punkt > 0) { q.splice(i, 1); geaendert = true; break }
    }
  }
  return q
}

/** Vorherrschende Kantenrichtung (längengewichtet, modulo 90°) in Grad, im Bereich (-45, 45]. */
function kantenRichtungGrad(p: UmrissPunkt[]): number {
  let s = 0, c = 0
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length]
    const len = Math.hypot(b.x - a.x, b.z - a.z), w = Math.atan2(b.z - a.z, b.x - a.x)
    s += len * Math.sin(4 * w); c += len * Math.cos(4 * w)
  }
  return Math.atan2(s, c) / 4 / GRAD
}

function drehe(p: UmrissPunkt[], grad: number): UmrissPunkt[] {
  const c = Math.cos(grad * GRAD), s = Math.sin(grad * GRAD)
  return p.map((q) => ({ x: q.x * c + q.z * s, z: -q.x * s + q.z * c }))
}

/** Rechtwinklig machen: alle Kanten waagrecht/senkrecht und abwechselnd. Gibt null, wenn der Umriss nicht rechtwinklig ist. */
function rechtwinkligMachen(p: UmrissPunkt[]): UmrissPunkt[] | null {
  const n = p.length
  if (n < 4 || n % 2 !== 0) return null
  const limit = Math.tan(2.5 * GRAD)
  const waagrecht: boolean[] = []
  for (let i = 0; i < n; i++) {
    const a = p[i], b = p[(i + 1) % n]
    const dx = Math.abs(b.x - a.x), dz = Math.abs(b.z - a.z)
    if (dz <= dx * limit) waagrecht.push(true)
    else if (dx <= dz * limit) waagrecht.push(false)
    else return null
  }
  for (let i = 0; i < n; i++) if (waagrecht[i] === waagrecht[(i + 1) % n]) return null
  const koord = p.map((a, i) => { const b = p[(i + 1) % n]; return waagrecht[i] ? (a.z + b.z) / 2 : (a.x + b.x) / 2 })
  // Ecke i liegt zwischen Kante i-1 und Kante i
  return p.map((_, i) => {
    const vor = (i + n - 1) % n
    const x = waagrecht[i] ? koord[vor] : koord[i]
    const z = waagrecht[i] ? koord[i] : koord[vor]
    return { x, z }
  })
}

interface Streifen { x0: number; x1: number; z0: number; z1: number }

/** Zerlegt einen rechtwinkligen Umriss in senkrechte Streifen mit je einem Abschnitt. null, wenn ein Streifen mehrere hat. */
function streifen(p: UmrissPunkt[]): Streifen[] | null {
  const n = p.length
  const xsRoh = [...new Set(p.map((q) => q.x))].sort((a, b) => a - b)
  const xs: number[] = []
  for (const x of xsRoh) if (xs.length === 0 || x - xs[xs.length - 1] > 0.05) xs.push(x)
  const waag: { x0: number; x1: number; z: number }[] = []
  for (let i = 0; i < n; i++) {
    const a = p[i], b = p[(i + 1) % n]
    if (Math.abs(a.z - b.z) < 1e-6) waag.push({ x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z: a.z })
  }
  const out: Streifen[] = []
  for (let i = 0; i + 1 < xs.length; i++) {
    const xm = (xs[i] + xs[i + 1]) / 2
    const zs = waag.filter((h) => h.x0 < xm && h.x1 > xm).map((h) => h.z).sort((a, b) => a - b)
    if (zs.length !== 2) return null
    const letzter = out[out.length - 1]
    if (letzter && Math.abs(letzter.z0 - zs[0]) < 0.05 && Math.abs(letzter.z1 - zs[1]) < 0.05) letzter.x1 = xs[i + 1]
    else out.push({ x0: xs[i], x1: xs[i + 1], z0: zs[0], z1: zs[1] })
  }
  return out.length > 0 ? out : null
}

const MAX_TEILE = 8

// ---------------------------------------------------------------- Einheit

function einheitAusInsunits(code: number | null): Einheit | null {
  return code === 1 ? 'inch' : code === 4 ? 'mm' : code === 5 ? 'cm' : code === 6 ? 'm' : null
}

/** Schätzt die Einheit aus den Ausmaßen des Umrisses (wie schaetzeEinheit, aber ohne Höhe). Metrisch wird bevorzugt. */
function schaetzeEinheitUmriss(lang: number, kurz: number): { einheit: Einheit; sicher: boolean } | null {
  const strafe: Record<Einheit, number> = { m: 0, cm: 0.05, mm: 0.1, inch: 0.4 }
  const kand = (['m', 'cm', 'mm', 'inch'] as Einheit[]).map((e) => {
    const f = EINHEIT_FAKTOR[e], L = lang * f, B = kurz * f
    return { e, ok: L >= 3 && L <= 300 && B >= 2 && B <= 200, kosten: Math.abs(Math.log(L / 30)) + strafe[e] }
  }).filter((k) => k.ok).sort((a, b) => a.kosten - b.kosten)
  return kand.length === 0 ? null : { einheit: kand[0].e, sicher: kand.length === 1 }
}

// ---------------------------------------------------------------- Hauptfunktion

interface Intern { mx: number; my: number; theta: number; norm: UmrissPunkt[] }
interface Kandidat { ergebnis?: DxfUmrissErgebnis; grund?: string; intern?: Intern }

function formVon(ecken: number, innen: number, ecke: { konvex: boolean }[], rechtwinklig: boolean): DxfForm {
  if (!rechtwinklig) return 'vieleck'
  if (ecken === 4) return 'rechteck'
  if (ecken === 6 && innen === 1) return 'l-form'
  if (ecken === 8 && innen === 2) {
    const idx = ecke.map((e, i) => (e.konvex ? -1 : i)).filter((i) => i >= 0)
    const d = Math.abs(idx[0] - idx[1]); const abstand = Math.min(d, ecke.length - d)
    if (abstand === 1) return 'u-form'
    if (abstand === 3) return 't-form'
  }
  return 'vieleck'
}

interface Platte { fig: number; s: Streifen; quer: boolean }

/**
 * Streifen aller Figuren nebeneinander legen (das Abschnittsmodell kennt nur Teile, die in Längsrichtung aufeinander folgen).
 * Probiert beide Achsen; gewählt wird, was weniger Teile ergibt (bei Gleichstand die längere Ausdehnung in x).
 * null, wenn eine Figur nicht in Streifen zerlegbar ist oder sich Streifen in beiden Achsen überlappen.
 */
function kombiniere(figs: UmrissPunkt[][]): Platte[] | null {
  const versuch = (quer: boolean): Platte[] | null => {
    const alle: Platte[] = []
    for (let f = 0; f < figs.length; f++) {
      const s = streifen(quer ? figs[f].map((a) => ({ x: a.z, z: -a.x })) : figs[f])
      if (!s) return null
      for (const t of s) alle.push({ fig: f, s: t, quer })
    }
    alle.sort((a, b) => a.s.x0 - b.s.x0)
    for (let i = 0; i + 1 < alle.length; i++) if (alle[i].s.x1 > alle[i + 1].s.x0 + 0.05) return null
    return alle
  }
  const a = versuch(false), b = versuch(true)
  if (a && b) {
    const spanA = a[a.length - 1].s.x1 - a[0].s.x0, spanB = b[b.length - 1].s.x1 - b[0].s.x0
    return b.length < a.length || (b.length === a.length && spanB > spanA) ? b : a
  }
  return a ?? b
}

/** Platten → Teile (Länge entlang x, Tiefe quer, Versatz gegenüber der Mitte des Gesamtumrisses, + = vorne) */
function teileAusPlatten(l: Platte[]): { teile: GebaeudeTeil[]; figuren: number[]; mitteX: number; mitteZ: number; quer: boolean } {
  const xMin = l[0].s.x0, xMax = l[l.length - 1].s.x1, mitteX = (xMin + xMax) / 2
  const zMin = Math.min(...l.map((t) => t.s.z0)), zMax = Math.max(...l.map((t) => t.s.z1)), mitteZ = (zMin + zMax) / 2
  const teile = l.map(({ s: t }, i): GebaeudeTeil => {
    const zm = (t.z0 + t.z1) / 2
    const x0 = t.x0 - mitteX, x1 = t.x1 - mitteX, z0 = t.z0 - mitteZ, z1 = t.z1 - mitteZ
    return {
      id: `dxf-${i + 1}`, typ: 'bauteil',
      laengeM: r2(t.x1 - t.x0), tiefeM: r2(t.z1 - t.z0), hoeheM: 0,
      dachForm: 'flachdach', dachHoeheM: 0,
      versatzM: r2(zm - mitteZ), startM: r2(x0),
      grundriss: [{ x: r2(x0), z: r2(z0) }, { x: r2(x1), z: r2(z0) }, { x: r2(x1), z: r2(z1) }, { x: r2(x0), z: r2(z1) }],
      quelle: 'dxf',
      hinweis: 'Höhe ergänzen',
    }
  })
  return { teile, figuren: l.map((t) => t.fig), mitteX, mitteZ, quer: l[0].quer }
}

function bearbeite(rohUmriss: Punkt2[], faktor: number, einheit: Einheit | null, einheitQuelle: DxfUmrissErgebnis['einheitQuelle'], hinweise: string[]): Kandidat {
  // Zeichnung (x, y nach oben) → CAD (x, z); vorne = größeres z = unten im Plan
  // Zuerst zum Nullpunkt verschieben: Lagepläne tragen oft Koordinaten wie 354000 / 5410000 (UTM), die der Umriss-Prüfung (±500 m) nicht passen
  const mx = rohUmriss.reduce((s, a) => s + a[0], 0) / rohUmriss.length, my = rohUmriss.reduce((s, a) => s + a[1], 0) / rohUmriss.length
  let p: UmrissPunkt[] = rohUmriss.map(([x, y]) => ({ x: (x - mx) * faktor, z: -(y - my) * faktor }))
  p = ohneGerade(p)
  if (p.length < 3) return { grund: 'weniger als drei Ecken' }

  const theta = kantenRichtungGrad(p)
  let q = drehe(p, theta)
  const eckig = rechtwinkligMachen(q)
  let rechtwinklig = false
  let drehungGrad = 0
  if (eckig) { q = eckig; rechtwinklig = true; drehungGrad = Math.round(theta * 10) / 10 }
  else { // Schräge Wände: Hauptrichtung wie in grundriss-erkennung.ts bestimmen, nur zur Information
    drehungGrad = Math.round(hauptrichtung(p.map((a) => [a.x, a.z] as Punkt2)) / GRAD * 10) / 10
    q = p
  }
  const norm = normalisiereUmriss(q)
  const fehler = pruefeUmriss(norm)
  if (fehler.length > 0) return { grund: fehler.join(' ') }

  const kanten = umrissKanten(norm), ecken = umrissEcken(kanten)
  const innen = ecken.filter((e) => !e.konvex).length
  const xs = norm.map((a) => a.x), zs = norm.map((a) => a.z)
  const spanX = Math.max(...xs) - Math.min(...xs), spanZ = Math.max(...zs) - Math.min(...zs)
  const flaeche = Math.abs(umrissFlaecheSigned(norm))
  const form = formVon(ecken.length, innen, ecken, rechtwinklig)

  let teile: GebaeudeTeil[] | null = null
  let teileFigur: number[] | undefined
  let abbildung: DxfAbbildung | undefined
  if (rechtwinklig) {
    const k = kombiniere([norm])
    if (!k) hinweise.push('Die Form lässt sich nicht in einfache Gebäudeteile gliedern – der Umriss wird als Ganzes verwendet.')
    else if (k.length > MAX_TEILE) hinweise.push(`Der Umriss hätte ${k.length} Teile (mehr als ${MAX_TEILE}) – er wird als Ganzes verwendet.`)
    else { const t = teileAusPlatten(k); teile = t.teile; teileFigur = t.figuren; abbildung = { mx, my, theta, faktor, quer: t.quer, mitteX: t.mitteX, mitteZ: t.mitteZ } }
  }
  return {
    intern: { mx, my, theta, norm },
    ergebnis: {
      ok: true, umriss: norm, form, ecken: ecken.length, innenecken: innen, rechtwinklig,
      laengeM: r2(Math.max(spanX, spanZ)), breiteM: r2(Math.min(spanX, spanZ)), flaecheM2: r2(flaeche), drehungGrad,
      einheit, einheitQuelle, teile, teileFigur, abbildung, figuren: 1,
      textAngaben: { text: '' }, ebenen: { verwendet: [], ignoriert: [], modus: 'alle' }, hinweise,
    },
  }
}

// ---------------------------------------------------------------- Mehrere Figuren

const MIN_FIGUR_M2 = 2
const MAX_TEILE_GESAMT = 12

const fmt = (v: number) => String(r2(v)).replace('.', ',')

/** Liegt der Punkt im Polygon? Der Rand zählt als innen (Toleranz tol). */
function imPolygon(pt: UmrissPunkt, poly: UmrissPunkt[], tol: number): boolean {
  let drin = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j]
    const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.z - a.z) * dz) / l2))
    if (Math.hypot(pt.x - (a.x + t * dx), pt.z - (a.z + t * dz)) <= tol) return true
    if ((a.z > pt.z) !== (b.z > pt.z) && pt.x < ((b.x - a.x) * (pt.z - a.z)) / (b.z - a.z) + a.x) drin = !drin
  }
  return drin
}

/**
 * Weitere Figuren neben dem Hauptgebäude: jede Figur ab 2 m², die nicht vollständig im Hauptumriss liegt, wird als
 * eigenes Teil angeboten (Teile nebeneinander in Längsrichtung, wie im Abschnittsmodell). Alles, was nicht
 * übernommen wird, steht mit Grund in den Hinweisen. Gibt die Zahl der relevanten weiteren Figuren zurück
 * (für die Zuordnung von Beschriftungen wie „Höhe Anbau“).
 */
function verbindeFiguren(e: DxfUmrissErgebnis, intern: Intern, weitere: { roh: Punkt2[]; nr: number }[], faktor: number): number {
  if (weitere.length === 0) return 0
  const umwandeln = (roh: Punkt2[]) => drehe(roh.map(([x, y]) => ({ x: (x - intern.mx) * faktor, z: -(y - intern.my) * faktor })), intern.theta)
  const maxFiguren = 20
  const klein: string[] = []
  const relevant: { name: string; poly: UmrissPunkt[] | null }[] = []
  const betrachtet = weitere.slice(0, maxFiguren)
  for (const w of betrachtet) {
    const pts = umwandeln(w.roh)
    const xs = pts.map((a) => a.x), zs = pts.map((a) => a.z)
    const flaeche = Math.abs(umrissFlaecheSigned(pts))
    const name = `Figur ${w.nr} (${fmt(Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)))} m lang, ${fmt(flaeche)} m²)`
    if (flaeche < MIN_FIGUR_M2) { klein.push(name); continue }
    if (pts.every((a) => imPolygon(a, intern.norm, 0.05))) {
      e.hinweise.push(`${name} liegt vollständig innerhalb des Hauptumrisses (Innenhof, Schacht, Wanddicke o. Ä.) und wurde nicht als Teil übernommen.`)
      continue
    }
    const g = ohneGerade(pts)
    const r = g.length >= 4 ? rechtwinkligMachen(g) : null
    relevant.push({ name, poly: r && pruefeUmriss(normalisiereUmriss(r)).length === 0 ? r : null })
    if (!r) e.hinweise.push(`${name} hat schräge oder unsaubere Wände und wurde nicht als Teil übernommen.`)
  }
  if (weitere.length > maxFiguren) klein.push(`${weitere.length - maxFiguren} weitere kleinere Figuren (nicht einzeln geprüft)`)
  if (klein.length > 0) e.hinweise.push(`Nicht als Teil übernommen, weil kleiner als ${MIN_FIGUR_M2} m²: ${klein.join('; ')}.`)

  const nichtMoeglich = !e.rechtwinklig
    ? 'der Hauptumriss hat schräge Wände und wird als Ganzes (Vieleck) verwendet'
    : !e.teile ? 'der Hauptumriss lässt sich nicht in einfache Teile gliedern' : null
  const angenommen: UmrissPunkt[][] = [intern.norm]
  const angenommenNamen: string[] = []
  for (const r of relevant) {
    if (!r.poly) continue
    if (nichtMoeglich) { e.hinweise.push(`${r.name} wurde nicht als Teil übernommen: ${nichtMoeglich}.`); continue }
    const k = kombiniere([...angenommen, r.poly])
    if (!k) e.hinweise.push(`${r.name} wurde nicht als Teil übernommen: Sie überlappt das Hauptgebäude oder andere Teile in beiden Richtungen – das Abschnittsmodell kennt nur Teile, die nebeneinander liegen.`)
    else if (k.length > MAX_TEILE_GESAMT) e.hinweise.push(`${r.name} wurde nicht als Teil übernommen: Es gäbe mehr als ${MAX_TEILE_GESAMT} Teile.`)
    else { angenommen.push(r.poly); angenommenNamen.push(r.name) }
  }
  if (angenommen.length > 1) {
    const k = kombiniere(angenommen)!
    const t = teileAusPlatten(k)
    e.teile = t.teile; e.teileFigur = t.figuren; e.figuren = angenommen.length
    e.abbildung = { mx: intern.mx, my: intern.my, theta: intern.theta, faktor, quer: t.quer, mitteX: t.mitteX, mitteZ: t.mitteZ }
    e.hinweise.push(`${angenommen.length} Figuren als Gebäudeteile übernommen (von links nach rechts): Hauptgebäude und ${angenommenNamen.join(', ')}. Höhen, Dachformen und die Lage der Teile bitte prüfen.`)
    for (let i = 0; i + 1 < k.length; i++) {
      const luecke = k[i + 1].s.x0 - k[i].s.x1
      if (luecke > 0.05) e.hinweise.push(`Zwischen Teil ${i + 1} und Teil ${i + 2} liegt eine Lücke von ${fmt(luecke)} m – das Abschnittsmodell legt Teile lückenlos nebeneinander.`)
    }
  }
  return relevant.length
}

// ---------------------------------------------------------------- Höhen aus Beschriftungen

interface HoehenText { zeile: string; label: string; first: boolean; wert: number }

const HOEHE_ZEILE = /^\s*([a-zäöüß]*?)h(?:ö|oe)he\b\s*(.*?)\s*[:=]\s*(?:ca\.?\s*)?(\d{1,2}(?:[.,]\d{1,2})?)\s*m?\s*$/i
const HAUPT_NAME = /^(haus|hauptbau|hauptgeb(?:ä|ae)ude|hauptteil|geb(?:ä|ae)ude|wohnhaus|altbau|bestand|kernbau)$/
const ANBAU_NAME = /^(anbau|vorbau|seitenbau|nebenbau|nebengeb(?:ä|ae)ude|erweiterung|garage|schuppen|carport|wintergarten)(?:\s*\d+)?$/

/** Zeilen der Form „Höhe <Bezeichner>: <Zahl>“; die Zahl muss wörtlich in der Zeile stehen und plausibel sein (2–40 m). */
export function parseHoehenTexte(zeilen: string[]): HoehenText[] {
  const out: HoehenText[] = []
  for (const z of zeilen) {
    const m = HOEHE_ZEILE.exec(z)
    if (!m) continue
    const wert = parsePlanNumber(m[3])
    if (!Number.isFinite(wert) || wert < 2 || wert > 40 || !valueInText(wert, z)) continue
    out.push({ zeile: z.trim(), label: m[2].replace(/[()[\]"'„“]/g, '').replace(/\s+/g, ' ').trim().toLowerCase(), first: /first/i.test(m[1]), wert })
  }
  return out
}

/**
 * Ordnet die Höhen aus dem Plantext den Teilen zu. Nur eindeutige Zuordnungen werden vorbelegt:
 * „Höhe Haus“ → Hauptgebäude (alle seine Teile), „Höhe Anbau“ → die einzige weitere Figur; unbeschriftete Höhe nur bei genau einem Teil.
 * Alles andere bleibt leer und wird mit den gefundenen Texten in den Hinweisen genannt. Gibt die Zahl der vorbelegten Teile zurück
 * und `gefunden`, ob überhaupt eine passende Höhenzeile im Text stand.
 */
function ordneHoehenZu(e: DxfUmrissErgebnis, zeilen: string[], weitereFiguren: number): { gesetzt: number; gefunden: boolean } {
  const teile = e.teile
  const gefunden = parseHoehenTexte(zeilen).filter((h) => !h.first)
  if (!teile || gefunden.length === 0) return { gesetzt: 0, gefunden: false }
  const figuren = e.teileFigur ?? teile.map(() => 0)
  const proFigur = new Map<number, HoehenText[]>()
  const offen: string[] = []
  for (const h of gefunden) {
    let fig: number | null = null
    if (h.label === '') fig = teile.length === 1 ? 0 : null
    else if (HAUPT_NAME.test(h.label)) fig = 0
    else if (ANBAU_NAME.test(h.label) && !/\d/.test(h.label) && weitereFiguren === 1) fig = 1
    if (fig === null || !figuren.includes(fig)) { offen.push(`„${h.zeile}“`); continue }
    proFigur.set(fig, [...(proFigur.get(fig) ?? []), h])
  }
  let gesetzt = 0
  for (const [fig, hs] of proFigur) {
    if (new Set(hs.map((h) => h.wert)).size > 1) { offen.push(...hs.map((h) => `„${h.zeile}“`)); continue }
    teile.forEach((t, i) => {
      if (figuren[i] !== fig) return
      t.hoeheM = hs[0].wert
      t.hinweis = `Höhe aus der Beschriftung „${hs[0].zeile}“ im Plan – bitte prüfen`
      gesetzt++
    })
  }
  if (offen.length > 0) e.hinweise.push(`Höhenangaben im Plan konnten keinem Teil eindeutig zugeordnet werden: ${[...new Set(offen)].join(', ')} – bitte Höhe je Teil eintragen.`)
  return { gesetzt, gefunden: true }
}

/** „Wandhöhe 6.000 mm“ / „Traufhöhe: 6000 mm“ → 6 (Meter). Nur mit ausdrücklicher Einheit mm; der Punkt ist dann das Tausenderzeichen. */
export function wandhoeheAusMillimetern(text: string): number | null {
  const m = /(?:wand|trauf)h(?:ö|oe)he\s*[:=]?\s*(\d{1,2})\.?(\d{3})\s*mm\b/i.exec(text)
  if (!m) return null
  const v = Number(`${m[1]}${m[2]}`) / 1000
  return v >= 2 && v <= 30 ? v : null
}

/**
 * Gesamtzahlen aus dem Plantext, nur wenn sie ausdrücklich so dastehen: „Geschosse: 2“, „2 Vollgeschosse“, „Fenster: 16“, „Türen: 1“.
 * „Vorderseite: 3 Fenster“ ist eine Angabe je Seite und wird nicht übernommen (die Summe wäre geraten).
 */
export function zaehlwerteAusText(text: string): Pick<DxfTextAngaben, 'geschosse' | 'fenster' | 'tueren'> {
  const out: Pick<DxfTextAngaben, 'geschosse' | 'fenster' | 'tueren'> = {}
  const zahl = (re: RegExp, min: number, max: number): number | undefined => { const m = re.exec(text); const v = m ? Number(m[1]) : NaN; return Number.isInteger(v) && v >= min && v <= max ? v : undefined }
  const g = zahl(/(?:^|[\n|,;])\s*(?:anzahl\s+)?(?:voll)?geschosse\s*[:=]\s*(\d{1,2})\b/i, 1, 30) ?? zahl(/\b(\d{1,2})\s+vollgeschosse\b/i, 1, 30)
  const f = zahl(/(?:^|[\n|,;])\s*(?:anzahl\s+)?fenster(?:\s+gesamt)?\s*[:=]\s*(\d{1,3})\b/i, 0, 400)
  const t = zahl(/(?:^|[\n|,;])\s*(?:anzahl\s+)?t(?:ü|ue)ren(?:\s+gesamt)?\s*[:=]\s*(\d{1,2})\b/i, 0, 60)
  if (g !== undefined) out.geschosse = g
  if (f !== undefined) out.fenster = f
  if (t !== undefined) out.tueren = t
  return out
}

function textAngabenVon(text: string): DxfTextAngaben {
  const out: DxfTextAngaben = { text }
  if (!text) return out
  const det = deterministicFromText(text)
  const gueltig = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && v >= min && v <= max && valueInText(v, text)
  if (gueltig(det.traufhoehe, 2, 30)) out.traufhoeheM = det.traufhoehe
  if (gueltig(det.hoehe, 2, 40)) out.hoeheM = det.hoehe
  if (typeof det.dachform === 'string') out.dachform = det.dachform
  if (out.traufhoeheM === undefined) { const mm = wandhoeheAusMillimetern(text); if (mm !== null) out.traufhoeheM = mm }
  Object.assign(out, zaehlwerteAusText(text))
  return out
}

/**
 * Liest eine DXF-Datei (Text) und liefert den Gebäudeumriss. Wirft nie; bei unbrauchbarer Geometrie
 * kommt { ok: false, fallbackKi: true } zurück.
 */
export function leseDxfUmriss(inhalt: string, opt: DxfOptionen = {}): DxfLeseErgebnis {
  const gelesen = (() => { try { return leseDxf(inhalt) } catch { return null } })()
  if (!gelesen) return { ok: false, grund: 'keine-datei', fallbackKi: true, text: '', hinweise: ['Die Datei ist keine lesbare DXF im Text-Format (ASCII).'] }
  return umrissAusGelesen(gelesen, bereinigeText(gelesen.texte), opt)
}

/**
 * Gemeinsamer Kern für DXF und IFC: Linien/geschlossene Figuren (in Zeichnungseinheiten) → Umriss, Ecken, Form, Teile.
 * Der IFC-Import legt hier die Grundriss-Umrisse als geschlossene Ketten ab; es gibt nur diese eine Formerkennung.
 */
function umrissAusGelesen(gelesen: Gelesen, text: string, opt: DxfOptionen): DxfLeseErgebnis {
  if (gelesen.segmente.length === 0 && gelesen.ketten.length === 0) return { ok: false, grund: 'keine-geometrie', fallbackKi: true, text, hinweise: ['Im Modellbereich der DXF wurden keine Linien (LINE, LWPOLYLINE, POLYLINE) gefunden.'] }

  const alleEbenen = [...new Set([...gelesen.segmente.map((s) => s.ebene), ...gelesen.ketten.map((k) => k.ebene)])]
  const wand = alleEbenen.filter((e) => WAND.test(e) && !RAUSCHEN.test(e))
  const ohneRauschen = alleEbenen.filter((e) => !RAUSCHEN.test(e))
  const versuche: { modus: DxfUmrissErgebnis['ebenen']['modus']; ebenen: string[] }[] = []
  if (wand.length > 0) versuche.push({ modus: 'wand-ebenen', ebenen: wand })
  if (ohneRauschen.length > 0 && ohneRauschen.length < alleEbenen.length && ohneRauschen.length !== wand.length) versuche.push({ modus: 'ohne-rauschen', ebenen: ohneRauschen })
  versuche.push({ modus: 'alle', ebenen: alleEbenen })

  const faktorVorgabe = opt.einheit ? EINHEIT_FAKTOR[opt.einheit] : null
  const einheitHeader = einheitAusInsunits(gelesen.insunits)
  const faktorBekannt = faktorVorgabe ?? (einheitHeader ? EINHEIT_FAKTOR[einheitHeader] : null)

  let gefundenAberUnbrauchbar = false
  const gruende: string[] = []
  for (const v of versuche) {
    const segs = gelesen.segmente.filter((s) => v.ebenen.includes(s.ebene))
    const ketten = gelesen.ketten.filter((k) => v.ebenen.includes(k.ebene))
    if (segs.length === 0 && ketten.length === 0) continue
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
    for (const s of segs) { x0 = Math.min(x0, s.ax, s.bx); x1 = Math.max(x1, s.ax, s.bx); y0 = Math.min(y0, s.ay, s.by); y1 = Math.max(y1, s.ay, s.by) }
    for (const k of ketten) for (const q of k.punkte) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y) }
    const diag = Math.hypot(x1 - x0, y1 - y0)
    const luecke = opt.luckeM ?? 0.1
    const tol = faktorBekannt ? luecke / faktorBekannt : diag * 0.0025
    const alleFiguren = findeFiguren(segs, ketten, tol)
    // Blatt mit Grundriss und Ansichten: nur die Figuren des Grundrisses sind Gebäude; die Ansichten liefern die Wandhöhe
    const blatt = teileBlatt(alleFiguren, gelesen.textOrte ?? [])
    const kandidaten = blatt ? blatt.grundriss : alleFiguren
    for (let ki = 0; ki < Math.min(5, kandidaten.length); ki++) {
      const roh = kandidaten[ki]
      let einheit: Einheit | null, faktor: number, quelle: DxfUmrissErgebnis['einheitQuelle']
      const h: string[] = []
      if (opt.einheit) { einheit = opt.einheit; faktor = EINHEIT_FAKTOR[opt.einheit]; quelle = 'vorgabe' }
      else if (einheitHeader) { einheit = einheitHeader; faktor = EINHEIT_FAKTOR[einheitHeader]; quelle = 'zeichnung' }
      else {
        const xs = roh.map((a) => a[0]), ys = roh.map((a) => a[1])
        const sx = Math.max(...xs) - Math.min(...xs), sy = Math.max(...ys) - Math.min(...ys)
        const s = schaetzeEinheitUmriss(Math.max(sx, sy), Math.min(sx, sy))
        if (!s) { gefundenAberUnbrauchbar = true; gruende.push('Ausmaße in keiner üblichen Einheit (m, cm, mm, Zoll) plausibel.'); continue }
        einheit = s.einheit; faktor = EINHEIT_FAKTOR[s.einheit]; quelle = 'geschaetzt'
        h.push(`Die Zeichnung nennt keine Einheit (INSUNITS fehlt); angenommen: ${s.einheit === 'm' ? 'Meter' : s.einheit === 'cm' ? 'Zentimeter' : s.einheit === 'mm' ? 'Millimeter' : 'Zoll'}${s.sicher ? '' : ' (mehrere Einheiten wären plausibel)'} – bitte prüfen.`)
      }
      const k = bearbeite(roh, faktor, einheit, quelle, h)
      if (!k.ergebnis) { gefundenAberUnbrauchbar = true; if (k.grund) gruende.push(k.grund); continue }
      const e = k.ergebnis
      e.ebenen = { verwendet: v.ebenen, ignoriert: alleEbenen.filter((x) => !v.ebenen.includes(x)), modus: v.modus }
      e.textAngaben = textAngabenVon(text)
      if (v.modus === 'alle' && alleEbenen.length > 1) e.hinweise.push('Die Ebenennamen sind nicht eindeutig – es wurde die gesamte Geometrie gelesen, die größte geschlossene Figur gilt als Gebäude.')
      const weitereFiguren = verbindeFiguren(e, k.intern!, kandidaten.map((r, i) => ({ roh: r, nr: i + 1 })).filter((_, i) => i !== ki), faktor)
      if (gelesen.bogen) e.hinweise.push('Bögen in Polylinien wurden als gerade Strecken gelesen.')
      const ungelesen = Object.entries(gelesen.ignoriert).map(([t, n]) => `${n} ${t}`).join(', ')
      if (ungelesen) e.hinweise.push(`Nicht gelesen (nur Linien werden ausgewertet): ${ungelesen}.`)
      if (!e.rechtwinklig) e.hinweise.push('Der Umriss hat schräge Wände – er wird als Vieleck (Umriss) übernommen; ein Gerüstplan ist dafür noch nicht verfügbar.')
      const zeilen = gelesen.texte.flatMap((t) => bereinigeText([t]).split('\n'))
      wendeTextHoehenAn(e, ordneHoehenZu(e, zeilen, weitereFiguren))
      if (blatt) {
        e.hinweise.push(`Auf dem Blatt stehen Grundriss und ${blatt.ansichten.length === 1 ? 'eine weitere Darstellung' : 'weitere Darstellungen'} (Ansicht/Schnitt); für den Umriss wurde nur der Grundriss verwendet.`)
        const ha = hoeheAusAnsichten(blatt.ansichten, faktor, e.laengeM, e.breiteM)
        if (ha) e.ansicht = { wandhoeheM: ha.hoeheM, firstM: ha.firstM }
        // Fenster und Türen: Rechtecke in den Ansichten, aus den übrigen Ebenen (ohne Maße, Texte, Dach) und aus den kleinen Figuren der Wand-Ebenen
        if (e.teile && e.figuren === 1 && k.intern) {
          const NICHT = /(bema|ma(ss|ß)|dim|text|txt|achs|axis|raster|grid|schraff|hatch|dach|roof|rahmen|titel|legend)/i
          const uebrig = (eb: string) => !v.ebenen.includes(eb) && !NICHT.test(eb)
          const weitere = findeFiguren(gelesen.segmente.filter((g) => uebrig(g.ebene)), gelesen.ketten.filter((g) => uebrig(g.ebene)), tol)
          const haupt = blatt.ansichten.map((figur, i) => ({ figur, titel: blatt.ansichtTitel[i] })).filter((a) => ansichtMass(a.figur, faktor) !== null)
          const ungedreht = !e.abbildung?.quer && Math.abs(k.intern.theta) < 1
          const o = oeffnungenAusAnsichten(haupt, [...weitere, ...blatt.ansichten], faktor, e.laengeM, e.breiteM, ungedreht)
          if (o) e.oeffnungen = o
        }
        const offen = e.teile?.filter((t) => !(t.hoeheM > 0)) ?? []
        if (ha && e.teile && e.figuren === 1 && offen.length > 0) {
          const m = (v: number) => v.toFixed(2).replace('.', ',')
          for (const t of offen) { t.hoeheM = ha.hoeheM; t.hinweis = `Höhe aus der Ansicht im Plan (${m(ha.hoeheM)} m) – bitte prüfen` }
          if (ha.uneinig) e.hinweise.push(`Die Ansichten zeigen unterschiedliche Wandhöhen; übernommen wurde die kleinste (${m(ha.hoeheM)} m) – bitte prüfen.`)
          if (ha.firstM !== null) e.hinweise.push(`Eine Ansicht reicht bis ${m(ha.firstM)} m (First oder Attika); als Wandhöhe gilt ${m(ha.hoeheM)} m.`)
        }
      }
      e.hinweise = [...h, ...e.hinweise.filter((x) => !h.includes(x))]
      if (opt.quelle === 'ifc' && e.teile) e.teile = e.teile.map((t) => ({ ...t, id: t.id.replace(/^dxf-/, 'ifc-'), quelle: 'ifc' as const }))
      return e
    }
  }
  return {
    ok: false, fallbackKi: true, text,
    grund: gefundenAberUnbrauchbar ? 'umriss-unbrauchbar' : 'kein-geschlossener-umriss',
    hinweise: [gefundenAberUnbrauchbar
      ? `Es gibt geschlossene Linienzüge, aber keinen brauchbaren Gebäudeumriss${gruende.length ? ' (' + [...new Set(gruende)].join('; ') + ')' : ''}.`
      : 'Die Linien ergeben keinen geschlossenen Umriss (offene Ketten oder Lücken über der Toleranz).'],
  }
}

/**
 * (a) Höhe aus dem Plantext. Beschriftete Höhen („Höhe Haus: 9“) hat ordneHoehenZu schon zugeordnet; hier bleibt der
 * allgemeine Weg (Traufhöhe/Firsthöhe wie im Text-/KI-Pfad) für ein einzelnes Teil und der Hinweis bei mehreren Teilen.
 */
function wendeTextHoehenAn(e: DxfUmrissErgebnis, zugeordnet: { gesetzt: number; gefunden: boolean }) {
  const t = e.textAngaben
  const hatHoehe = t.traufhoeheM !== undefined || t.hoeheM !== undefined
  if (!e.teile) return
  if (e.teile.length === 1) {
    const teil = e.teile[0]
    if (teil.hoeheM > 0) return
    if (t.traufhoeheM !== undefined) {
      teil.hoeheM = t.traufhoeheM
      teil.hinweis = 'Höhe aus der Beschriftung im Plan (Traufhöhe) – bitte prüfen'
    } else if (t.hoeheM !== undefined) {
      teil.hinweis = `Im Plan steht nur eine Firsthöhe (${String(t.hoeheM).replace('.', ',')} m) – Traufhöhe ergänzen`
    }
  } else if (hatHoehe && !zugeordnet.gefunden) {
    e.hinweise.push(`Im Plantext stehen Höhenangaben (${[t.traufhoeheM !== undefined ? `Traufhöhe ${String(t.traufhoeheM).replace('.', ',')} m` : '', t.hoeheM !== undefined ? `Firsthöhe ${String(t.hoeheM).replace('.', ',')} m` : ''].filter(Boolean).join(', ')}), aber nicht, zu welchem der ${e.teile.length} Teile sie gehören – bitte Höhe je Teil ergänzen.`)
  }
}

/**
 * IFC-Import: geschlossene Grundriss-Umrisse (Meter, y nach oben wie im Plan) durch dieselbe Formerkennung wie DXF.
 * Die Figuren sind schon sauber geschlossen; es gibt keine Ebenen, keinen Text und keine Einheitenschätzung.
 */
export function umrissAusFiguren(figuren: Punkt2[][], opt: Pick<DxfOptionen, 'luckeM' | 'quelle'> = {}): DxfLeseErgebnis {
  const gelesen: Gelesen = {
    segmente: [], texte: [], insunits: 6, bogen: false, ignoriert: {},
    ketten: figuren.filter((f) => f.length >= 3).map((f) => ({ ebene: 'IFC', punkte: f.map(([x, y]) => ({ x, y })), geschlossen: true })),
  }
  return umrissAusGelesen(gelesen, '', { ...opt, einheit: 'm' })
}

/** Ort eines Punktes im Teile-Raum (x, z in Metern, wie `GebaeudeTeil.grundriss`) → Koordinaten in der Quelle (bei IFC: x, y des Grundrisses in Metern) */
export function teilPunktInQuelle(a: DxfAbbildung, x: number, z: number): Punkt2 {
  let px = x + a.mitteX, pz = z + a.mitteZ
  if (a.quer) { const ox = -pz, oz = px; px = ox; pz = oz }   // Umkehrung von (x, z) → (z, -x)
  const c = Math.cos(a.theta * GRAD), s = Math.sin(a.theta * GRAD)
  const qx = px * c - pz * s, qz = px * s + pz * c           // Umkehrung von drehe()
  return [qx / a.faktor + a.mx, -qz / a.faktor + a.my]
}

/**
 * (b)/(c) Höhen aus der Eingabe der Person setzen. `ersatzM` (z. B. der bisherige Wert im Formular) wird NUR für
 * Teile ohne Höhe eingesetzt, damit die Berechnung laufen kann; der Hinweis „Höhe ergänzen“ bleibt dann stehen.
 */
export function mitHoehen(teile: GebaeudeTeil[], hoehenM: (number | undefined | null)[], ersatzM?: number): GebaeudeTeil[] {
  return teile.map((t, i) => {
    const h = hoehenM[i]
    if (typeof h === 'number' && Number.isFinite(h) && h > 0) return { ...t, hoeheM: h, hinweis: undefined }
    if (t.hoeheM > 0) return { ...t }
    if (ersatzM && ersatzM > 0) return { ...t, hoeheM: ersatzM, hinweis: 'Höhe ergänzen – vorläufig der bisherige Wert aus dem Formular' }
    return { ...t }
  })
}
