import { steuerZeile, bank2Zeile } from '@/lib/firma-zusatz';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

// ============================================================
// SCAFFOLD OS – Rechnungs-PDFs (aus components/rechnungen/RechnungenInhalt.tsx
// hierher ausgelagert, damit auch die Kunden-Seite sie nutzen
// kann – Inhalt und Layout sind UNVERÄNDERT übernommen)
//
// • generateInvoicePDF  → §14-UStG-Rechnung im Angebots-Design
// • generateMahnungPDF  → 1. / 2. Mahnung
// ============================================================

import type { PositionArt } from './rechnung-position';
import { regieSummeText } from './rechnung-position';
import { baueLayoutZeilen, trenneAbzuege, leistungswert } from './rechnung-layout';
import { zeichnePositionsTabelle } from './rechnung-tabelle';
import { zeichneKopf, zeichneBriefkopf, holeAktivesLayout, schliesseDokumentAb, akzent, dataUriMitAgb } from './dokument-layout-pdf';
import { stelleLayoutSicher } from './dokument-layout-client';
import { leistungsdatumFuer, steuerFall, aufbewahrungsHinweis, kundenUstIdZeile } from './rechnung-steuer';
import { erstelleZahlungstext, skontoAngabe } from './zahlungsbedingungen';

export interface Position {
  bezeichnung: string;
  menge: number;
  einheit: string;
  einzelpreis: number;
  // Strukturierte Angaben (optional): Art, Maße, Listenpreis × Faktor, Stundenlohn
  art?: PositionArt;
  laengeM?: number;
  breiteM?: number;
  hoeheM?: number;
  listenpreis?: number;
  faktorProzent?: number;
  mitarbeiter?: string;
  taetigkeit?: string;
  geruestId?: string;
  bemerkung?: string;
}

export interface Invoice {
  id: string;
  invoice_number: string;
  project_id: string | null;
  /** Projektnummer des verknüpften CAD-Projekts (vom Server ergänzt); steht auf dem Dokument, sofern vorhanden */
  projektnummer?: string | null;
  customer_name: string;
  /** Kundennummer des Kunden (vom Server ergänzt, nicht in der Rechnungstabelle gespeichert); steht auf dem Dokument, sofern vorhanden */
  customer_number?: string | null;
  customer_address: string | null;
  positions: Position[];
  net_amount: number;
  tax_rate: number;
  tax_amount: number;
  gross_amount: number;
  status: 'offen' | 'bezahlt' | 'ueberfaellig' | 'storniert';
  invoice_date: string;
  due_date: string | null;
  notes: string | null;
  created_at: string;
  company_snapshot?: any; // Phase 14: Firmendaten zum Ausstellungszeitpunkt (GoBD)
  reminder_level?: number; // Phase 15: 0 = keine, 1/2 = Mahnung
  importiert?: boolean; // Altbestand aus CSV-Import
  invoice_type?: 'standard' | 'abschlag' | 'schluss' | 'gutschrift'; // Phase 15 + 22
  reference_invoice_number?: string | null; // Phase 22: bei Gutschriften, Bezug auf Original
  customer_id?: string | null; // Phase 34: echte Kunde-Verknüpfung statt Namensvergleich
  paid_amount?: number; // Phase 38: Teilzahlungen
  /** Offener Betrag nach Zahlungen UND Gutschriften (lib/forderung.ts); fehlt er, gilt Rechnungsbetrag − Zahlungen */
  offen_zentral?: number;
  pruef_status?: 'akzeptiert' | 'aenderung' | 'abgelehnt' | null; // Prüfung durch den Auftraggeber
  geprueft_von?: string | null;
  geprueft_am?: string | null;
  geruest_nr?: string | null; // Gerüstnummer zur eindeutigen Zuordnung
  leistungsdatum?: string | null; // Datum der Leistung (sonst Rechnungsdatum)
  steuerfall?: 'regel' | '13b' | 'kleinunternehmer' | 'lu_tva' | 'ig_lieferung' | null; // gewählte Steuerbehandlung
  grundstuecksbezug?: boolean; // Leistung an einem Grundstück (Standard)
  customer_privat?: boolean; // Kunde ist Privatperson (Hinweis auf Aufbewahrungspflicht)
  customer_ust_id?: string | null;
  leitweg_id?: string | null;
}

// Phase 15: Bezeichnung je Rechnungstyp
export const TYPE_LABEL: Record<string, string> = {
  standard: 'RECHNUNG',
  abschlag: 'ABSCHLAGSRECHNUNG',
  schluss: 'SCHLUSSRECHNUNG',
  gutschrift: 'GUTSCHRIFT',
};

export const fmtEur = (n: number) =>
  n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const fmtDate = (d: string | null) =>
  d ? new Date(d + 'T00:00:00').toLocaleDateString('de-DE') : '–';

// ─── E-Rechnung (ZUGFeRD) beim Versand – NEU ───
// Bisher wurde beim E-Mail-Versand immer die reine, im Browser erzeugte
// PDF verschickt (visuell identisch, aber ohne maschinenlesbare Daten -
// rechtlich keine "E-Rechnung" nach EN 16931). Die fertige ZUGFeRD-Logik
// (app/api/invoices/zugferd) gab es zwar schon, aber nur hinter einem
// manuellen "e⚡"-Button, den im Tagesgeschäft niemand extra anklickt.
//
// Jetzt Standard beim Versand: zuerst die E-Rechnung (PDF mit
// eingebetteten EN-16931-Daten) versuchen. Schlägt das fehl (z.B. weil in
// den Firmeneinstellungen noch USt-IdNr./Adresse fehlen, oder die
// Rechnungsdaten die Validierung nicht bestehen), NICHT den Versand
// blockieren, sondern mit einem Hinweis auf die bisherige reine PDF
// zurückfallen - die Rechnung muss in jedem Fall rausgehen können.
/**
 * Rechnung für den Versand mit Projektnummer versehen. Fehlt sie im Rechnungsobjekt, wird sie über die eindeutige CAD-Verknüpfung
 * des Kundenprojekts geholt. Lässt sich das nicht klären, wird abgebrochen: keine Rechnung stillschweigend ohne Projektnummer.
 */
