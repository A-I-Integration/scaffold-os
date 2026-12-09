import { steuerZeile, bank2Zeile } from '@/lib/firma-zusatz';
import { positionDetailZeilen, regieSummeText, type StrukturPosition } from './rechnung-position';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { readFile } from 'fs/promises';
import path from 'path';
import type { Invoice } from './invoice-pdf';
import { leistungsdatumFuer, steuerFall, aufbewahrungsHinweis, kundenUstIdZeile } from './rechnung-steuer';

// ============================================================
// SCAFFOLD OS – Rechnungs-PDF für E-Rechnung (Phase 39, Nachtrag)
//
// NUR serverseitig verwendet (Node.js, in app/api/invoices/zugferd).
// Anders als die bestehende generateInvoicePDF() (jsPDF, läuft im
// Browser, Schriftart nicht eingebettet) baut diese Version die
// Rechnung mit pdf-lib + eingebetteter Schriftart (Liberation Sans –
// SIL Open Font License, metrikkompatibel zu Helvetica/Arial), damit
// die ZUGFeRD-Ausgabe auch die PDF/A-3-Anforderung "jede verwendete
// Schriftart muss eingebettet sein" erfüllt.
//
// Bewusst NICHT im Browser genutzt: die Schriftdateien sind ~410 KB
// je Schnitt – im Server-Bundle unproblematisch (läuft nur bei
// diesem einen Endpunkt), im Client-Bundle wäre es unnötiger Ballast
// für alle, die nur normale PDFs herunterladen.
// ============================================================

const fmtEur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDate = (d: string | null) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('de-DE') : '–');
const blau = rgb(30 / 255, 58 / 255, 138 / 255);
const grauDunkel = rgb(15 / 255, 23 / 255, 42 / 255);
const grauMittel = rgb(71 / 255, 85 / 255, 105 / 255);
const grauHell = rgb(248 / 255, 250 / 255, 252 / 255);
const weiss = rgb(1, 1, 1);

