// ============================================================
// SCAFFOLD OS – Personenbezogene Daten in Plänen erkennen, BEVOR ein Plan hochgeladen oder an eine KI geschickt wird.
// Rein rechnerisch (keine KI, kein Browser): arbeitet auf den Textstellen einer Vektor-PDF-Seite.
// Erkannt werden
//  1. Blöcke mit Überschrift (Einwendungsverzicht der Nachbarn, Planverfassererklärung …): die Überschrift und alle Textzeilen darunter,
//  2. Feldwerte im Plankopf (unter „Bauherr“, „Grundeigentümer“, „Planverfasser“ …),
//  3. Namen aus (2) an jeder anderen Stelle (Projekttitel, Dateipfad im Plankopf).
// Das Ergebnis ist ein VORSCHLAG: Die Person sieht die Schwärzung als Vorschau, kann Felder entfernen und selbst weitere ziehen.
// Rechtecke in Seiten-Punkten, y nach unten (wie PlanText).
// ============================================================

import type { PlanText } from './grundriss-finden'

export interface SchwaerzRechteck { x: number; y: number; w: number; h: number; grund: string }

const BLOCK_UEBERSCHRIFT = /^(einwendungsverzicht|planverfassererkl|zustimmungserkl|nachbarunterschrift|eigent[üu]merzustimmung)/i
const FELD_LABEL = /^(bauherr(schaft)?|bauwerber|grundeigent[üu]mer|eigent[üu]mer|planverfasser|planersteller|bauf[üu]hrer|bauleiter|auftraggeber|architekt|statiker|polier|bauunternehmen|baubeh[öo]rde|stra[ßs]enverwaltung)\s*:?$/i
/** Labels, deren Feld kein Personen-/Firmenfeld ist: sie begrenzen die Werte des Nachbarfelds, werden aber nicht geschwärzt. */
const NUR_GRENZE = /^(baubeh[öo]rde|stra[ßs]enverwaltung)\s*:?$/i
const STRASSE = /(stra[ßs]e|weg|gasse|platz|allee|ring|damm|ufer)$/i
const PAD = 4

const hoehe = (t: PlanText) => t.h && t.h > 0 ? t.h : 8
const breite = (t: PlanText) => t.w && t.w > 0 ? t.w : t.s.length * hoehe(t) * 0.55
const box = (t: PlanText): [number, number, number, number] => {
  const h = hoehe(t)
  // gedrehter Text (senkrechte Zeile): Rahmen um Anfang und Ende der Zeile
  if (t.x2 !== undefined && t.y2 !== undefined) return [Math.min(t.x, t.x2) - h, Math.min(t.y, t.y2) - h, Math.max(t.x, t.x2) + h, Math.max(t.y, t.y2) + h]
  return [t.x, t.y - h, t.x + breite(t), t.y + h * 0.3]
}

function vereinige(items: PlanText[], grund: string): SchwaerzRechteck {
  const b = items.map(box)
  const x0 = Math.min(...b.map((q) => q[0])) - PAD, y0 = Math.min(...b.map((q) => q[1])) - PAD
  const x1 = Math.max(...b.map((q) => q[2])) + PAD, y1 = Math.max(...b.map((q) => q[3])) + PAD
  return { x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), h: Math.round(y1 - y0), grund }
}

/** Überschrift plus alle zusammenhängenden Zeilen darunter (Lücke bis 3,6 Zeilenhöhen, Spalte rechts bis 1,6 Überschriftbreiten). */
function blockUnter(anker: PlanText, texte: PlanText[], seiteB: number): PlanText[] {
  const rechts = anker.x + Math.max(breite(anker) * 1.6, seiteB * 0.06)
  const kandidaten = texte.filter((t) => t !== anker && t.y >= anker.y && t.x >= anker.x - 12 && t.x <= rechts).sort((a, b) => a.y - b.y)
  const drin: PlanText[] = [anker]
  let letzteY = anker.y, letzteH = hoehe(anker)
  for (const t of kandidaten) {
    if (t.y - letzteY > letzteH * 3.6) break
    drin.push(t)
    if (t.y > letzteY) {
      letzteY = t.y
      // Zeilenhöhe = größte Schrift der letzten Zeilen (kleine Stempelzahlen dazwischen dürfen sie nicht drücken)
      letzteH = Math.max(...drin.filter((q) => q.y >= t.y - 12).map(hoehe))
    }
  }
  return drin
}

export interface SchwaerzErgebnis { bereiche: SchwaerzRechteck[]; namen: string[] }

export function findeSchwaerzBereiche(texte: PlanText[], seiteB: number): SchwaerzErgebnis {
  const bereiche: SchwaerzRechteck[] = []
  const schon = new Set<PlanText>()
  const namenWerte: PlanText[] = []

  // 1. Blöcke mit Überschrift
  for (const a of texte) {
    if (!BLOCK_UEBERSCHRIFT.test(a.s.trim()) || schon.has(a)) continue
    const items = blockUnter(a, texte, seiteB)
    items.forEach((t) => schon.add(t))
    bereiche.push(vereinige(items, `Block „${a.s.trim()}“`))
  }

  // 2. Feldwerte im Plankopf: Texte unter dem Label, in dessen Spalte, bis zum nächsten Label darunter
  const labels = texte.filter((t) => FELD_LABEL.test(t.s.trim()))
  for (const l of labels) {
    if (NUR_GRENZE.test(l.s.trim())) continue
    const reihe = labels.filter((q) => q !== l && Math.abs(q.y - l.y) < 4 && q.x > l.x + 4).sort((a, b) => a.x - b.x)[0]
    const rechts = reihe ? reihe.x - 4 : l.x + Math.max(260, seiteB * 0.08)
    const darunter = labels.filter((q) => q.y > l.y + 4 && q.x < rechts && q.x + breite(q) > l.x).sort((a, b) => a.y - b.y)[0]
    const unten = darunter ? darunter.y - hoehe(darunter) - 1 : l.y + 110
    const werte = texte.filter((t) => !schon.has(t) && !FELD_LABEL.test(t.s.trim()) && t.y > l.y + hoehe(l) * 0.5 && t.y <= unten && t.x >= l.x - 6 && t.x < rechts)
    if (!werte.length) continue
    werte.forEach((t) => { schon.add(t); namenWerte.push(t) })
    bereiche.push(vereinige(werte, `Feld „${l.s.trim().replace(/:$/, '')}“`))
  }

  // 3. Namen aus den Feldwerten (Zeilen ohne Ziffern) überall sonst schwärzen (Projekttitel, Dateipfad …)
  const tokens = new Set<string>()
  for (const t of namenWerte) {
    if (/\d/.test(t.s)) continue
    for (const w of t.s.split(/[\s,;&/]+/)) {
      if (/^[A-ZÄÖÜ][a-zäöüß-]{3,}$/.test(w) && !STRASSE.test(w)) tokens.add(w)
    }
  }
  const namen = [...tokens]
  if (namen.length) {
    const re = new RegExp(`(^|[^\\p{L}])(${namen.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}])`, 'iu')
    for (const t of texte) {
      if (schon.has(t) || !re.test(t.s)) continue
      schon.add(t)
      bereiche.push(vereinige([t], 'Name aus dem Plankopf'))
    }
  }
  return { bereiche, namen }
}

/** Liegt der Punkt (Seiten-Punkte) in einem der Rechtecke? */
export function istGeschwaerzt(x: number, y: number, bereiche: SchwaerzRechteck[]): boolean {
  return bereiche.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)
}