export async function mitProjektnummer(inv: Invoice): Promise<Invoice> {
  if (inv.projektnummer !== undefined) return inv;
  if (!inv.project_id) return { ...inv, projektnummer: null };
  try {
    const res = await fetch(`/api/cad/projektnummer?project_id=${encodeURIComponent(inv.project_id)}`);
    const json = await res.json();
    if (res.ok && json.success) return { ...inv, projektnummer: typeof json.projektnummer === 'string' ? json.projektnummer : null };
  } catch { /* unten */ }
  throw new Error('Die Projektnummer dieser Rechnung konnte nicht geprüft werden. Es wurde nichts versendet. Bitte Seite neu laden und erneut versuchen.');
}

export type VersandFormat = 'zugferd' | 'pdf' | 'xrechnung';

function textZuBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}

/**
 * Anhang für den Versand im gewählten Format – STRIKT: schlägt die E-Rechnung fehl, wird abgebrochen (wirft), es gibt keinen stillen Rückfall auf eine
 * normale PDF. Nur wer ausdrücklich „pdf“ wählt, bekommt eine PDF ohne E-Rechnung-Daten.
 * xrechnung: die XML-Datei ist die Rechnung, die normale PDF liegt als Lesekopie bei.
 */
export async function holeVersandAnhang(inv: Invoice, format: VersandFormat): Promise<{ pdfBase64: string; xmlBase64?: string; projektnummer: string | null }> {
  await stelleLayoutSicher();
  const keinVersand = ' Es wurde nichts versendet.';
  if (format === 'pdf') {
    const mit = await mitProjektnummer(inv);
    return { pdfBase64: await dataUriMitAgb(generateInvoicePDF(mit).output('datauristring'), 'rechnung'), projektnummer: mit.projektnummer ?? null };
  }
  if (format === 'zugferd') {
    let json: { success?: boolean; pdfBase64?: string; projektnummer?: string | null; error?: string; details?: unknown } = {};
    try {
      const res = await fetch('/api/invoices/zugferd', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ invoice_id: inv.id }) });
      json = await res.json();
    } catch { throw new Error('Der E-Rechnung-Dienst ist nicht erreichbar.' + keinVersand + ' Bitte später erneut versuchen.'); }
    if (!json.success || !json.pdfBase64) throw new Error('Die E-Rechnung (ZUGFeRD) konnte nicht erstellt werden: ' + (json.error || 'unbekannter Fehler') + detailText(json.details) + '.' + keinVersand + ' Wenn du bewusst ohne E-Rechnung senden willst, wähle „Nur PDF“.');
    return { pdfBase64: json.pdfBase64, projektnummer: json.projektnummer ?? null };
  }
  let json: { success?: boolean; xml?: string; error?: string; details?: unknown } = {};
  try {
    const res = await fetch('/api/invoices/xrechnung', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ invoice_id: inv.id }) });
    json = await res.json();
  } catch { throw new Error('Der E-Rechnung-Dienst ist nicht erreichbar.' + keinVersand + ' Bitte später erneut versuchen.'); }
  if (!json.success || !json.xml) throw new Error('Die XRechnung konnte nicht erstellt werden: ' + (json.error || 'unbekannter Fehler') + detailText(json.details) + '.' + keinVersand);
  const mit = await mitProjektnummer(inv);
  return { pdfBase64: await dataUriMitAgb(generateInvoicePDF(mit).output('datauristring'), 'rechnung'), xmlBase64: textZuBase64(json.xml), projektnummer: mit.projektnummer ?? null };
}

function detailText(d: unknown): string {
  if (Array.isArray(d)) return ' (' + d.map((x: { message?: string }) => x?.message).filter(Boolean).join('; ') + ')';
  return typeof d === 'string' && d ? ' (' + d + ')' : '';
}

export async function holePdfBase64FuerVersand(
  inv: Invoice
): Promise<{ pdfBase64: string; istZugferd: boolean; hinweis?: string; projektnummer: string | null }> {
  await stelleLayoutSicher();
  let grund: string;
  try {
    const res = await fetch('/api/invoices/zugferd', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ invoice_id: inv.id }),
    });
    const json = await res.json();
    if (json.success && json.pdfBase64) {
      return { pdfBase64: json.pdfBase64, istZugferd: true, projektnummer: json.projektnummer ?? null };
    }
    grund = 'Ohne E-Rechnung-Daten gesendet (' + (json.error || 'unbekannter Fehler') + ') - normale PDF verschickt.';
  } catch {
    grund = 'E-Rechnung-Dienst nicht erreichbar - normale PDF verschickt.';
  }
  // Rückfall auf die einfache PDF: auch sie MUSS die Projektnummer tragen, sonst wird nicht versendet (wirft)
  const mit = await mitProjektnummer(inv);
  return { pdfBase64: await dataUriMitAgb(generateInvoicePDF(mit).output('datauristring'), 'rechnung'), istZugferd: false, projektnummer: mit.projektnummer ?? null, hinweis: grund };
}

