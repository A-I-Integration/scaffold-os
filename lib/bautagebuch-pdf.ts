import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { readFile } from 'fs/promises';
import path from 'path';
import { deDatum, wochentag } from './bautagebuch';

// ============================================================
// SCAFFOLD OS – Bautagebuch als PDF (nur serverseitig; pdf-lib, Schrift eingebettet)
// Einträge in zeitlicher Reihenfolge, je Tag ein Block. Fotos nur auf Wunsch.
// ============================================================

export interface BautagebuchPdfEintrag {
  datum: string; wetter?: string | null; temperatur?: number | null; anwesende: string[]
  taetigkeiten?: string | null; besonderheiten?: string | null; behinderungen?: string | null; fotos?: string[]
}
export interface BautagebuchPdfDaten {
  projektName?: string | null; baustelle?: string | null; kundeName?: string | null
  firma?: { company_name?: string; street?: string; zip?: string; city?: string } | null
  eintraege: BautagebuchPdfEintrag[]
}

const dunkel = rgb(15 / 255, 23 / 255, 42 / 255), mittel = rgb(71 / 255, 85 / 255, 105 / 255), hell = rgb(244 / 255, 246 / 255, 249 / 255), akzent = rgb(232 / 255, 89 / 255, 12 / 255), weiss = rgb(1, 1, 1);

export function umbrechen(text: string, font: { widthOfTextAtSize: (t: string, s: number) => number }, size: number, breite: number): string[] {
  const zeilen: string[] = [];
  for (const absatz of String(text || '').split(/\r?\n/)) {
    let aktuell = '';
    for (const wort of absatz.split(/\s+/).filter(Boolean)) {
      // sehr lange Wörter hart trennen, damit nichts über den Rand läuft
      let w = wort;
      while (font.widthOfTextAtSize(w, size) > breite && w.length > 1) {
        let n = w.length - 1;
        while (n > 1 && font.widthOfTextAtSize(w.slice(0, n), size) > breite) n--;
        if (aktuell) { zeilen.push(aktuell); aktuell = ''; }
        zeilen.push(w.slice(0, n)); w = w.slice(n);
      }
      const probe = aktuell ? `${aktuell} ${w}` : w;
      if (font.widthOfTextAtSize(probe, size) <= breite) aktuell = probe;
      else { if (aktuell) zeilen.push(aktuell); aktuell = w; }
    }
    zeilen.push(aktuell);
  }
  return zeilen;
}

function bildBytes(dataUrl: string): { bytes: Uint8Array; typ: 'png' | 'jpg' } | null {
  const m = /^data:image\/(png|jpe?g);base64,(.+)$/.exec(dataUrl);
  if (!m) return null; // WebP kann das PDF nicht einbetten; die App wandelt Fotos vorher in JPEG um
  return { bytes: Uint8Array.from(Buffer.from(m[2], 'base64')), typ: m[1] === 'png' ? 'png' : 'jpg' };
}