export async function generateInvoicePdfCompliant(inv: Invoice): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const assetsDir = path.join(process.cwd(), 'lib/assets');
  const font = await doc.embedFont(await readFile(path.join(assetsDir, 'LiberationSans-Regular.ttf')));
  const fontBold = await doc.embedFont(await readFile(path.join(assetsDir, 'LiberationSans-Bold.ttf')));

  const page = doc.addPage([595.28, 841.89]); // A4
  const W = page.getWidth();
  let y = 841.89;

  const cs = inv.company_snapshot || {};
  const typeLabel: Record<string, string> = { standard: 'RECHNUNG', abschlag: 'ABSCHLAGSRECHNUNG', schluss: 'SCHLUSSRECHNUNG', gutschrift: 'GUTSCHRIFT' };

  // Kopf
  page.drawRectangle({ x: 0, y: y - 35, width: W, height: 35, color: blau });
  const titel = typeLabel[inv.invoice_type || 'standard'] || 'RECHNUNG';
  // Firmenname des Betriebs (nicht der Name der Software); so groß wie möglich, ohne in den Titel rechts zu laufen
  const kopfName = typeof cs.company_name === 'string' && cs.company_name.trim() ? cs.company_name.trim() : 'SCAFFOLD OS';
  const kopfPlatz = W - 28 - fontBold.widthOfTextAtSize(titel, 22) - 22;
  let kopfGroesse = 18;
  while (kopfGroesse > 9 && fontBold.widthOfTextAtSize(kopfName, kopfGroesse) > kopfPlatz) kopfGroesse -= 0.5;
  page.drawText(kopfName, { x: 14, y: y - 23, size: kopfGroesse, font: fontBold, color: weiss, maxWidth: kopfPlatz });
  page.drawText(titel, { x: W - 14 - fontBold.widthOfTextAtSize(titel, 22), y: y - 23, size: 22, font: fontBold, color: weiss });
  y -= 45;

  const senderLine = [cs.company_name, [cs.street, [cs.zip, cs.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean).join(' • ');
  if (senderLine) { page.drawText(senderLine, { x: 14, y: y + 5, size: 7, font, color: grauMittel }); }
  { const t = [inv.customer_number ? `Kundennummer: ${inv.customer_number}` : '', inv.projektnummer ? `Projektnummer: ${inv.projektnummer}` : ''].filter(Boolean).join('   '); if (t) page.drawText(t, { x: W - 14 - fontBold.widthOfTextAtSize(t, 8), y: y + 5, size: 8, font: fontBold, color: grauMittel }); }

  // Empfänger- und Rechnungsdaten-Box
  page.drawRectangle({ x: 14, y: y - 46, width: 240, height: 46, color: grauHell });
  page.drawText('RECHNUNGSEMPFÄNGER', { x: 18, y: y - 8, size: 8, font: fontBold, color: grauMittel });
  page.drawText(inv.customer_name, { x: 18, y: y - 20, size: 9, font, color: grauDunkel });
  if (inv.customer_address) page.drawText(inv.customer_address.slice(0, 60), { x: 18, y: y - 32, size: 9, font, color: grauDunkel });
  { const ustZeile = kundenUstIdZeile(inv); if (ustZeile) page.drawText(ustZeile, { x: 18, y: y - 42, size: 8, font, color: grauDunkel }); }

  const hatKopf = true; // Leistungsdatum ist Pflichtangabe: immer ausweisen
  page.drawRectangle({ x: 288, y: y - (hatKopf ? 56 : 46), width: 235, height: hatKopf ? 56 : 46, color: grauHell });
  page.drawText('RECHNUNGSDATEN', { x: 292, y: y - 8, size: 8, font: fontBold, color: grauMittel });
  page.drawText(`Rechnungs-Nr.: ${inv.invoice_number}`, { x: 292, y: y - 20, size: 9, font, color: grauDunkel });
  page.drawText(`Datum: ${fmtDate(inv.invoice_date)}`, { x: 292, y: y - 32, size: 9, font, color: grauDunkel });
  page.drawText(`Zahlbar bis: ${fmtDate(inv.due_date)}`, { x: 292, y: y - 44, size: 9, font, color: grauDunkel });
  if (hatKopf) {
    const extra = [inv.geruest_nr ? `Gerüst-Nr.: ${inv.geruest_nr}` : '', `Leistungsdatum: ${fmtDate(leistungsdatumFuer(inv).datum)}${leistungsdatumFuer(inv).eigene ? '' : ' (= Rechnungsdatum)'}`].filter(Boolean).join('   ');
    page.drawText(extra, { x: 292, y: y - 53, size: 8, font, color: grauDunkel });
  }
  y -= hatKopf ? 70 : 60;

  // Leistungen
  page.drawText('Leistungen', { x: 14, y, size: 12, font: fontBold, color: blau });
  y -= 15;

  const spalten = [
    { label: 'Pos.', w: 22, x: 14, align: 'left' as const },
    { label: 'Bezeichnung', w: 250, x: 36, align: 'left' as const },
    { label: 'Menge', w: 45, x: 286, align: 'right' as const },
    { label: 'Einh.', w: 40, x: 331, align: 'center' as const },
    { label: 'Einzel', w: 55, x: 371, align: 'right' as const },
    { label: 'Gesamt', w: 65, x: 426, align: 'right' as const },
  ];
  const tabelleBreite = 491;
  page.drawRectangle({ x: 14, y: y - 14, width: tabelleBreite, height: 14, color: blau });
  spalten.forEach((s) => {
    const tx = s.align === 'right' ? s.x + s.w - 4 - fontBold.widthOfTextAtSize(s.label, 8) : s.align === 'center' ? s.x + s.w / 2 - fontBold.widthOfTextAtSize(s.label, 8) / 2 : s.x + 2;
    page.drawText(s.label, { x: tx, y: y - 10, size: 8, font: fontBold, color: weiss });
  });
  y -= 14;

  // Mit Titeln (aus dem Angebot): Titelzeile 1.0, Positionen 1.1 …, Summe je Titel (ab zwei Titeln). Ohne Titel wie bisher.
  type Zeile = { art: 'titel' | 'summe' | 'pos'; nr: string; text: string; p?: StrukturPosition; summe?: number; idx: number };
  const rohPos = (inv.positions || []) as unknown as StrukturPosition[];
  const zeilenListe: Zeile[] = [];
  if (rohPos.some((p) => String(p?.titel || '').trim())) {
    const namen: string[] = [];
    rohPos.forEach((p) => { const n = String(p?.titel || '').trim(); if (!namen.includes(n)) namen.push(n); });
    const mitSumme = namen.filter((n) => n).length >= 2;
    namen.forEach((n, t) => {
      if (n) zeilenListe.push({ art: 'titel', nr: `${t + 1}.0`, text: n, idx: -1 });
      let summe = 0, m = 0;
      rohPos.forEach((p, i) => {
        if (String(p?.titel || '').trim() !== n) return;
        m += 1; summe += Math.round(Number(p.menge) * Number(p.einzelpreis) * 100) / 100;
        zeilenListe.push({ art: 'pos', nr: n ? `${t + 1}.${m}` : '', text: String(p.bezeichnung), p, idx: i });
      });
      if (n && mitSumme) zeilenListe.push({ art: 'summe', nr: '', text: `Summe ${n}`, summe: Math.round(summe * 100) / 100, idx: -1 });
    });
  } else {
    rohPos.forEach((p, i) => zeilenListe.push({ art: 'pos', nr: String(i + 1), text: String(p.bezeichnung), p, idx: i }));
  }
  zeilenListe.forEach((z, i) => {
    const rowH = 13;
    if (z.art !== 'pos') {
      const fett = fontBold;
      if (z.art === 'titel') page.drawText(z.nr, { x: spalten[0].x + 2, y: y - rowH + 4, size: 8, font: fett, color: grauDunkel });
      const label = z.text.slice(0, 70); page.drawText(label, { x: z.art === 'summe' ? spalten[5].x - 10 - fett.widthOfTextAtSize(label, 8) : spalten[1].x + 2, y: y - rowH + 4, size: 8, font: fett, color: grauDunkel });
      if (z.art === 'summe') { const t = fmtEur(z.summe || 0) + ' €'; page.drawText(t, { x: spalten[5].x + spalten[5].w - 4 - fett.widthOfTextAtSize(t, 8), y: y - rowH + 4, size: 8, font: fett, color: grauDunkel }); }
      y -= rowH;
      return;
    }
    const p = z.p as StrukturPosition;
    if (i % 2 === 1) page.drawRectangle({ x: 14, y: y - rowH, width: tabelleBreite, height: rowH, color: grauHell });
    const werte = [z.nr, String(p.bezeichnung).slice(0, 55), fmtEur(Number(p.menge)), p.einheit || 'Stk.', fmtEur(Number(p.einzelpreis)) + ' €', fmtEur(Number(p.menge) * Number(p.einzelpreis)) + ' €'];
    spalten.forEach((s, ci) => {
      const text = werte[ci];
      const tx = s.align === 'right' ? s.x + s.w - 4 - font.widthOfTextAtSize(text, 8) : s.align === 'center' ? s.x + s.w / 2 - font.widthOfTextAtSize(text, 8) / 2 : s.x + 2;
      page.drawText(text, { x: tx, y: y - rowH + 4, size: 8, font, color: grauDunkel });
    });
    y -= rowH;
    // Detailzeilen (Art, Maße, Faktor, Mitarbeiter, Tätigkeit) klein unter der Bezeichnung
    positionDetailZeilen(p).forEach((zeile) => {
      if (i % 2 === 1) page.drawRectangle({ x: 14, y: y - 10, width: tabelleBreite, height: 10, color: grauHell });
      page.drawText(zeile.slice(0, 90), { x: 38, y: y - 8, size: 7, font, color: grauMittel });
      y -= 10;
    });
  });
  y -= 15;
  const regieText = regieSummeText(inv.positions || []);
  if (regieText) {
    page.drawText(regieText, { x: 14, y: y + 4, size: 8, font, color: grauMittel });
    y -= 10;
  }

  // Summenblock
  page.drawRectangle({ x: 310, y: y - 42, width: 195, height: 42, color: grauHell });
  page.drawText('Nettobetrag', { x: 316, y: y - 8, size: 9, font, color: grauMittel });
  page.drawText(fmtEur(Number(inv.net_amount)) + ' €', { x: 495 - font.widthOfTextAtSize(fmtEur(Number(inv.net_amount)) + ' €', 9), y: y - 8, size: 9, font, color: grauMittel });
  const zzgl = steuerFall(inv).satz > 0 ? (inv.steuerfall === 'lu_tva' ? `zzgl. ${Number(inv.tax_rate)} % TVA (Luxemburg)` : `zzgl. ${Number(inv.tax_rate)} % Umsatzsteuer`) : 'Umsatzsteuer 0 % (siehe Hinweis)';
  page.drawText(zzgl, { x: 316, y: y - 17, size: 9, font, color: grauMittel });
  page.drawText(fmtEur(Number(inv.tax_amount)) + ' €', { x: 495 - font.widthOfTextAtSize(fmtEur(Number(inv.tax_amount)) + ' €', 9), y: y - 17, size: 9, font, color: grauMittel });
  page.drawLine({ start: { x: 316, y: y - 22 }, end: { x: 495, y: y - 22 }, thickness: 0.5, color: rgb(203 / 255, 213 / 255, 225 / 255) });
  page.drawText('RECHNUNGSBETRAG', { x: 316, y: y - 33, size: 11, font: fontBold, color: grauDunkel });
  const brutto = fmtEur(Number(inv.gross_amount)) + ' €';
  page.drawText(brutto, { x: 495 - fontBold.widthOfTextAtSize(brutto, 11), y: y - 33, size: 11, font: fontBold, color: grauDunkel });
  y -= 55;

  // Zahlungshinweis (echter Zeilenumbruch statt Abschneiden)
  const bankLine = cs.iban ? ` an ${cs.bank_name || 'unsere Bank'}, IBAN ${cs.iban}${cs.bic ? ', BIC ' + cs.bic : ''}` : '';
  const hinweis = `Bitte überweisen Sie den Rechnungsbetrag bis zum ${fmtDate(inv.due_date)}${bankLine} unter Angabe der Rechnungsnummer ${inv.invoice_number}.`;
  const wrapText = (text: string, maxWidth: number, size: number) => {
    const words = text.split(' ');
    const lines: string[] = [];
    let current = '';
    for (const w of words) {
      const test = current ? current + ' ' + w : w;
      if (font.widthOfTextAtSize(test, size) > maxWidth && current) { lines.push(current); current = w; }
      else current = test;
    }
    if (current) lines.push(current);
    return lines;
  };
  const hinweisZeilen = wrapText(hinweis, 500, 8);
  hinweisZeilen.forEach((line, i) => {
    page.drawText(line, { x: 14, y: y - i * 10, size: 8, font, color: grauMittel });
  });
  y -= hinweisZeilen.length * 10 + 8;

  // Bemerkungen (zusätzliche Vereinbarungen). Passt der Block nicht über die Fußzeile, kommt er auf eine Folgeseite.
  const bemerkung = [inv.notes, aufbewahrungsHinweis(inv)].filter(Boolean).join('\n\n').replace(/[^\n\u0020-\u007E\u00A0-\u00FF€–—‘’“”•…]/g, '?').trim();
  if (bemerkung) {
    const zeilen = bemerkung.split('\n').flatMap((z) => (z.trim() ? wrapText(z, 500, 8) : ['']));
    let seite = page;
    let ny = y;
    if (ny - 14 - zeilen.length * 10 < 80) { seite = doc.addPage([595.28, 841.89]); ny = 800; }
    seite.drawText('Bemerkungen', { x: 14, y: ny, size: 9, font: fontBold, color: grauDunkel });
    ny -= 12;
    for (const z of zeilen) {
      if (ny < 80) { seite = doc.addPage([595.28, 841.89]); ny = 800; }
      if (z) seite.drawText(z, { x: 14, y: ny, size: 8, font, color: grauMittel });
      ny -= 10;
    }
  }

  // Fußzeile: § 14 UStG Pflichtangaben
  let fy = 40;
  const footerParts = [
    [cs.company_name, [cs.street, [cs.zip, cs.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean).join(' • '),
    [cs.phone ? 'Tel. ' + cs.phone : '', cs.email || ''].filter(Boolean).join(' • '),
    steuerZeile(cs),
    [cs.bank_name || '', cs.iban ? 'IBAN ' + cs.iban : ''].filter(Boolean).join(' • '),
    bank2Zeile(cs, ' • ', false),
  ].filter(Boolean);
  footerParts.forEach((line) => {
    const tw = font.widthOfTextAtSize(line, 7);
    page.drawText(line, { x: W / 2 - tw / 2, y: fy, size: 7, font, color: rgb(148 / 255, 163 / 255, 184 / 255) });
    fy -= 9;
  });

  return doc.save();
}
