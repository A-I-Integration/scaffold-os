// ============================================================
// SCAFFOLD OS – gemeinsame Grundriss-Auswertungs-Helfer
//
// Extrahiert aus app/api/grundriss-analyse/route.ts (Phase 41), damit
// die gleiche, sorgfältig gebaute Anti-Halluzinations-Logik auch vom
// neuen CAD-Datei-Upload genutzt werden kann, ohne sie zu duplizieren
// (und damit auseinanderdriften zu lassen).
//
// Grundsatz: Ein Vision-Modell kann bei Bauplänen halluzinieren
// (Bemaßungsketten summieren, Zahlen raten). Deshalb gilt:
// 1. Was per Muster eindeutig im Plan-Text steht, gewinnt vor der KI.
// 2. Jeder KI-Zahlenwert muss im Plan-Text wörtlich belegbar sein,
//    sonst wird er verworfen (lieber leeres Feld als falsches Angebot).
// ============================================================

export function parsePlanNumber(s: string): number {
  if (s.includes(',')) return parseFloat(s.replace(/\./g, '').replace(',', '.'));
  return parseFloat(s);
}

export function deterministicFromText(text: string): Record<string, number | string> {
  const found: Record<string, number | string> = {};

  const hm = text.match(/(?:hausmaß|außenmaß|gebäudemaß|gebäudeabmessung)[^\d]{0,25}(\d{1,3}[.,]\d{1,2})\s*m?\s*[×x]\s*(\d{1,3}[.,]\d{1,2})/i);
  if (hm) {
    const a = parsePlanNumber(hm[1]);
    const b = parsePlanNumber(hm[2]);
    found.laenge = Math.max(a, b);
    found.breite = Math.min(a, b);
  }

  const th = text.match(/traufh(?:ö|oe)he[^\d]{0,15}(\d{1,2}[.,]\d{1,2})/i)
    || text.match(/traufe\s*[=:+]?\s*(\d{1,2}[.,]\d{1,2})/i)
    || text.match(/(?:^|\s)TH\s*[=:+]\s*(\d{1,2}[.,]\d{1,2})/m);
  if (th) found.traufhoehe = parsePlanNumber(th[1]);

  const fh = text.match(/firsth(?:ö|oe)he[^\d]{0,15}(\d{1,2}[.,]\d{1,2})/i)
    || text.match(/first\s*[=:+]\s*(\d{1,2}[.,]\d{1,2})/i)
    || text.match(/(?:^|\s)FH\s*[=:+]\s*(\d{1,2}[.,]\d{1,2})/m);
  if (fh) found.hoehe = parsePlanNumber(fh[1]);

  const dach = text.match(/\b(Satteldach|Flachdach|Pultdach|Walmdach|Mansarddach|Zeltdach)\b/i);
  if (dach) found.dachform = dach[1][0].toUpperCase() + dach[1].slice(1).toLowerCase();

  // Phase 68-I: GERÜSTPLAN-/FASSADENZEICHNUNGS-Muster. Ein Gerüstplan
  // (Seitenansicht) kennt keine Gebäudetiefe; die horizontale Ausdehnung
  // heißt dort "Gerüstlänge"/"Gerüstbreite" oder "X,XX m gesamt".
  const gl = text.match(/ger(?:ü|ue)st(?:l(?:ä|ae)nge|breite)[^\d]{0,15}(\d{1,3}[.,]\d{1,2})/i)
    || text.match(/(\d{1,3}[.,]\d{1,2})\s*m\s+gesamt/i);
  if (gl && !found.laenge) {
    const v = parsePlanNumber(gl[1]);
    // Horizontale Ausdehnung eines Gerüsts ist praktisch immer >= 5 m;
    // kleinere Werte sind eher Tiefe/Wandabstand und werden ignoriert.
    if (v >= 5) found.laenge = v;
  }

  const gho = text.match(/ger(?:ü|ue)sth(?:ö|oe)he[^\d]{0,15}(\d{1,2}[.,]\d{1,2})/i)
    || text.match(/gesamth(?:ö|oe)he[^\d]{0,15}(\d{1,2}[.,]\d{1,2})/i);
  if (gho && !found.hoehe) found.hoehe = parsePlanNumber(gho[1]);

  return found;
}

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function valueInText(v: number, text: string): boolean {
  const candidates = new Set<string>();
  candidates.add(v.toFixed(2).replace('.', ','));
  candidates.add(v.toFixed(1).replace('.', ','));
  candidates.add(String(v));
  if (Number.isInteger(v)) candidates.add(String(v));
  for (const c of candidates) {
    if (new RegExp(`(?<![\\d.,])${escapeRegExp(c)}(?![\\d])`).test(text)) return true;
  }
  return false;
}

