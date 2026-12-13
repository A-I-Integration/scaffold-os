import { steuerZeile, bank2Zeile } from '@/lib/firma-zusatz';
import { kopfBezugTeile, zahlungsAufstellung, leistungszeitraumTeil } from './rechnung-kopf';
import { regieSummeText } from './rechnung-position';
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { readFile } from 'fs/promises';
import path from 'path';
import type { Invoice } from './invoice-pdf';
import { baueLayoutZeilen, trenneAbzuege, leistungswert, teileInSeiten, type LayoutPosition } from './rechnung-layout';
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

  let page = doc.addPage([595.28, 841.89]); // A4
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
    const extra = [inv.geruest_nr ? `Gerüst-Nr.: ${inv.geruest_nr}` : '', (leistungszeitraumTeil(inv)?.text ?? `Leistungsdatum: ${fmtDate(leistungsdatumFuer(inv).datum)}${leistungsdatumFuer(inv).eigene ? '' : ' (= Rechnungsdatum)'}`)].filter(Boolean).join('   ');
    page.drawText(extra, { x: 292, y: y - 53, size: 8, font, color: grauDunkel });
  }
  y -= hatKopf ? 70 : 60;
  // Bezug: Projekt, Bestellnummer des Kunden, Aufmaß (nur, was vorliegt); bei langem Text höchstens zwei Zeilen
  {
    const bezugText = kopfBezugTeile(inv).join('   ').replace(/[^\n\u0020-\u007E\u00A0-\u00FF€–—‘’“”•…²³]/g, '?');
    if (bezugText) {
      const worte = bezugText.split(' ');
      const zeilen: string[] = []; let akt = '';
      for (const w of worte) { const t = akt ? akt + ' ' + w : w; if (font.widthOfTextAtSize(t, 8) > 509 && akt) { zeilen.push(akt); akt = w; } else akt = t; }
      zeilen.push(akt);
      zeilen.slice(0, 2).forEach((z, i) => page.drawText(z, { x: 14, y: y + 6 - i * 10, size: 8, font, color: grauMittel }));
      y -= Math.min(zeilen.length, 2) * 10 + 2;
    }
  }

  // Leistungen: dieselbe Gliederung wie das Browser-PDF (lib/invoice-pdf.ts): Ordnungszahl, Gruppensummen, Übertrag und Zwischensumme je Seite,
  // darunter Leistungswert und vorangegangene Rechnungen. Die Zeilen kommen aus lib/rechnung-layout.ts (eine Quelle für beide PDFs).
  page.drawText('Leistungen', { x: 14, y, size: 12, font: fontBold, color: blau });
  y -= 15;

  const sauber = (t: string) => String(t ?? '').replace(/[^\n -~ -ÿ€–—‘’“”•…²³]/g, '?');
  const umbruch = (text: string, maxWidth: number, size: number, f: typeof font): string[] => {
    const aus: string[] = [];
    for (const absatz of sauber(text).split('\n')) {
      let aktuell = '';
      for (const wort of absatz.split(' ')) {
        const test = aktuell ? aktuell + ' ' + wort : wort;
        if (f.widthOfTextAtSize(test, size) > maxWidth && aktuell) { aus.push(aktuell); aktuell = wort; } else aktuell = test;
      }
      aus.push(aktuell);
    }
    return aus;
  };
  const RAND_L = 14, RAND_R = 523; // wie Kopf (Empfänger- und Rechnungsdaten-Box)
  const XPOS = RAND_L, XMENGE_R = 132, XTEXT = 140, XTEXT_R = 398, XEP_R = 462, XGP_R = RAND_R;
  const ZEILE = 10, POLSTER = 5, KOPFH = 16, SUMMEH = 16, UNTEN = 98;
  const mengeText = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 3 });
  const { leistung, abzuege } = trenneAbzuege((inv.positions || []) as unknown as LayoutPosition[]);
  const zeilen = baueLayoutZeilen(leistung);
  const zeilenText = zeilen.map((z) => (z.typ === 'position' ? umbruch([z.text, ...z.detail].join('\n'), XTEXT_R - XTEXT, 8, font) : [sauber(z.text)]));
  const hoehen = zeilen.map((z, i) => (z.typ === 'position' ? zeilenText[i].length * ZEILE + POLSTER : ZEILE + POLSTER + 1));
  const bildHoehe = (top: number) => top - UNTEN;
  const ersteSeiteTop = y;
  const FOLGE_TOP = 770;
  const seiten = teileInSeiten(hoehen, bildHoehe(ersteSeiteTop) - KOPFH - SUMMEH, bildHoehe(FOLGE_TOP) - KOPFH - 2 * SUMMEH, zeilen.map((z) => z.typ === 'titel'));
  const rechts = (seite: typeof page, text: string, xr: number, yy: number, f: typeof font, size = 8) => seite.drawText(text, { x: xr - f.widthOfTextAtSize(text, size), y: yy, size, font: f, color: grauDunkel });
  const tabellenKopf = (seite: typeof page, yy: number) => {
    seite.drawText('Position', { x: XPOS, y: yy - 11, size: 8, font: fontBold, color: grauDunkel });
    rechts(seite, 'Menge EH', XMENGE_R, yy - 11, fontBold);
    seite.drawText('Beschreibung', { x: XTEXT, y: yy - 11, size: 8, font: fontBold, color: grauDunkel });
    rechts(seite, 'Einzelpreis €', XEP_R, yy - 11, fontBold);
    rechts(seite, 'Gesamtpreis €', XGP_R, yy - 11, fontBold);
    seite.drawLine({ start: { x: RAND_L, y: yy - KOPFH }, end: { x: RAND_R, y: yy - KOPFH }, thickness: 0.6, color: grauDunkel });
    return yy - KOPFH;
  };
  let lfd = 0;
  let aktSeite = page;
  seiten.forEach((idx, si) => {
    if (si > 0) {
      aktSeite = doc.addPage([595.28, 841.89]);
      aktSeite.drawText(`${si + 1}. Seite zur Rechnung ${inv.invoice_number} vom ${fmtDate(inv.invoice_date)}`, { x: RAND_L, y: 800, size: 9, font: fontBold, color: grauDunkel });
      y = FOLGE_TOP;
    }
    y = tabellenKopf(aktSeite, y);
    if (si > 0) {
      rechts(aktSeite, 'Übertrag:', XTEXT_R, y - 11, fontBold); rechts(aktSeite, fmtEur(lfd), XGP_R, y - 11, fontBold);
      y -= SUMMEH;
    }
    idx.forEach((i) => {
      const z = zeilen[i];
      const yy = y - ZEILE - 1;
      if (z.typ === 'titel') {
        aktSeite.drawText(sauber(z.oz), { x: XPOS, y: yy, size: 8, font: fontBold, color: grauDunkel });
        aktSeite.drawText(zeilenText[i][0], { x: XTEXT, y: yy, size: 8, font: fontBold, color: grauDunkel });
      } else if (z.typ === 'summe') {
        aktSeite.drawText(zeilenText[i][0], { x: XTEXT, y: yy, size: 8, font: fontBold, color: grauDunkel });
        aktSeite.drawLine({ start: { x: XEP_R + 6, y: y - 1 }, end: { x: XGP_R, y: y - 1 }, thickness: 0.6, color: grauDunkel });
        rechts(aktSeite, fmtEur(z.gp ?? 0), XGP_R, yy, fontBold);
      } else {
        aktSeite.drawText(sauber(z.oz), { x: XPOS, y: yy, size: 8, font, color: grauDunkel });
        if (z.menge != null) rechts(aktSeite, `${mengeText(z.menge)} ${sauber(z.einheit)}`.trim(), XMENGE_R, yy, font);
        zeilenText[i].forEach((t, k) => aktSeite.drawText(t, { x: XTEXT, y: yy - k * ZEILE, size: 8, font: k === 0 ? font : font, color: k === 0 ? grauDunkel : grauMittel }));
        if (z.ep != null) rechts(aktSeite, fmtEur(z.ep), XEP_R, yy, font);
        if (z.gp != null) rechts(aktSeite, fmtEur(z.gp), XGP_R, yy, font);
      }
      y -= hoehen[i];
      lfd = Math.round((lfd + z.additiv) * 100) / 100;
    });
    if (si < seiten.length - 1) {
      rechts(aktSeite, 'Zwischensumme:', XTEXT_R, y - 11, fontBold); rechts(aktSeite, fmtEur(lfd), XGP_R, y - 11, fontBold);
      const folgt = `Seite ${si + 2} folgt`;
      aktSeite.drawLine({ start: { x: W / 2 - 28, y: 92 }, end: { x: W / 2 + 28, y: 92 }, thickness: 0.4, color: grauMittel });
      aktSeite.drawText(folgt, { x: W / 2 - font.widthOfTextAtSize(folgt, 8) / 2, y: 82, size: 8, font, color: grauMittel });
    }
  });
  page = aktSeite;
  const letztePositionsSeite = aktSeite;
  const yEndePositionen = y;
  y -= 14;
  // Rutscht der Rest (Abzüge/Summenblock) auf eine neue Seite: die Vorseite bekommt Zwischensumme und „Seite n folgt“,
  // die neue Seite dieselbe Kopfzeile wie die anderen Folgeseiten und den Übertrag – so bleibt jede Seite der Rechnung zuzuordnen.
  const aufNeueSeite = () => {
    const n = doc.getPageCount() + 1;
    const zy = page === letztePositionsSeite ? yEndePositionen : y;
    if (zy - 14 > UNTEN) { rechts(page, 'Zwischensumme:', XTEXT_R, zy - 11, fontBold); rechts(page, fmtEur(lfd), XGP_R, zy - 11, fontBold); }
    const folgt = `Seite ${n} folgt`;
    page.drawLine({ start: { x: W / 2 - 28, y: 92 }, end: { x: W / 2 + 28, y: 92 }, thickness: 0.4, color: grauMittel });
    page.drawText(folgt, { x: W / 2 - font.widthOfTextAtSize(folgt, 8) / 2, y: 82, size: 8, font, color: grauMittel });
    page = doc.addPage([595.28, 841.89]);
    page.drawText(`${n}. Seite zur Rechnung ${inv.invoice_number} vom ${fmtDate(inv.invoice_date)}`, { x: RAND_L, y: 800, size: 9, font: fontBold, color: grauDunkel });
    rechts(page, 'Übertrag:', XTEXT_R, 782, fontBold); rechts(page, fmtEur(lfd), XGP_R, 782, fontBold);
    y = 764;
  };
  const regieText = regieSummeText(inv.positions || []);
  if (regieText) {
    page.drawText(regieText, { x: 14, y: y + 4, size: 8, font, color: grauMittel });
    y -= 10;
  }
  // Leistungswert und vorangegangene Rechnungen (Abschläge), wenn welche abgezogen wurden
  if (abzuege.length > 0) {
    const satz = Number(inv.tax_rate) || 0;
    const lw = leistungswert(leistung, satz);
    const bloecke: { fett: boolean; text: string; spalten: string[] }[] = [
      { fett: true, text: 'Leistungswert netto', spalten: ['', '', fmtEur(lw.netto) + ' €'] },
      { fett: true, text: `MwSt ${satz} %`, spalten: ['', '', fmtEur(lw.ust) + ' €'] },
      { fett: true, text: 'Gesamtleistung brutto', spalten: ['', '', fmtEur(lw.brutto) + ' €'] },
      ...abzuege.map((a) => {
        const m = String(a.datum).match(/^(\d{4})-(\d{2})-(\d{2})/);
        const datum = m ? `${m[3]}.${m[2]}.${m[1]}` : a.datum;
        const zusatz = a.teilweise ? ' (anteilig bezahlt)' : a.gezahlt === false ? ' (noch nicht bezahlt)' : '';
        return { fett: false, text: `abzgl. Abschlagsrechnung ${a.nummer} vom ${datum}${zusatz}`, spalten: [`Netto ${fmtEur(a.netto)}`, `MwSt ${fmtEur(a.ust)}`, `Brutto -${fmtEur(a.brutto)} €`] };
      }),
    ];
    if (y - 20 - bloecke.length * 12 < UNTEN + 70) aufNeueSeite();
    page.drawText('Vorangegangene Rechnungen', { x: RAND_L, y, size: 9, font: fontBold, color: grauDunkel });
    y -= 6;
    bloecke.forEach((b) => {
      y -= 12;
      const f = b.fett ? fontBold : font;
      page.drawText(sauber(b.text).slice(0, 62), { x: RAND_L, y, size: 8, font: f, color: grauDunkel });
      rechts(page, b.spalten[0], 380, y, f); rechts(page, b.spalten[1], 450, y, f); rechts(page, b.spalten[2], XGP_R, y, f);
    });
    y -= 22;
    page.drawText('Restbetrag dieser Rechnung', { x: RAND_L, y: y + 8, size: 9, font: fontBold, color: grauDunkel });
    y -= 6;
  }

  // Summenblock (braucht ca. 60 pt über der Fußzeile; sonst auf eine neue Seite)
  const zs = zahlungsAufstellung(inv);
  if (y - 55 - (zs ? 26 : 0) < UNTEN) aufNeueSeite();
  page.drawRectangle({ x: 310, y: y - 42, width: 195, height: 42, color: grauHell });
  page.drawText('Nettobetrag', { x: 316, y: y - 8, size: 9, font, color: grauMittel });
  page.drawText(fmtEur(Number(inv.net_amount)) + ' €', { x: 495 - font.widthOfTextAtSize(fmtEur(Number(inv.net_amount)) + ' €', 9), y: y - 8, size: 9, font, color: grauMittel });
  const zzgl = steuerFall(inv).satz > 0 ? (inv.steuerfall === 'lu_tva' ? `zzgl. ${Number(inv.tax_rate)} % TVA (Luxemburg)` : `zzgl. ${Number(inv.tax_rate)} % Umsatzsteuer`) : 'Umsatzsteuer 0 % (siehe Hinweis)';
  page.drawText(zzgl, { x: 316, y: y - 17, size: 9, font, color: grauMittel });
  page.drawText(fmtEur(Number(inv.tax_amount)) + ' €', { x: 495 - font.widthOfTextAtSize(fmtEur(Number(inv.tax_amount)) + ' €', 9), y: y - 17, size: 9, font, color: grauMittel });
  page.drawLine({ start: { x: 316, y: y - 22 }, end: { x: 495, y: y - 22 }, thickness: 0.5, color: rgb(203 / 255, 213 / 255, 225 / 255) });
  const brutto = fmtEur(Number(inv.gross_amount)) + ' €';
  // Schrift verkleinern, wenn Bezeichnung und Betrag sonst ineinanderlaufen (sehr hohe Beträge)
  let bGroesse = 11;
  while (bGroesse > 7 && fontBold.widthOfTextAtSize('RECHNUNGSBETRAG', bGroesse) + fontBold.widthOfTextAtSize(brutto, bGroesse) + 10 > 179) bGroesse -= 0.5;
  page.drawText('RECHNUNGSBETRAG', { x: 316, y: y - 33, size: bGroesse, font: fontBold, color: grauDunkel });
  page.drawText(brutto, { x: 495 - fontBold.widthOfTextAtSize(brutto, bGroesse), y: y - 33, size: bGroesse, font: fontBold, color: grauDunkel });
  y -= 55;
  // Zahlungsaufstellung: nur wenn schon gezahlt wurde
  if (zs) {
    const gz = '-' + fmtEur(zs.gezahlt) + ' €';
    const of = fmtEur(zs.offen) + ' €';
    page.drawText('Bereits gezahlt', { x: 316, y: y + 2, size: 9, font, color: grauMittel });
    page.drawText(gz, { x: 495 - font.widthOfTextAtSize(gz, 9), y: y + 2, size: 9, font, color: grauMittel });
    page.drawText('Offene Gesamtforderung', { x: 316, y: y - 9, size: 9, font: fontBold, color: grauDunkel });
    page.drawText(of, { x: 495 - fontBold.widthOfTextAtSize(of, 9), y: y - 9, size: 9, font: fontBold, color: grauDunkel });
    y -= 26;
  }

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
  // Fußzeile auf jeder Seite (die Tabelle kann sich über mehrere Seiten erstrecken)
  doc.getPages().forEach((seite) => {
    fy = 40;
    footerParts.forEach((line) => {
      const tw = font.widthOfTextAtSize(line, 7);
      seite.drawText(line, { x: W / 2 - tw / 2, y: fy, size: 7, font, color: rgb(148 / 255, 163 / 255, 184 / 255) });
      fy -= 9;
    });
  });

  return doc.save();
}
