// ============================================================
// SCAFFOLD OS – Auftragsbestätigung (AB) als PDF
//
// Zieht die Textbausteine aus company_settings (Phase 168):
//   ab_begleittext, ab_hinweis_diebstahl, ab_hinweis_parabolspiegel, ab_grussformel
// Vorlage wird automatisch anhand der Bestellnummer gewählt (mit vs. ohne Zeile „Bestellnummer:").
// Nummer der AB kommt aus data.auftragsbestaetigungNr (wird gesetzt, sobald das Projekt auf
// Status „angenommen" gesetzt ist – Nummernkreis „order_confirm" aus Phase 165/166).
// ============================================================

import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { zeichneKopf, schliesseDokumentAb, akzent } from './dokument-layout-pdf';
import { zeichneKopfName } from './invoice-pdf';
import { einsetzen } from './belegvorlagen';

export interface AbPosition {
  position: string;
  menge: string;
  einheit: string;
  beschreibung: string;
  einzelpreisEur: number;
  gesamtpreisEur: number;
}

export interface AbDaten {
  abNummer: string;
  kundenNr?: string | null;
  bestellnummer?: string | null;
  objekt?: string | null;
  datum: string;
  kundenname: string;
  kundenadresse: string;
  anrede?: string | null;
  sachbearbeiter?: string | null;
  positionen: AbPosition[];
  nettoEur: number;
  ustSatz: number;
  ustEur: number;
  bruttoEur: number;
  zahlungsziel?: string | null;
  companySnapshot: Record<string, any>;
  vorlagen: {
    begleittext: string;
    hinweisDiebstahl: string;
    hinweisParabolspiegel: string;
    grussformel: string;
  };
  firmenname: string;
}

const fmtEur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDate = (iso: string) => {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
};

