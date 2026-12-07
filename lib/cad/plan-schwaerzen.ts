// ============================================================
// SCAFFOLD OS – Personenbezogene Daten in Plänen erkennen, BEVOR ein Plan hochgeladen oder an eine KI geschickt wird.
// Rein rechnerisch (keine KI, kein Browser): arbeitet auf den Textstellen einer Vektor-PDF-Seite.
// Erkannt werden
//  1. Blöcke mit Überschrift (Einwendungsverzicht der Nachbarn, Planverfassererklärung …): die Überschrift und alle Textzeilen darunter,
//  2. Feldwerte im Plankopf (unter „Bauherr“, „Grundeigentümer“, „Planverfasser“ …),
//  3. Anschriften an beliebiger Stelle (z. B. Nachbarn im Lageplan): Zeile „PLZ Ort“ mit einer Straßenzeile direkt darüber,
//     samt den Namenszeilen darüber,
//  4. Namen aus (2) und (3) an jeder anderen Stelle (Projekttitel, Dateipfad im Plankopf).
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
/** „4048 Musterort“, „A 4048 Musterort“, „D-48691 Musterort“: Postleitzahl (4–5 Ziffern) und ein Ortsname */
const PLZ_ORT = /^([A-Z]{1,2}[\s-]?)?\d{4,5}\s+\p{Lu}[\p{L}. -]{2,}$/u
/** Straßenzeile: Buchstaben, dann eine Hausnummer am Ende („Musterweg 6“, „Hauptstraße 311a“, „Am Hang 5/2“) */
const STRASSE_NR = /^\p{Lu}[\p{L}. -]{2,}\s\d{1,4}\s?[a-z]?([/-]\d{1,3})?\s*$/u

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

  // 3. Anschriften an beliebiger Stelle (Nachbarn im Lageplan, Eigentümer neben dem Grundstück): „PLZ Ort“ mit Straßenzeile direkt darüber.
  //    Geschwärzt werden Ort, Straße und bis zu zwei Zeilen darüber (Name, Zusatz) in derselben Spalte.
  //    Gilt auch für gedrehte Beschriftungen (im Lageplan stehen sie oft schräg) und für mittig gesetzte Zeilen.
  const lage = (t: PlanText) => {
    // Schreibrichtung d und Zeilenrichtung n („nächste Zeile“) in Seiten-Punkten, y nach unten
    const gedreht = t.x2 !== undefined && t.y2 !== undefined
    const l = gedreht ? Math.hypot((t.x2 as number) - t.x, (t.y2 as number) - t.y) || 1 : 1
    const d: [number, number] = gedreht ? [((t.x2 as number) - t.x) / l, ((t.y2 as number) - t.y) / l] : [1, 0]
    const laenge = gedreht ? l : breite(t)
    return { d, n: [-d[1], d[0]] as [number, number], laenge }
  }
  for (const ort of texte) {
    if (schon.has(ort) || !PLZ_ORT.test(ort.s.trim())) continue
    const zh = hoehe(ort)
    const o = lage(ort)
    // Lage eines anderen Textes relativ zur Ortszeile: Zeilen darüber (negativ) und Versatz in Schreibrichtung (Anfang bzw. Mitte)
    const rel = (t: PlanText) => {
      const q = lage(t)
      const dx = t.x - ort.x, dy = t.y - ort.y
      const laengs = dx * o.d[0] + dy * o.d[1]
      return { parallel: q.d[0] * o.d[0] + q.d[1] * o.d[1] > 0.97, zeilen: (dx * o.n[0] + dy * o.n[1]) / zh, anfang: Math.abs(laengs), mitte: Math.abs(laengs + q.laenge / 2 - o.laenge / 2) }
    }
    const spalte = (t: PlanText) => { if (t === ort || schon.has(t)) return null; const r = rel(t); return r.parallel && r.zeilen < -0.3 && Math.min(r.anfang, r.mitte) <= zh * 1.5 ? r : null }
    const strasse = texte.map((t) => ({ t, r: spalte(t) })).filter((q) => q.r && q.r.zeilen >= -2.6 && STRASSE_NR.test(q.t.s.trim())).sort((a, b) => (b.r as { zeilen: number }).zeilen - (a.r as { zeilen: number }).zeilen)[0]
    if (!strasse) continue
    const zs = (strasse.r as { zeilen: number }).zeilen
    const darueber = texte.map((t) => ({ t, r: spalte(t) })).filter((q) => q.r && q.t !== strasse.t && q.r.zeilen < zs - 0.3 && q.r.zeilen >= zs - 4.4).sort((a, b) => (b.r as { zeilen: number }).zeilen - (a.r as { zeilen: number }).zeilen).slice(0, 2).map((q) => q.t)
    const items = [ort, strasse.t, ...darueber]
    items.forEach((t) => schon.add(t))
    darueber.forEach((t) => namenWerte.push({ ...t, s: t.s.replace(/\([^)]*\)/g, ' ').trim() }))
    bereiche.push(vereinige(items, 'Anschrift (Name, Straße, Ort)'))
  }

  // 4. Namen aus den Feldwerten und Anschriften (Zeilen ohne Ziffern) überall sonst schwärzen (Projekttitel, Dateipfad …)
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