// ─── §14-UStG-Rechnungs-PDF im Angebots-Design ───
/** Projektnummer rechts unter der Kopfleiste, auf allen ausgehenden Dokumenten gleich */
export function zeichneProjektnummer(doc: jsPDF, projektnummer: string | null | undefined, kundennummer?: string | null) {
  const teile = [kundennummer ? `Kundennummer: ${kundennummer}` : '', projektnummer ? `Projektnummer: ${projektnummer}` : ''].filter(Boolean);
  if (teile.length === 0) return;
  doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.setTextColor(71, 85, 105);
  doc.text(teile.join('   '), doc.internal.pageSize.getWidth() - 14, 40, { align: 'right' });
  doc.setFont('helvetica', 'normal');
}

/**
 * Firmenname links im Kopf (ohne eigenes Briefpapier): so groß wie möglich, aber nie in den Dokumenttitel rechts hinein.
 * Auf Kundendokumenten steht der Name des Betriebs, nicht der Name der Software.
 */
export function zeichneKopfName(doc: jsPDF, name: unknown, titel: string, titelGroesse: number) {
  const text = typeof name === 'string' && name.trim() ? name.trim() : 'SCAFFOLD OS'
  const B = doc.internal.pageSize.getWidth()
  doc.setFont('helvetica', 'bold'); doc.setFontSize(titelGroesse)
  const platz = B - 28 - doc.getTextWidth(titel) - 8
  let g = 18
  doc.setFontSize(g)
  while (g > 9 && doc.getTextWidth(text) > platz) { g -= 0.5; doc.setFontSize(g) }
  doc.setTextColor(255, 255, 255)
  doc.text(doc.getTextWidth(text) > platz ? (doc.splitTextToSize(text, platz) as string[])[0] : text, 14, 18)
}