/** Baut die Auftragsbestätigung als jsPDF-Dokument. */
export function generateAbPdf(daten: AbDaten): jsPDF {
  const doc = new jsPDF('p', 'mm', 'a4');
  const cs = daten.companySnapshot;

  if (!zeichneKopf(doc, 'AUFTRAGSBESTÄTIGUNG', cs)) {
    zeichneKopfName(doc, cs.company_name, 'AUFTRAGSBESTÄTIGUNG', 22);
  }

  // Empfänger-Anschrift (klassische DIN 5008 Position)
  let y = 50;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(60, 60, 60);
  doc.text(`${cs.company_name || ''} · ${cs.street || ''} · ${cs.zip || ''} ${cs.city || ''}`.trim(), 20, y - 4);
  doc.setFontSize(10); doc.setTextColor(0, 0, 0);
  const anschrift = [daten.anrede || '', daten.kundenname, ...daten.kundenadresse.split(/[,\n]/).map((s) => s.trim())].filter(Boolean);
  for (let i = 0; i < Math.min(anschrift.length, 5); i++) doc.text(anschrift[i], 20, y + i * 5);

  // Datum + Sachbearbeiter (rechts)
  doc.setFontSize(10);
  doc.text(`${cs.city || ''}, ${fmtDate(daten.datum)}`, 150, y);
  if (daten.sachbearbeiter) { doc.setFontSize(9); doc.text(daten.sachbearbeiter, 150, y + 5); }

  // Kopfdaten (links, in bold)
  y += 32;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(...akzent());
  doc.text('Auftragsbestätigung:', 20, y);
  doc.setTextColor(0, 0, 0); doc.text(daten.abNummer, 70, y); y += 7;

  doc.setFontSize(10);
  if (daten.kundenNr) { doc.text('Kunden-Nr.:', 20, y); doc.setFont('helvetica', 'normal'); doc.text(daten.kundenNr, 70, y); doc.setFont('helvetica', 'bold'); y += 5; }
  if (daten.objekt)   { doc.text('Objekt:', 20, y);     doc.setFont('helvetica', 'normal'); doc.text(daten.objekt, 70, y);   doc.setFont('helvetica', 'bold'); y += 5; }
  if (daten.bestellnummer) {
    doc.text('Bestellnummer:', 20, y); doc.setFont('helvetica', 'normal'); doc.text(daten.bestellnummer, 70, y); doc.setFont('helvetica', 'bold'); y += 5;
  }
  y += 3;

  // Begleittext
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
  const platzhalter = {
    kunde: daten.kundenname, anrede: daten.anrede || '', bestellnummer: daten.bestellnummer || '',
    ab_nummer: daten.abNummer, datum: fmtDate(daten.datum), objekt: daten.objekt || '',
    sachbearbeiter: daten.sachbearbeiter || '', firmenname: daten.firmenname,
  };
  const begleit = einsetzen(daten.vorlagen.begleittext, platzhalter);
  if (begleit) { doc.text(doc.splitTextToSize(begleit, 170), 20, y); y += doc.splitTextToSize(begleit, 170).length * 5 + 5; }

  // Positionstabelle
  autoTable(doc, {
    startY: y, head: [['Pos.', 'Menge', 'EH', 'Beschreibung', 'Einzelpreis €', 'Gesamt €']],
    body: daten.positionen.map((p) => [p.position, p.menge, p.einheit, p.beschreibung, fmtEur(p.einzelpreisEur), fmtEur(p.gesamtpreisEur)]),
    headStyles: { fontSize: 8, fontStyle: 'bold', textColor: akzent() },
    bodyStyles: { fontSize: 9 }, margin: { left: 20, right: 20 },
    columnStyles: { 0: { cellWidth: 14 }, 1: { cellWidth: 18, halign: 'right' }, 2: { cellWidth: 14 }, 4: { cellWidth: 24, halign: 'right' }, 5: { cellWidth: 24, halign: 'right' } },
  });
  let cy = (doc as any).lastAutoTable.finalY + 4;

  // Summenblock
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
  const rechts = (label: string, betrag: string) => { doc.text(label, 120, cy); doc.text(`EUR ${betrag}`, 180, cy, { align: 'right' }); cy += 5; };
  rechts('Nettosumme', fmtEur(daten.nettoEur));
  doc.setFont('helvetica', 'normal');
  rechts(`USt. ${daten.ustSatz}%`, fmtEur(daten.ustEur));
  doc.setFont('helvetica', 'bold');
  rechts('Bruttosumme inkl. USt.', fmtEur(daten.bruttoEur));
  cy += 2;

  if (daten.zahlungsziel) { doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(`Zahlungsziel: ${daten.zahlungsziel}`, 20, cy); cy += 6; }

  // Hinweisseiten – Diebstahl + Parabolspiegel + Grußformel
  const hinweise: { titel: string; text: string }[] = [];
  const hd = einsetzen(daten.vorlagen.hinweisDiebstahl, platzhalter); if (hd) hinweise.push({ titel: 'Maßnahmen zur Verhinderung von Diebstählen', text: hd });
  const hp = einsetzen(daten.vorlagen.hinweisParabolspiegel, platzhalter); if (hp) hinweise.push({ titel: 'Parabolspiegel / Bildübertragung', text: hp });

  if (hinweise.length > 0) {
    doc.addPage();
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(0, 0, 0);
    doc.text(`2. Seite zur Auftragsbestätigung ${daten.abNummer} vom ${fmtDate(daten.datum)}`, 20, 20);
    let hy = 32;
    for (const h of hinweise) {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...akzent());
      doc.text(h.titel, 20, hy); hy += 5;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(0, 0, 0);
      const zeilen = doc.splitTextToSize(h.text, 170);
      doc.text(zeilen, 20, hy);
      hy += zeilen.length * 4 + 6;
      if (hy > 260) { doc.addPage(); hy = 20; }
    }
  }

  // Grußformel + Unterschrift
  const gr = einsetzen(daten.vorlagen.grussformel, platzhalter);
  doc.addPage();
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(0, 0, 0);
  doc.text(`3. Seite zur Auftragsbestätigung ${daten.abNummer} vom ${fmtDate(daten.datum)}`, 20, 20);
  let gy = 36;
  if (gr) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
    const zeilen = doc.splitTextToSize(gr, 170);
    doc.text(zeilen, 20, gy); gy += zeilen.length * 5 + 10;
  }

  // Unterschrift
  doc.setFontSize(10);
  doc.text('Ort: ________________', 20, gy);
  doc.text('Datum: ___________', 90, gy);
  doc.line(130, gy, 190, gy); doc.text('Unterschrift Auftraggeber', 130, gy + 4);
  gy += 25;
  doc.text('Mit freundlichen Grüßen', 20, gy); gy += 6;
  doc.text(daten.firmenname, 20, gy);

  if (!schliesseDokumentAb(doc, 'auftragsbestaetigung' as any, cs)) {
    // Fallback: einfache Fußzeile
    const pages = (doc as any).internal.getNumberOfPages();
    for (let i = 1; i <= pages; i++) { doc.setPage(i); doc.setFontSize(7); doc.setTextColor(120, 120, 120); doc.text(`Seite ${i} von ${pages}`, 180, 290, { align: 'right' }); }
  }

  return doc;
}
