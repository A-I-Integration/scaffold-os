// ============================================================
// SCAFFOLD OS – Zeilen für Anschrift und Sachbearbeiter im Briefkopf (reine Logik)
// - Anschrift: Steht Name, Straße und Ort in einer Zeile („Firma WEG Nikolausstr. 20 54290 Trier“), wird vor der Straße und vor
//   der Postleitzahl umbrochen. Zeilenumbrüche im Text bleiben erhalten.
// - Sachbearbeiter-Zeilen „Bezeichnung: Name“ stehen auf zwei Zeilen (Bezeichnung, darunter der Name), damit lange Namen nicht
//   über den Rand laufen.
// ============================================================

const STRASSE = /\s+(?=\S*(?:str\.|straße|strasse|weg|platz|allee|gasse|ring|damm|ufer)\s+\d)/iu
const PLZ = /\s+(?=\d{5}\s+\p{L})/u

/** Zerlegt zu lange Anschriftszeilen in Name / Straße / Ort. Kurze Zeilen bleiben unverändert. */
export function anschriftZeilen(zeilen: string[], langAb = 36): string[] {
  const aus: string[] = []
  for (const roh of zeilen) {
    for (const z of String(roh ?? '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean)) {
      if (z.length <= langAb) { aus.push(z); continue }
      let teile = [z]
      for (const re of [STRASSE, PLZ]) teile = teile.flatMap((t) => { const m = re.exec(t); return m && m.index > 0 ? [t.slice(0, m.index), t.slice(m.index + m[0].length)] : [t] })
      aus.push(...teile.map((t) => t.trim()).filter(Boolean))
    }
  }
  return aus
}

/** „kfm. Sachbearbeiter: Name“ → [„kfm. Sachbearbeiter:“, „Name“]. Zeilen ohne Doppelpunkt oder ohne Wert bleiben. */
export function sachbearbeiterZeilen(zeilen: string[]): string[] {
  return zeilen.flatMap((z) => {
    const t = String(z ?? '').trim()
    const m = /^([^:]{2,40}:)\s*(\S.*)$/.exec(t)
    return m ? [m[1], m[2]] : t ? [t] : []
  })
}