export function generateInvoicePDF(inv: Invoice) {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();

  const briefbogen = holeAktivesLayout()?.layout.kopf.variante === 'briefbogen';
  const cs = inv.company_snapshot || {};
  const csB = cs;
  let y: number;
  if (briefbogen) {
    // Briefbogen (wie das Angebot): Logo, Absenderzeile, Anschrift links, Ort/Datum und Daten rechts, darunter „Rechnung:“
    zeichneKopf(doc, 'RECHNUNG', csB, 'rechnung', { brief: true });
    const ld = leistungsdatumFuer(inv);
    const ustZeile = kundenUstIdZeile(inv);
    const rechts = [
      [csB.city, fmtDate(inv.invoice_date)].filter(Boolean).join(', '),
      ...(inv.customer_number ? [`Kundennummer: ${inv.customer_number}`] : []),
      ...(inv.projektnummer ? [`Projektnummer: ${inv.projektnummer}`] : []),
      ...(inv.geruest_nr ? [`Gerüst-Nr.: ${inv.geruest_nr}`] : []),
      `Leistungsdatum: ${fmtDate(ld.datum)}${ld.eigene ? '' : ' (= Rechnungsdatum)'}`,
      `Zahlbar bis: ${fmtDate(inv.due_date)}`,
    ];
    const anschrift = [inv.customer_name, ...String(inv.customer_address || '').split('\n').map((t) => t.trim()).filter(Boolean), ...(ustZeile ? [ustZeile] : [])];
    y = zeichneBriefkopf(doc, csB, { empfaenger: anschrift, rechts, titel: [[(TYPE_LABEL[inv.invoice_type || 'standard'] || 'RECHNUNG').toLowerCase().replace(/^./, (c) => c.toUpperCase()) + ':', inv.invoice_number]] });
    doc.setTextColor(...akzent()); doc.setFontSize(12); doc.setFont('helvetica', 'bold');
  } else {
  // Kopf: eigenes Layout aus dem Dokumenten-Maker, sonst der bisherige blaue Kopf wie beim Angebot
  if (!zeichneKopf(doc, TYPE_LABEL[inv.invoice_type || 'standard'] || 'RECHNUNG', inv.company_snapshot || {}, 'rechnung')) {
    doc.setFillColor(30, 58, 138); doc.rect(0, 0, pageWidth, 35, 'F');
    zeichneKopfName(doc, inv.company_snapshot?.company_name, TYPE_LABEL[inv.invoice_type || 'standard'] || 'RECHNUNG', 22);
    doc.setFontSize(22); doc.text(TYPE_LABEL[inv.invoice_type || 'standard'] || 'RECHNUNG', pageWidth - 14, 18, { align: 'right' });
    doc.setFontSize(9); doc.setFont('helvetica', 'normal');
  }

  // Phase 14: Absenderzeile aus dem Firmen-Snapshot (GoBD)
  const senderLine = [cs.company_name, [cs.street, [cs.zip, cs.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean).join(' • ');
  if (senderLine) {
    doc.setFontSize(7); doc.setTextColor(100, 116, 139);
    doc.text(senderLine, 14, 40);
  }
  zeichneProjektnummer(doc, inv.projektnummer, inv.customer_number);

  y = 45;
  // Empfänger-Box
  doc.setFillColor(248, 250, 252); doc.rect(14, y, 90, 30, 'F');
  doc.setTextColor(71, 85, 105); doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.text('RECHNUNGSEMPFÄNGER', 18, y + 6);
  doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42); doc.setFontSize(9);
  doc.text(inv.customer_name, 18, y + 14);
  if (inv.customer_address) {
    doc.text(doc.splitTextToSize(inv.customer_address, 80), 18, y + 20);
  }
  { const ustZeile = kundenUstIdZeile(inv); if (ustZeile) { doc.setFontSize(8); doc.text(ustZeile, 18, y + 34); doc.setFontSize(9); } }
  // Rechnungsdaten-Box
  doc.setFillColor(248, 250, 252); doc.rect(108, y, 88, 36, 'F');
  doc.setTextColor(71, 85, 105); doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.text('RECHNUNGSDATEN', 112, y + 6);
  doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42); doc.setFontSize(9);
  doc.text(`Rechnungs-Nr.: ${inv.invoice_number}`, 112, y + 14);
  doc.text(`Datum: ${fmtDate(inv.invoice_date)}`, 112, y + 20);
  doc.text(`Zahlbar bis: ${fmtDate(inv.due_date)}`, 112, y + 26);
  {
    // Leistungsdatum ist Pflichtangabe (§ 14 Abs. 4 Nr. 6 UStG): ohne eigene Angabe gilt das Rechnungsdatum
    doc.setFontSize(8);
    const ld = leistungsdatumFuer(inv);
    const extra = [inv.geruest_nr ? `Gerüst-Nr.: ${inv.geruest_nr}` : '', `Leistungsdatum: ${fmtDate(ld.datum)}${ld.eigene ? '' : ' (= Rechnungsdatum)'}`].filter(Boolean).join('   ');
    doc.text(extra, 112, y + 32);
    doc.setFontSize(9);
  }

  y = 91;
  doc.setTextColor(...akzent()); doc.setFontSize(12); doc.setFont('helvetica', 'bold');
  doc.text('Leistungen', 14, y);
  y += 5;
  }

  // Positionen nach LV-Gliederung (Titelsummen), Übertrag/Zwischensumme je Seite; Abzüge früherer Abschläge stehen im Block darunter
  const { leistung, abzuege } = trenneAbzuege(inv.positions as any[]);
  const tabellenEnde = zeichnePositionsTabelle(doc, baueLayoutZeilen(leistung), {
    startY: y,
    folgeSeitenTitel: (n) => `${n}. Seite zur Rechnung ${inv.invoice_number} vom ${fmtDate(inv.invoice_date)}`,
  });
  (doc as any).lastAutoTable = { finalY: tabellenEnde };

  let cy = (doc as any).lastAutoTable.finalY + 12;

  // Zwischensummen je Gerüst (nur wenn mehrere Gerüste vorkommen)
  const gruppen = new Map<string, number>();
  inv.positions.forEach(p => {
    if (!p.geruestId) return;
    gruppen.set(p.geruestId, (gruppen.get(p.geruestId) || 0) + Number(p.menge) * Number(p.einzelpreis));
  });
  if (gruppen.size >= 2) {
    autoTable(doc, {
      startY: cy - 4,
      head: [['Zwischensumme je Gerüst', 'Netto']],
      body: [...gruppen.entries()].map(([id, sum]) => [id, fmtEur(sum) + ' €']),
      theme: 'plain',
      headStyles: { fontSize: 8, fontStyle: 'bold', textColor: akzent() },
      bodyStyles: { fontSize: 8, textColor: 15 },
      columnStyles: { 0: { cellWidth: 70 }, 1: { halign: 'right', cellWidth: 40 } },
      didParseCell: (d: any) => { if (d.section === 'head' && d.column.index === 1) d.cell.styles.halign = 'right' },
      tableWidth: 110,
      margin: { left: 14, right: 14 },
    });
    cy = (doc as any).lastAutoTable.finalY + 12;
  }
  const regieText = regieSummeText(inv.positions);
  if (regieText) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(71, 85, 105);
    doc.text(regieText, 14, cy - 4);
    cy += 6;
  }
  if (cy > 220) { doc.addPage(); cy = 30; }

  // Leistungswert und vorangegangene Rechnungen (Abschläge), wenn welche abgezogen wurden
  if (abzuege.length > 0) {
    const satz = Number(inv.tax_rate) || 0;
    const lw = leistungswert(leistung, satz);
    const zeilen: string[][] = [
      ['Leistungswert netto', '', '', fmtEur(lw.netto) + ' €'],
      [`MwSt ${satz} %`, '', '', fmtEur(lw.ust) + ' €'],
      ['Gesamtleistung brutto', '', '', fmtEur(lw.brutto) + ' €'],
      ...abzuege.map((a) => {
        const m = String(a.datum).match(/^(\d{4})-(\d{2})-(\d{2})/);
        const datum = m ? `${m[3]}.${m[2]}.${m[1]}` : a.datum;
        const zusatz = a.teilweise ? ' (anteilig bezahlt)' : a.gezahlt === false ? ' (noch nicht bezahlt)' : '';
        return [`abzgl. Abschlagsrechnung ${a.nummer} vom ${datum}${zusatz}`, `Netto ${fmtEur(a.netto)}`, `MwSt ${fmtEur(a.ust)}`, `Brutto -${fmtEur(a.brutto)} €`];
      }),
    ];
    if (cy + 14 + zeilen.length * 7 > 262) { doc.addPage(); cy = 30; }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(15, 23, 42);
    doc.text('Vorangegangene Rechnungen', 14, cy);
    autoTable(doc, {
      startY: cy + 3,
      body: zeilen,
      theme: 'plain',
      styles: { fontSize: 8, cellPadding: { top: 1.6, bottom: 1.6, left: 1.5, right: 1.5 }, textColor: [15, 23, 42] },
      columnStyles: { 0: { cellWidth: 'auto' }, 1: { cellWidth: 36, halign: 'right' }, 2: { cellWidth: 34, halign: 'right' }, 3: { cellWidth: 36, halign: 'right' } },
      didParseCell: (d: any) => { if (d.row.index < 3) d.cell.styles.fontStyle = 'bold'; },
      margin: { left: 14, right: 14 },
    });
    cy = (doc as any).lastAutoTable.finalY + 12;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(15, 23, 42);
    doc.text('Restbetrag dieser Rechnung', 14, cy - 5);
    cy += 3;
  }

  // Summen-Block (§ 14 Abs. 4: Netto, Steuersatz, Steuerbetrag, Brutto)
  doc.setFillColor(248, 250, 252); doc.rect(110, cy - 6, 86, 42, 'F');
  doc.setFontSize(9); doc.setTextColor(71, 85, 105); doc.setFont('helvetica', 'normal');
  doc.text('Nettobetrag', 116, cy);
  doc.text(fmtEur(Number(inv.net_amount)) + ' €', 190, cy, { align: 'right' }); cy += 9;
  doc.text(steuerFall(inv).satz > 0 ? (inv.steuerfall === 'lu_tva' ? `zzgl. ${Number(inv.tax_rate)} % TVA (Luxemburg)` : `zzgl. ${Number(inv.tax_rate)} % Umsatzsteuer`) : 'Umsatzsteuer 0 % (siehe Hinweis)', 116, cy);
  doc.text(fmtEur(Number(inv.tax_amount)) + ' €', 190, cy, { align: 'right' }); cy += 9;
  doc.setDrawColor(203, 213, 225); doc.line(116, cy - 3, 190, cy - 3);
  doc.setTextColor(15, 23, 42); doc.setFont('helvetica', 'bold'); doc.setFontSize(11);
  doc.text('RECHNUNGSBETRAG', 116, cy + 4);
  doc.text(fmtEur(Number(inv.gross_amount)) + ' €', 190, cy + 4, { align: 'right' }); cy += 16;

  if (inv.status === 'storniert') {
    doc.setTextColor(220, 38, 38); doc.setFontSize(14); doc.setFont('helvetica', 'bold');
    doc.text('STORNIERT', 14, cy);
  }

  // Zahlungshinweis (mit Bankdaten, falls im Firmenprofil hinterlegt).
  // Zentral konfigurierbar: Einstellungen → Zahlungsbedingungen (default_zahlungstext mit Platzhaltern).
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(71, 85, 105);
  const bankLine = cs.iban
    ? ` an ${cs.bank_name || 'unsere Bank'}, IBAN ${cs.iban}${cs.bic ? ', BIC ' + cs.bic : ''}`
    : '';
  const standardText = `Bitte überweisen Sie den Rechnungsbetrag bis zum ${fmtDate(inv.due_date)}${bankLine} unter Angabe der Rechnungsnummer ${inv.invoice_number}.`;
  const rohText = (cs as any).default_zahlungstext;
  const zahlungText = rohText && String(rohText).trim()
    ? erstelleZahlungstext(String(rohText), {
        faelligkeit: fmtDate(inv.due_date),
        rechnungsnummer: inv.invoice_number,
        betrag: `${fmtEur(Number(inv.gross_amount))} €`,
        skontoProzent: String((cs as any).default_skonto_prozent ?? ''),
        skontoTage: String((cs as any).default_skonto_tage ?? ''),
      }) + (bankLine ? `\nZahlungsempfänger:${bankLine}` : '')
    : standardText;
  // Skonto der Zahlungsbedingung ausgerechnet dazuschreiben (nicht bei Gutschrift/Storno)
  const sk = inv.invoice_type === 'gutschrift' || inv.status === 'storniert' ? null : skontoAngabe(Number(inv.gross_amount), inv.invoice_date, (cs as any).default_skonto_prozent, (cs as any).default_skonto_tage);
  const skontoZeile = sk ? `\nBei Zahlung bis ${fmtDate(sk.bisIso)}: ${String(sk.prozent).replace('.', ',')} % Skonto = ${fmtEur(sk.skontoEur)} €, Zahlbetrag ${fmtEur(sk.zahlbetragEur)} €.` : '';
  doc.text(zahlungText + skontoZeile, 14, Math.min(cy + 8, 262), { maxWidth: 120 });
  const bemerkungText = [inv.notes, aufbewahrungsHinweis(inv)].filter(Boolean).join('\n\n');
  if (bemerkungText) {
    // Bemerkungen als eigener Block über volle Breite; bei Platzmangel auf neuer Seite
    const zeilen: string[] = doc.splitTextToSize(bemerkungText, 182);
    let ny = Math.max(cy + 18, 0);
    if (ny + zeilen.length * 4 + 6 > (briefbogen ? 262 : 272)) { doc.addPage(); ny = 30; }
    doc.setFont('helvetica', 'bold'); doc.text('Bemerkungen', 14, ny); ny += 5;
    doc.setFont('helvetica', 'normal'); doc.text(zeilen, 14, ny);
  }

  // Fußzeile: eigenes Layout (Dokumenten-Maker, inkl. AGB-Rückseite als Text), sonst die bisherige § 14-UStG-Fußzeile
  if (!schliesseDokumentAb(doc, 'rechnung', cs, { folgeTitel: (n) => `${n}. Seite zur Rechnung ${inv.invoice_number} vom ${fmtDate(inv.invoice_date)}` })) {
    doc.setTextColor(148, 163, 184); doc.setFontSize(7);
    const footerParts = [
      [cs.company_name, [cs.street, [cs.zip, cs.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean).join(' • '),
      [cs.phone ? 'Tel. ' + cs.phone : '', cs.email || '', cs.website || ''].filter(Boolean).join(' • '),
      steuerZeile(cs),
      [cs.bank_name || '', cs.iban ? 'IBAN ' + cs.iban : '', cs.bic ? 'BIC ' + cs.bic : ''].filter(Boolean).join(' • '),
      bank2Zeile(cs),
    ].filter(Boolean);
    // mit zweiter Bank eine Zeile mehr: die Fußzeile beginnt entsprechend höher
    let fy = footerParts.length > 4 ? 274 : 278;
    footerParts.forEach((line: string) => { doc.text(line, pageWidth / 2, fy, { align: 'center' }); fy += 4; });
    if (!footerParts.length) {
      doc.text('Hinweis: Firmenprofil unter Einstellungen ausfüllen – Anschrift, Steuer-Nr./USt-IdNr. und Bank sind Pflicht (§ 14 Abs. 4 UStG).', pageWidth / 2, 285, { align: 'center' });
    }
  }

  return doc;
}

// ─── Phase 15: Mahnungs-PDF (1. / 2. Mahnung) ───
/** Mahn-PDFs brauchen den zentralen offenen Betrag (lib/forderung.ts). Ohne ihn wird kein PDF erzeugt – eine Eigenberechnung würde Gutschriften übersehen. */
function offenZentralPflicht(inv: Invoice): number {
  if (typeof inv.offen_zentral !== 'number' || !Number.isFinite(inv.offen_zentral)) throw new Error('Offener Betrag (zentral) fehlt – Mahn-PDF wird nicht erzeugt.');
  return inv.offen_zentral;
}

export function generateMahnungPDF(inv: Invoice, stufe: 1 | 2, mahnkosten?: { pauschale: number; zinssatz: number; tageUeberfaellig: number }) {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const cs = inv.company_snapshot || {};

  // NEU (Phase 36): Verzugszinsen (§ 288 Abs. 2 BGB, B2B) + Mahnpauschale
  // (§ 288 Abs. 5 BGB) – taggenau ab Fälligkeit berechnet, nicht ab
  // Mahndatum, da der Verzug bereits mit Fälligkeit beginnt.
  const pauschale = mahnkosten?.pauschale ?? 0;
  const zinssatz = mahnkosten?.zinssatz ?? 0;
  const tage = mahnkosten?.tageUeberfaellig ?? 0;
  // Basis ist der noch OFFENE Betrag (nach Teilzahlungen), nicht der volle Rechnungsbetrag.
  const offen = offenZentralPflicht(inv);
  const zinsen = Math.round(offen * (zinssatz / 100) * (tage / 365) * 100) / 100;
  const gesamtMitZinsen = Math.round((offen + zinsen + pauschale) * 100) / 100;

  doc.setFillColor(30, 58, 138); doc.rect(0, 0, pageWidth, 35, 'F');
  zeichneKopfName(doc, inv.company_snapshot?.company_name, stufe === 1 ? '1. MAHNUNG' : '2. MAHNUNG', 22);
  doc.setFontSize(22); doc.text(stufe === 1 ? '1. MAHNUNG' : '2. MAHNUNG', pageWidth - 14, 18, { align: 'right' });
  doc.setFontSize(9); doc.setFont('helvetica', 'normal');
  doc.text('Zahlungserinnerung', pageWidth - 14, 26, { align: 'right' });

  const senderLine = [cs.company_name, [cs.street, [cs.zip, cs.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean).join(' • ');
  if (senderLine) { doc.setFontSize(7); doc.setTextColor(100, 116, 139); doc.text(senderLine, 14, 40); }
  zeichneProjektnummer(doc, inv.projektnummer, inv.customer_number);

  let y = 50;
  doc.setFillColor(248, 250, 252); doc.rect(14, y, 90, 30, 'F');
  doc.setTextColor(71, 85, 105); doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.text('EMPFÄNGER', 18, y + 6);
  doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42); doc.setFontSize(9);
  doc.text(inv.customer_name, 18, y + 14);
  if (inv.customer_address) doc.text(doc.splitTextToSize(inv.customer_address, 80), 18, y + 20);

  doc.setFillColor(248, 250, 252); doc.rect(108, y, 88, 30, 'F');
  doc.setTextColor(71, 85, 105); doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.text('BEZUG', 112, y + 6);
  doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42); doc.setFontSize(9);
  doc.text(`Rechnung: ${inv.invoice_number}`, 112, y + 14);
  doc.text(`Rechnungsdatum: ${fmtDate(inv.invoice_date)}`, 112, y + 20);
  doc.text(`Fällig seit: ${fmtDate(inv.due_date)}`, 112, y + 26);

  y = 92;
  doc.setTextColor(15, 23, 42); doc.setFontSize(10); doc.setFont('helvetica', 'normal');
  const betrag = fmtEur(Number(inv.gross_amount)) + ' €';
  const text = stufe === 1
    ? `Sehr geehrte Damen und Herren,\n\ntrotz Fälligkeit am ${fmtDate(inv.due_date)} konnten wir für die oben genannte Rechnung über ${betrag} noch keinen Zahlungseingang feststellen. Sicher handelt es sich um ein Versehen – wir bitten Sie, den unten genannten Gesamtbetrag innerhalb von 7 Tagen unter Angabe der Rechnungsnummer zu überweisen.${cs.iban ? `\n\nBankverbindung: ${cs.bank_name || ''}, IBAN ${cs.iban}${cs.bic ? ', BIC ' + cs.bic : ''}` : ''}\n\nSollten Sie die Zahlung bereits veranlasst haben, betrachten Sie dieses Schreiben als gegenstandslos.\n\nMit freundlichen Grüßen\n${cs.company_name || ''}`
    : `Sehr geehrte Damen und Herren,\n\ntrotz unserer ersten Mahnung ist die oben genannte Rechnung über ${betrag} weiterhin unbezahlt. Wir fordern Sie hiermit letztmalig auf, den unten genannten Gesamtbetrag innerhalb von 7 Tagen zu begleichen.${cs.iban ? `\n\nBankverbindung: ${cs.bank_name || ''}, IBAN ${cs.iban}${cs.bic ? ', BIC ' + cs.bic : ''}` : ''}\n\nAndernfalls sehen wir uns gezwungen, weitere rechtliche Schritte einzuleiten.\n\nMit freundlichen Grüßen\n${cs.company_name || ''}`;
  doc.text(doc.splitTextToSize(text, 180), 14, y);

  // NEU: Kosten-Aufstellung (Rechnungsbetrag + Verzugszinsen + Mahnpauschale)
  y += (stufe === 1 ? 62 : 56);
  doc.setDrawColor(226, 232, 240); doc.setFillColor(254, 252, 232); doc.roundedRect(14, y, 182, 38, 2, 2, 'FD');
  doc.setFontSize(8); doc.setTextColor(120, 53, 15); doc.setFont('helvetica', 'bold'); doc.text('FÄLLIGER GESAMTBETRAG', 20, y + 8);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(15, 23, 42);
  doc.text('Offener Rechnungsbetrag', 20, y + 16); doc.text(fmtEur(offen) + ' €', 190, y + 16, { align: 'right' });
  doc.text(`Verzugszinsen (${zinssatz.toFixed(2)} % p.a., ${tage} Tage seit Fälligkeit, § 288 BGB)`, 20, y + 23); doc.text(fmtEur(zinsen) + ' €', 190, y + 23, { align: 'right' });
  doc.text(`Mahnpauschale (§ 288 Abs. 5 BGB)`, 20, y + 30); doc.text(fmtEur(pauschale) + ' €', 190, y + 30, { align: 'right' });
  doc.setFont('helvetica', 'bold'); doc.setDrawColor(120, 53, 15); doc.line(150, y + 33, 190, y + 33);
  doc.text('Gesamt', 130, y + 38); doc.text(fmtEur(gesamtMitZinsen) + ' €', 190, y + 38, { align: 'right' });

  doc.setTextColor(148, 163, 184); doc.setFontSize(7);
  const footer = [cs.company_name, cs.street, [cs.zip, cs.city].filter(Boolean).join(' ')].filter(Boolean).join(' • ');
  if (footer) doc.text(footer, pageWidth / 2, 285, { align: 'center' });

  return doc;
}

// ─── Freundliche Zahlungserinnerung (Vorstufe vor der 1. Mahnung, ohne Gebühren und Zinsen) ───
export function generateZahlungserinnerungPDF(inv: Invoice) {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const cs = inv.company_snapshot || {};

  doc.setFillColor(30, 58, 138); doc.rect(0, 0, pageWidth, 35, 'F');
  zeichneKopfName(doc, cs.company_name, 'ZAHLUNGSERINNERUNG', 20);
  doc.setFontSize(20); doc.text('ZAHLUNGSERINNERUNG', pageWidth - 14, 18, { align: 'right' });

  const senderLine = [cs.company_name, [cs.street, [cs.zip, cs.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean).join(' • ');
  if (senderLine) { doc.setFontSize(7); doc.setTextColor(100, 116, 139); doc.text(senderLine, 14, 40); }
  zeichneProjektnummer(doc, inv.projektnummer, inv.customer_number);

  let y = 50;
  doc.setFillColor(248, 250, 252); doc.rect(14, y, 90, 30, 'F');
  doc.setTextColor(71, 85, 105); doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.text('EMPFÄNGER', 18, y + 6);
  doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42); doc.setFontSize(9);
  doc.text(inv.customer_name, 18, y + 14);
  if (inv.customer_address) doc.text(doc.splitTextToSize(inv.customer_address, 80), 18, y + 20);

  doc.setFillColor(248, 250, 252); doc.rect(108, y, 88, 30, 'F');
  doc.setTextColor(71, 85, 105); doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.text('BEZUG', 112, y + 6);
  doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42); doc.setFontSize(9);
  doc.text(`Rechnung: ${inv.invoice_number}`, 112, y + 14);
  doc.text(`Rechnungsdatum: ${fmtDate(inv.invoice_date)}`, 112, y + 20);
  doc.text(`Fällig seit: ${fmtDate(inv.due_date)}`, 112, y + 26);

  y = 92;
  doc.setFontSize(10);
  const offen = offenZentralPflicht(inv);
  const text = `Sehr geehrte Damen und Herren,\n\nfür die oben genannte Rechnung über ${fmtEur(Number(inv.gross_amount))} € haben wir bis heute noch keinen vollständigen Zahlungseingang festgestellt. Möglicherweise hat sich unsere Rechnung mit Ihrer Zahlung überschnitten oder sie ist Ihnen entgangen.\n\nOffener Betrag: ${fmtEur(offen)} €\n\nWir bitten Sie, den offenen Betrag innerhalb von 7 Tagen unter Angabe der Rechnungsnummer zu überweisen.${cs.iban ? `\n\nBankverbindung: ${cs.bank_name || ''}, IBAN ${cs.iban}${cs.bic ? ', BIC ' + cs.bic : ''}` : ''}\n\nSollten Sie die Zahlung bereits veranlasst haben, betrachten Sie dieses Schreiben als gegenstandslos.\n\nMit freundlichen Grüßen\n${cs.company_name || ''}`;
  doc.text(doc.splitTextToSize(text, 180), 14, y);

  doc.setTextColor(148, 163, 184); doc.setFontSize(7);
  const footer = [cs.company_name, cs.street, [cs.zip, cs.city].filter(Boolean).join(' ')].filter(Boolean).join(' • ');
  if (footer) doc.text(footer, pageWidth / 2, 285, { align: 'center' });

  return doc;
}

// ============================================================
// Lieferschein (Phase 37) – bestätigt Auf-/Abbau vor der
// Rechnungsstellung, mit Materialliste und optionaler Unterschrift.
// ============================================================

export interface DeliveryNoteMaterial {
  name: string;
  quantity: number;
  unit: string;
}

export interface DeliveryNote {
  id: string;
  ls_number: string;
  project_id: string | null;
  customer_id?: string | null;
  customer_name: string;
  customer_address: string | null;
  type: 'aufbau' | 'abbau';
  performed_date: string;
  materials: DeliveryNoteMaterial[];
  notes: string | null;
  signed_by_name: string | null;
  signature_data_url: string | null;
  company_snapshot?: any;
  created_at: string;
}

export function generateLieferscheinPDF(ln: DeliveryNote) {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const cs = ln.company_snapshot || {};

  doc.setFillColor(30, 58, 138); doc.rect(0, 0, pageWidth, 35, 'F');
  zeichneKopfName(doc, cs.company_name, 'LIEFERSCHEIN', 20);
  doc.setFontSize(20); doc.text('LIEFERSCHEIN', pageWidth - 14, 18, { align: 'right' });
  doc.setFontSize(9); doc.setFont('helvetica', 'normal');
  doc.text(ln.type === 'aufbau' ? 'Bestätigung Gerüstaufbau' : 'Bestätigung Gerüstabbau', pageWidth - 14, 26, { align: 'right' });

  const senderLine = [cs.company_name, [cs.street, [cs.zip, cs.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean).join(' • ');
  if (senderLine) { doc.setFontSize(7); doc.setTextColor(100, 116, 139); doc.text(senderLine, 14, 40); }

  let y = 50;
  doc.setFillColor(248, 250, 252); doc.rect(14, y, 90, 28, 'F');
  doc.setTextColor(71, 85, 105); doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.text('KUNDE / BAUSTELLE', 18, y + 6);
  doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42); doc.setFontSize(9);
  doc.text(ln.customer_name, 18, y + 14);
  if (ln.customer_address) doc.text(doc.splitTextToSize(ln.customer_address, 80), 18, y + 20);

  doc.setFillColor(248, 250, 252); doc.rect(108, y, 88, 28, 'F');
  doc.setTextColor(71, 85, 105); doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.text('BELEG', 112, y + 6);
  doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42); doc.setFontSize(9);
  doc.text(`Lieferschein: ${ln.ls_number}`, 112, y + 14);
  doc.text(`Datum: ${fmtDate(ln.performed_date)}`, 112, y + 20);

  y = 92;
  doc.setTextColor(15, 23, 42); doc.setFontSize(11); doc.setFont('helvetica', 'bold');
  doc.text(ln.type === 'aufbau' ? 'Hiermit wird bestätigt: Das Gerüst wurde aufgebaut.' : 'Hiermit wird bestätigt: Das Gerüst wurde abgebaut.', 14, y);
  y += 10;

  if (ln.materials?.length) {
    doc.setFontSize(9); doc.setFont('helvetica', 'bold'); doc.setFillColor(241, 245, 249);
    doc.rect(14, y, 182, 8, 'F');
    doc.text('Material', 18, y + 5.5); doc.text('Menge', 150, y + 5.5); doc.text('Einheit', 175, y + 5.5);
    y += 10;
    doc.setFont('helvetica', 'normal');
    for (const m of ln.materials) {
      if (y > 250) { doc.addPage(); y = 20; }
      doc.text(m.name, 18, y);
      doc.text(String(m.quantity), 150, y);
      doc.text(m.unit, 175, y);
      y += 6;
    }
    y += 6;
  }

  if (ln.notes) {
    doc.setFontSize(9); doc.setFont('helvetica', 'normal'); doc.setTextColor(71, 85, 105);
    doc.text(doc.splitTextToSize(ln.notes, 180), 14, y);
    y += 14;
  }

  // Unterschrift
  y = Math.max(y, 235);
  if (ln.signature_data_url) {
    try { doc.addImage(ln.signature_data_url, 'PNG', 14, y, 60, 25); } catch { /* Bild optional */ }
  }
  doc.setDrawColor(148, 163, 184); doc.line(14, y + 27, 90, y + 27);
  doc.setFontSize(8); doc.setTextColor(100, 116, 139);
  doc.text(ln.signed_by_name ? `Unterschrift: ${ln.signed_by_name}` : 'Unterschrift Kunde/Bauleiter', 14, y + 32);

  doc.setTextColor(148, 163, 184); doc.setFontSize(7);
  const footer = [cs.company_name, cs.street, [cs.zip, cs.city].filter(Boolean).join(' ')].filter(Boolean).join(' • ');
  if (footer) doc.text(footer, pageWidth / 2, 285, { align: 'center' });

  return doc;
}