/**
 * Anti-Halluzination + Plausibilität: prüft die von der KI gelieferten
 * Maße/Merkmale gegen den Plan-Text (falls vorhanden) bzw. gegen die
 * mitgelieferten Belege, verwirft alles Unbelegte/Unplausible.
 * Verändert `structured` direkt und gibt die Liste der verworfenen
 * Werte zurück (für Transparenz in der Antwort).
 */
export function pruefeUndFiltere(structured: Record<string, any>, ocrText: string): string[] {
  if (ocrText) {
    const det = deterministicFromText(ocrText);
    for (const [k, v] of Object.entries(det)) structured[k] = v;
  }

  const verworfen: string[] = [];
  const dimLabels: Record<string, string> = { laenge: 'Länge', breite: 'Breite', hoehe: 'Höhe', traufhoehe: 'Traufhöhe' };
  const dimRanges: Record<string, [number, number]> = { laenge: [2, 80], breite: [2, 80], hoehe: [2, 40], traufhoehe: [2, 30] };
  for (const key of Object.keys(dimLabels)) {
    const v = structured[key];
    if (typeof v !== 'number') {
      if (v !== null && v !== undefined) structured[key] = null;
      continue;
    }
    const [min, max] = dimRanges[key];
    if (v < min || v > max) {
      verworfen.push(`${dimLabels[key]}: ${v} m (unplausibel, erlaubt ${min}–${max} m)`);
      structured[key] = null;
      continue;
    }
    if (ocrText) {
      if (!valueInText(v, ocrText)) {
        verworfen.push(`${dimLabels[key]}: ${v} m (im Plan-Text nicht belegt)`);
        structured[key] = null;
      }
    } else if (!structured.belege?.[key]) {
      verworfen.push(`${dimLabels[key]}: ${v} m (kein Plan-Beleg)`);
      structured[key] = null;
    }
  }
  if (ocrText) {
    if (structured.dachform && !new RegExp(escapeRegExp(String(structured.dachform)), 'i').test(ocrText)) {
      verworfen.push(`Dachform: ${structured.dachform} (im Plan-Text nicht belegt)`);
      structured.dachform = null;
    }
  }
  if (typeof structured.hoehe === 'number' && typeof structured.traufhoehe === 'number'
      && structured.traufhoehe > structured.hoehe) {
    const tmp = structured.hoehe;
    structured.hoehe = structured.traufhoehe;
    structured.traufhoehe = tmp;
  }
  if ((structured.hoehe === null || structured.hoehe === undefined) &&
      typeof structured.geschosse === 'number' && structured.geschosse >= 1 && structured.geschosse <= 10) {
    const schaetzung = Math.round(structured.geschosse * 3 * 10) / 10;
    // Eine Schätzung unterhalb der gelesenen Traufhöhe ist widersprüchlich – dann keine anbieten.
    if (!(typeof structured.traufhoehe === 'number' && schaetzung <= structured.traufhoehe)) {
      structured.hoehe_geschaetzt = schaetzung;
    }
  }
  if (Array.isArray(structured.hinweise)) {
    structured.hinweise = structured.hinweise.filter((h: unknown) => typeof h === 'string').join('\n');
  }
  if (typeof structured.hinweise === 'string' && structured.hinweise.trim()) {
    const r = bereinigeHinweise(structured.hinweise);
    structured.hinweise = r.text;
    for (const v of r.verworfen) verworfen.push(`Hinweis nicht belegbar: ${v}`);
  }

  return verworfen;
}

