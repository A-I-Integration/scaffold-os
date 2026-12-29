// ============================================================
// SCAFFOLD OS – Drohnen-Vermessungsbericht (PDF) erkennen und den Kopf lesen.
// Ein solcher Bericht zeigt nur das Dach von oben (Längen, Flächen, Neigungen), keine Wände und keine Geschosse.
// Er darf deshalb nicht wie ein Architektenplan ausgewertet werden. Rein rechnerisch, ohne Browser.
// Die Zahlen in den Zeichnungen (Seiten 6 bis 9) stehen als Linien und nicht als Text im PDF: hier wird nur die
// Titelseite gelesen, die echten Text enthält.
// ============================================================

export interface DrohnenberichtKopf {
  /** Adresse des Objekts laut „Objekt“-Feld, falls lesbar */
  objekt?: string
  flugDatum?: string
  dachflaecheGesamtM2?: number
  steildachM2?: number
  flachdachM2?: number
}

const zahl = (s: string): number | undefined => {
  const n = Number(s.replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : undefined
}

/** Erkennt den Bericht am Titel und an einem zweiten, typischen Merkmal (Drohnenflug, Dachfläche oder DIN SPEC 5452). */
export function istDrohnenbericht(text: string): boolean {
  const t = text.replace(/\s+/g, ' ')
  if (!/vermessungsbericht/i.test(t)) return false
  return /drohnenflug|gesamte dachfl[aä]che|din spec 5452/i.test(t)
}

export function leseBerichtKopf(text: string): DrohnenberichtKopf {
  const t = text.replace(/\s+/g, ' ')
  const nach = (marke: RegExp): number | undefined => {
    const m = marke.exec(t)
    return m ? zahl(m[1]) : undefined
  }
  const datum = /Datum des Drohnenfluges:?\s*(\d{2}\.\d{2}\.\d{4})/i.exec(t)
  const objekt = /Objekt\s+(.+?)\s+(?:Zusammenfassung|Datum des Drohnenfluges)/i.exec(t)
  return {
    objekt: objekt?.[1]?.trim() || undefined,
    flugDatum: datum?.[1],
    dachflaecheGesamtM2: nach(/Gesamte Dachfl[aä]che \(m[²2]\):?\s*([\d.,]+)/i),
    steildachM2: nach(/Steildach \(m[²2]\):?\s*([\d.,]+)/i),
    flachdachM2: nach(/Flachdach \(m[²2]\):?\s*([\d.,]+)/i),
  }
}

/** Kurzer Hinweis für die Oberfläche (ohne Namen Dritter). */
export function berichtHinweis(k: DrohnenberichtKopf): string {
  const teile: string[] = []
  if (k.dachflaecheGesamtM2) teile.push(`Dachfläche gesamt ${k.dachflaecheGesamtM2.toLocaleString('de-DE')} m²`)
  if (k.steildachM2) teile.push(`Steildach ${k.steildachM2.toLocaleString('de-DE')} m²`)
  if (k.flachdachM2) teile.push(`Flachdach ${k.flachdachM2.toLocaleString('de-DE')} m²`)
  const kopf = teile.length ? ` (${teile.join(', ')})` : ''
  return `Das ist ein Drohnen-Vermessungsbericht${kopf}. Er zeigt nur das Dach von oben, ohne Wände, Geschosse und Traufhöhen, und ist deshalb kein Grundrissplan. Für das Einrüsten fehlen die Gebäudehöhen: bitte Länge, Breite und Traufhöhe je Gebäudeteil eintragen oder einen Plan mit Ansichten hochladen. Zum Nachzeichnen des Dachumrisses: „Umriss per Klick zeichnen“ öffnen, der Bericht liegt dort als Vorlage.`
}

/**
 * Manche Berichte haben auf der Titelseite keinen lesbaren Text (Schrift als Linien gezeichnet).
 * Dann bleibt der Dateititel aus den PDF-Eigenschaften: Datum am Anfang plus ein Hinweis auf Vermessung/Drohne.
 * Bewusst streng: nur Titel, die mit einem Datum beginnen und ein Vermessungswort enthalten.
 * pdf.js liefert Umlaute im Titel manchmal als Zeichenfolge aus zwei Zeichen („SachverstÃ¤ndigen“): darum `.{1,3}` statt „ä“.
 */
export function istDrohnenberichtTitel(titel: string): boolean {
  const t = titel.trim()
  return /^\d{4}-\d{2}-\d{2}\b/.test(t) && /sachverst.{1,3}ndigen|vermessung|drohne|dachaufma/i.test(t)
}