export async function erzeugeBautagebuch(d: BautagebuchPdfDaten): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const dir = path.join(process.cwd(), 'lib/assets');
  const font = await doc.embedFont(await readFile(path.join(dir, 'LiberationSans-Regular.ttf')));
  const fett = await doc.embedFont(await readFile(path.join(dir, 'LiberationSans-Bold.ttf')));
  const W = 595.28, H = 841.89, R = 40;
  let page: PDFPage = doc.addPage([W, H]);
  let y = H;

  const kopf = () => {
    page.drawRectangle({ x: 0, y: H - 38, width: W, height: 38, color: akzent });
    page.drawText(d.firma?.company_name || 'SCAFFOLD OS', { x: R, y: H - 25, size: 15, font: fett, color: weiss });
    const titel = 'BAUTAGEBUCH';
    page.drawText(titel, { x: W - R - fett.widthOfTextAtSize(titel, 18), y: H - 26, size: 18, font: fett, color: weiss });
  };
  const neueSeite = () => { page = doc.addPage([W, H]); y = H - 50; };
  const platz = (h: number) => { if (y - h < 60) neueSeite(); };
  const text = (t: string, x: number, size = 9, f: PDFFont = font, farbe = dunkel) => page.drawText(t, { x, y, size, font: f, color: farbe });

  kopf();
  y = H - 62;
  const zeilen: [string, string][] = [
    ['Baustelle', [d.projektName, d.baustelle].filter(Boolean).join(' – ') || '–'],
    ['Auftraggeber', d.kundeName || '–'],
    ['Zeitraum', d.eintraege.length ? `${deDatum(d.eintraege[0].datum)} bis ${deDatum(d.eintraege[d.eintraege.length - 1].datum)} (${d.eintraege.length} Einträge)` : '–'],
  ];
  page.drawRectangle({ x: R, y: y - 50, width: W - 2 * R, height: 54, color: hell });
  for (const [k, v] of zeilen) { y -= 14; text(k, R + 8, 8, fett, mittel); text(v.slice(0, 90), R + 90, 9.5); }
  y -= 26;

  const abschnitt = (titel: string, inhalt: string) => {
    if (!inhalt.trim()) return;
    platz(30); text(titel, R + 6, 8, fett, mittel); y -= 12;
    for (const z of umbrechen(inhalt, font, 9.5, W - 2 * R - 12)) { platz(14); text(z, R + 6, 9.5); y -= 12.5; }
    y -= 4;
  };

  for (const e of d.eintraege) {
    platz(60);
    page.drawRectangle({ x: R, y: y - 15, width: W - 2 * R, height: 17, color: hell });
    y -= 11;
    text(`${wochentag(e.datum)}, ${deDatum(e.datum)}`, R + 6, 10.5, fett);
    const wt = [e.wetter, e.temperatur !== null && e.temperatur !== undefined ? `${String(e.temperatur).replace('.', ',')} °C` : ''].filter(Boolean).join(' · ');
    if (wt) page.drawText(wt, { x: W - R - 6 - font.widthOfTextAtSize(wt, 9), y, size: 9, font, color: mittel });
    y -= 14;
    if (e.anwesende.length) abschnitt(`Anwesend (${e.anwesende.length})`, e.anwesende.join(', '));
    abschnitt('Ausgeführte Arbeiten', e.taetigkeiten || '');
    abschnitt('Besonderheiten', e.besonderheiten || '');
    abschnitt('Behinderungen / Unterbrechungen', e.behinderungen || '');
    const bilder = (e.fotos || []).map(bildBytes).filter((b): b is NonNullable<typeof b> => !!b);
    if (bilder.length) {
      platz(100); text('Fotos', R + 6, 8, fett, mittel); y -= 6;
      const bw = (W - 2 * R - 12 - 16) / 3, bh = 95;
      for (let i = 0; i < bilder.length; i += 3) {
        platz(bh + 10); const oben = y;
        for (let j = 0; j < 3 && i + j < bilder.length; j++) {
          try {
            const b = bilder[i + j];
            const img = b.typ === 'png' ? await doc.embedPng(b.bytes) : await doc.embedJpg(b.bytes);
            const s = Math.min(bw / img.width, bh / img.height);
            page.drawImage(img, { x: R + 6 + j * (bw + 8), y: oben - img.height * s, width: img.width * s, height: img.height * s });
          } catch { /* beschädigtes Bild überspringen */ }
        }
        y = oben - bh - 6;
      }
    }
    y -= 8;
  }
  if (!d.eintraege.length) { text('Für diesen Zeitraum gibt es keine Einträge.', R, 10, font, mittel); y -= 20; }

  platz(60); y -= 20;
  page.drawLine({ start: { x: R, y }, end: { x: R + 230, y }, thickness: 0.7, color: mittel });
  page.drawLine({ start: { x: R + 260, y }, end: { x: R + 440, y }, thickness: 0.7, color: mittel });
  y -= 11;
  text('Name, Unterschrift Bauleitung', R, 8, font, mittel);
  text('Ort, Datum', R + 260, 8, font, mittel);
  return doc.save();
}