/**
 * Versucht, echten Text direkt aus einer PDF zu lesen – OHNE jede KI.
 * Funktioniert nur bei PDFs mit echter Textebene (die meisten am
 * Computer erstellten/exportierten Baupläne), NICHT bei eingescannten
 * Bild-PDFs (dafür bleibt der KI-OCR-Weg als Rückfalloption nötig).
 * Gibt einen leeren String zurück, wenn kein brauchbarer Text gefunden
 * wurde (Aufrufer soll dann auf KI-OCR zurückfallen).
 */
export async function versucheDirektenPdfText(pdfBuffer: Buffer): Promise<string> {
  try {
    const { PDFParse } = await import('pdf-parse');
    const parser = new PDFParse({ data: pdfBuffer });
    const result = await parser.getText();
    const text = (result.text || '').trim();
    // Weniger als ~30 Zeichen sinnvoller Text = vermutlich eine
    // gescannte Bild-PDF ohne echte Textebene, kein brauchbares Ergebnis.
    return text.length >= 30 ? text : '';
  } catch {
    return ''; // z.B. verschlüsselte/beschädigte PDF – Aufrufer fällt auf KI-OCR zurück
  }
}

/**
 * Versucht, Text aus einem BILD lokal zu lesen – klassische Texterkennung
 * (Tesseract, Mustererkennung von Buchstabenformen), KEINE KI, läuft
 * komplett serverseitig ohne externen Aufruf, kein Rate-Limit-Risiko.
 *
 * Funktioniert gut bei sauberen, gedruckten/getippten Plänen. Bei sehr
 * unruhigen Fotos oder handschriftlichen Vermerken kann die Erkennung
 * lückenhaft sein – deshalb wird das Ergebnis genau wie beim PDF-Weg
 * durch dieselbe Anti-Halluzinations-Prüfung (pruefeUndFiltere) gejagt,
 * und bei zu wenig erkanntem Text bleibt der KI-Vision-Weg als
 * Rückfalloption bestehen.
 */
export async function versucheLokalenBildText(imageBuffer: Buffer): Promise<string> {
  try {
    const { createWorker } = await import('tesseract.js');
    const path = await import('path');
    const langPath = path.join(process.cwd(), 'node_modules/@tesseract.js-data/deu/4.0.0');
    const worker = await createWorker('deu', 1, { langPath, cachePath: langPath, gzip: true });
    try {
      const { data } = await worker.recognize(imageBuffer);
      const text = (data.text || '').trim();
      return text.length >= 30 ? text : '';
    } finally {
      await worker.terminate();
    }
  } catch {
    return ''; // z.B. sehr unruhiges Bild – Aufrufer fällt auf KI-Vision zurück
  }
}

/**
 * Hinweise der KI sind Freitext und werden nicht gegen den Plan geprüft. Behauptungen,
 * dass etwas FEHLT oder NICHT vorhanden ist ("keine Erker, Balkone …"), kann ein Bild nicht
 * belegen; ebenso Aussagen über nicht dargestellte Geschosse. Solche Sätze werden entfernt.
 */
export function bereinigeHinweise(text: string): { text: string; verworfen: string[] } {
  const teile = text.split(/\n|[.;](?=\s|,|$)[,\s]*|,(?=[A-ZÄÖÜ])/).map((t) => t.trim()).filter(Boolean);
  const behalten: string[] = [];
  const verworfen: string[] = [];
  for (const t of teile) {
    const verneinung = /\b(kein|keine|keinen|keiner|keinem|ohne|nicht vorhanden|nicht erkennbar|fehlt|fehlen)\b/i.test(t);
    const fremdesGeschoss = /\b(obergeschoss|dachgeschoss|untergeschoss|keller)\b/i.test(t) && /\b(wohn|nutz|räume|raeume|schlaf|bad)\w*/i.test(t);
    if (verneinung || fremdesGeschoss) verworfen.push(t);
    else behalten.push(t);
  }
  return { text: behalten.join('\n'), verworfen };
}
