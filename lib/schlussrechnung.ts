import type { Nachtrag } from './nachtrag';
import { zahlAusEingabe } from '@/lib/zahl-eingabe';
import { nachtragPositionen } from './nachtrag';
import { fahrtBetrag, fahrtText, type FahrtEingabe } from '@/lib/kunden-preis';
import { bereinigeLvPositionen, lvUebersicht, type LvPosition } from '@/lib/lv-preise';
import { teileZulagen, umlageJeM2, type PreisZulage } from '@/lib/zulagen-umlage';

// ============================================================
// SCAFFOLD OS – Schlussrechnung aus Auftrag (reine Logik)
//
// Baut die Rechnungspositionen aus den gespeicherten Auftragsdaten:
//   Basis 'angebot' → Hauptposition = Angebotspreis (KI-Kalkulation oder
//                     Festpreis × Fläche, wie in Aufmaß Schritt 6)
//   Basis 'aufmass' → Hauptposition = aufgemessene Fläche × Preis/m²
// plus Kran, Mietverlängerung, Nachtrag (aus den Angebots-Anpassungen),
// Statik, Sonderrabatt und – wahlweise – bestätigte Nachträge (N-01 …).
// Beträge netto. Die Positionsform entspricht /api/invoices.
// ============================================================

export interface RechnungsPosition { bezeichnung: string; menge: number; einheit: string; einzelpreis: number; abzug?: { nummer: string; datum: string; netto: number; ust: number; brutto: number; teilweise?: boolean; gezahlt?: boolean } }

export interface AnpassungenLike {
  miete?: { aktiv?: boolean; wochen?: string; preisProWoche?: string };
  nachtrag?: { aktiv?: boolean; text?: string; betrag?: string };
  statik?: { aktiv?: boolean; text?: string; betrag?: string };
  rabatt?: { aktiv?: boolean; betrag?: string };
  /** Fahrt nach Kilometern (km × Satz) – nur zusammen mit festem Preis, siehe lib/kunden-preis.ts */
  fahrt?: FahrtEingabe;
  skonto?: boolean;
  /** Freie Zusatzpositionen (z. B. Schutzgitter, Material, Werkzeug, Baustellentoilette): Menge × Einzelpreis netto, je Zeile */
  zusatz?: ZusatzPosition[];
  /** Gerüstzulagen: ohne Preis nur Mengen fürs Aufmaßblatt; mit Preis intern in den m²-Preis eingerechnet oder (zeigen) als eigene Zeile */
  zulagen?: PreisZulage[];
}

export interface ZusatzPosition { bezeichnung: string; einheit: string; menge: string; einzelpreis: string }

/** Nur vollständige Zeilen zählen: Bezeichnung, Menge > 0 und ein Preis (0 ist erlaubt, z. B. „inklusive“). */
export function gueltigeZusatzpositionen(z: ZusatzPosition[] | undefined): RechnungsPosition[] {
  const out: RechnungsPosition[] = []
  for (const x of Array.isArray(z) ? z : []) {
    const bez = String(x?.bezeichnung ?? '').trim()
    const menge = zahlAusEingabe(String(x?.menge ?? ''))
    const hatPreis = String(x?.einzelpreis ?? '').trim() !== ''
    if (!bez || !(menge > 0) || !hatPreis) continue
    out.push({ bezeichnung: bez, menge: Math.round(menge * 100) / 100, einheit: String(x?.einheit ?? '').trim() || 'Stk', einzelpreis: Math.round(zahlAusEingabe(String(x.einzelpreis)) * 100) / 100 })
  }
  return out
}

export interface RechnungsEingabe {
  kiResult: { totalAreaM2?: number; suggestedPrice?: number; sectionBreakdown?: { bezeichnung: string; areaM2: number }[] } | null;
  /** 'lv' = Preise aus dem Leistungsverzeichnis (siehe lib/lv-preise.ts) */
  preisModus: 'ki' | 'festpreis' | 'pauschale' | 'lv';
  /** LV-Positionen mit Preisen (nur preisModus 'lv') */
  lvPositionen?: LvPosition[];
  festpreisProM2: string;
  /** Pauschalbetrag (nur preisModus 'pauschale'), Eingabetext */
  pauschale?: string;
  anpassungen: AnpassungenLike;
  kranAktiv: boolean;
  kranTage: number;
  kranTagessatz: number;
}

export type RechnungsBasis = 'angebot' | 'aufmass';

const runde = (n: number) => Math.round(n * 100) / 100;

export { zahlAusEingabe };

export function berechneAngebotBetraege(e: RechnungsEingabe) {
  const a = e.anpassungen || {};
  const flaeche = e.kiResult?.totalAreaM2 ?? 0;
  const basis = e.preisModus === 'pauschale'
    ? zahlAusEingabe(e.pauschale ?? '')
    : e.preisModus === 'festpreis'
      ? zahlAusEingabe(e.festpreisProM2) * flaeche
      : e.preisModus === 'lv'
        ? lvUebersicht(e.lvPositionen, e.kiResult).summe
        : (e.kiResult?.suggestedPrice ?? 0);
  const mieteBetrag = a.miete?.aktiv ? zahlAusEingabe(a.miete.wochen) * zahlAusEingabe(a.miete.preisProWoche) : 0;
  const nachtragBetrag = a.nachtrag?.aktiv ? zahlAusEingabe(a.nachtrag.betrag) : 0;
  const statikBetrag = a.statik?.aktiv ? zahlAusEingabe(a.statik.betrag) : 0;
  const rabattBetrag = a.rabatt?.aktiv ? zahlAusEingabe(a.rabatt.betrag) : 0;
  const kranBetrag = e.kranAktiv ? runde(e.kranTagessatz * e.kranTage) : 0;
  // Fahrt nach km gibt es nur zusammen mit festem Preis (bei der Kalkulation steckt der Transport schon im Preis)
  const fahrt = e.preisModus === 'ki' ? 0 : fahrtBetrag(a.fahrt);
  const zusatzBetrag = runde(gueltigeZusatzpositionen(a.zusatz).reduce((x, p) => x + p.menge * p.einzelpreis, 0));
  // Gerüstzulagen mit Preis: interne gehen in den m²-Preis (alle Fassaden gleich), gezeigte stehen als eigene Zeile. Im LV gibt es keine m²-Umlage, dort werden alle gezeigt.
  const zl = teileZulagen(a.zulagen, e.preisModus === 'lv');
  const grundpreis = basis;
  let basisMitUmlage = basis;
  if (zl.summeIntern > 0 && e.preisModus !== 'lv') {
    const um = umlageJeM2({ basis, aufschlag: zl.summeIntern, flaecheM2: flaeche, abschnitte: e.kiResult?.sectionBreakdown });
    basisMitUmlage = um ? um.summe : runde(basis + zl.summeIntern);
  }
  const zulagenSichtbarBetrag = zl.summeSichtbar;
  return { flaeche, basis: basisMitUmlage, grundpreis, zulagenIntern: runde(basisMitUmlage - grundpreis), zulagenSichtbarBetrag, mieteBetrag, nachtragBetrag, statikBetrag, rabattBetrag, kranBetrag, fahrtBetrag: fahrt, zusatzBetrag };
}

/**
 * Angebotswert netto aus der Eingabe – die EINE Rechnung, die Aufmaß Schritt 6 (Anzeige/PDF), Rechnung, Auftragsstand und Dashboard teilen.
 * Verhalten wie bisher in Schritt 6: Endpreis nie negativ, Skonto 2 % vom Endpreis (nur Anzeige, nicht im Endpreis).
 */
export function berechneAngebot(e: RechnungsEingabe) {
  const b = berechneAngebotBetraege(e);
  const endpreis = Math.max(0, b.basis + b.mieteBetrag + b.nachtragBetrag + b.statikBetrag + b.kranBetrag + b.fahrtBetrag + b.zusatzBetrag + b.zulagenSichtbarBetrag - b.rabattBetrag);
  const skontoBetrag = e.anpassungen?.skonto ? endpreis * 0.02 : 0;
  return { ...b, endpreis, skontoBetrag };
}

export function baueRechnungsPositionen(args: {
  eingabe: RechnungsEingabe;
  basis: RechnungsBasis;
  /** aufgemessene Fläche in m² (nur Basis 'aufmass') */
  aufmassM2?: number;
  /** Preis je m² (nur Basis 'aufmass') */
  aufmassPreisProM2?: number;
  /** bestätigte Nachträge, die mit auf die Rechnung sollen */
  nachtraege?: Nachtrag[];
}): RechnungsPosition[] {
  const { eingabe: e } = args;
  const a = e.anpassungen || {};
  const b = berechneAngebotBetraege(e);
  const pos: RechnungsPosition[] = [];

  if (args.basis === 'aufmass') {
    const m2 = runde(args.aufmassM2 ?? 0);
    const preis = runde(args.aufmassPreisProM2 ?? 0);
    pos.push({
      bezeichnung: `Gerüstbau nach Aufmaß (${m2.toLocaleString('de-DE')} m² × ${preis.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €/m²)`,
      menge: m2, einheit: 'm²', einzelpreis: preis,
    });
  } else if (e.preisModus === 'lv') {
    // Jede LV-Position mit Preis wird eine eigene Rechnungsposition (Menge × EP aus dem LV); Positionen ohne Preis fehlen bewusst.
    for (const z of lvUebersicht(e.lvPositionen, e.kiResult).zeilen) {
      if (z.ep == null || z.gesamt <= 0) continue;
      pos.push({ bezeichnung: [z.nr, z.text].filter(Boolean).join(' ').slice(0, 200), menge: z.menge, einheit: z.einheit, einzelpreis: z.ep });
    }
  } else {
    pos.push({
      bezeichnung: e.preisModus === 'pauschale'
        ? 'Gerüstbau gemäß Angebot (Pauschale)'
        : e.preisModus === 'festpreis'
          ? `Gerüstbau gemäß Angebot (${b.flaeche || '–'} m² × ${String(e.festpreisProM2 || '').replace('.', ',')} €/m²)`
          : 'Gerüstbau gemäß Angebot (Material, Arbeit, Transport)',
      menge: 1, einheit: 'Pauschale', einzelpreis: runde(b.basis),
    });
  }
  if (b.kranBetrag > 0) {
    pos.push({ bezeichnung: `Kran (${e.kranTage} Tage à ${e.kranTagessatz} €)`, menge: 1, einheit: 'Pauschale', einzelpreis: b.kranBetrag });
  }
  if (b.fahrtBetrag > 0) {
    pos.push({ bezeichnung: fahrtText(a.fahrt as FahrtEingabe), menge: 1, einheit: 'Pauschale', einzelpreis: b.fahrtBetrag });
  }
  if (a.miete?.aktiv && b.mieteBetrag > 0) {
    pos.push({ bezeichnung: `Mietverlängerung ${a.miete.wochen} Wo. à ${a.miete.preisProWoche} €`, menge: 1, einheit: 'Pauschale', einzelpreis: b.mieteBetrag });
  }
  if (a.nachtrag?.aktiv && b.nachtragBetrag > 0) {
    pos.push({ bezeichnung: a.nachtrag.text?.trim() || 'Nachtrag', menge: 1, einheit: 'Pauschale', einzelpreis: b.nachtragBetrag });
  }
  if (a.statik?.aktiv && b.statikBetrag > 0) {
    pos.push({ bezeichnung: a.statik.text?.trim() || 'Statik (Fremdleistung)', menge: 1, einheit: 'Pauschale', einzelpreis: b.statikBetrag });
  }
  for (const z of gueltigeZusatzpositionen(a.zusatz)) pos.push(z);
  for (const z of teileZulagen(a.zulagen, e.preisModus === 'lv').sichtbar) pos.push({ bezeichnung: z.bezeichnung, menge: z.menge, einheit: z.einheit, einzelpreis: z.einzelpreis });
  for (const n of args.nachtraege ?? []) {
    for (const p of nachtragPositionen(n)) pos.push(p);
  }
  if (a.rabatt?.aktiv && b.rabattBetrag > 0) {
    pos.push({ bezeichnung: 'Sonderrabatt', menge: 1, einheit: 'Pauschale', einzelpreis: -b.rabattBetrag });
  }
  return pos;
}

export function summeNetto(positions: RechnungsPosition[]): number {
  return runde(positions.reduce((s, p) => s + (Number(p.menge) || 0) * (Number(p.einzelpreis) || 0), 0));
}

/** Eingabe aus den gespeicherten Projektdaten (projects.data) ableiten. */
export function eingabeAusProjektData(data: any, kranTagessatz: number): RechnungsEingabe {
  const d = data || {};
  return {
    kiResult: d.kiResult ?? null,
    preisModus: d.preisModus === 'festpreis' ? 'festpreis' : d.preisModus === 'pauschale' ? 'pauschale' : d.preisModus === 'lv' ? 'lv' : 'ki',
    lvPositionen: bereinigeLvPositionen(d.step1?.lvPositionen),
    festpreisProM2: String(d.festpreisProM2 ?? ''),
    pauschale: String(d.pauschale ?? ''),
    anpassungen: d.angebotAnpassungen || {},
    kranAktiv: !!d.step4?.kranErforderlich,
    kranTage: parseInt(String(d.step1?.dauer || '1')) || 1,
    kranTagessatz: Number(kranTagessatz) || 850,
  };
}

// ============================================================
// Abzug bereits gestellter Abschlagsrechnungen (§ 14 Abs. 5 UStG)
//
// Die Endrechnung muss die vereinnahmten Teilbeträge und die darauf
// entfallende Umsatzsteuer absetzen. Wir ziehen NETTO ab (Restnetto →
// USt auf den Rest), damit Netto und USt der Abschläge nicht doppelt
// berechnet werden. Je Abschlag eine eigene Zeile mit Nummer und Datum.
// Abgezogen wird der tatsächlich bezahlte Teil (bezahlt = voll,
// Teilzahlung = anteilig); eine unbezahlte Abschlagsrechnung wird nur
// auf ausdrückliche Auswahl mit dem vollen Rechnungsbetrag abgezogen.
// ============================================================

export interface AbschlagLike {
  id: string;
  invoice_number: string;
  invoice_date: string;
  net_amount: number;
  tax_rate: number;
  tax_amount: number;
  gross_amount: number;
  status: string;
  paid_amount?: number | null;
}

export interface AbschlagAbzug {
  id: string;
  nummer: string;
  datum: string;
  netto: number;
  ust: number;
  brutto: number;
  /** wurde (teilweise) bezahlt */
  gezahlt: boolean;
  /** nur ein Teil wurde bezahlt */
  teilweise: boolean;
  /** Steuersatz der Abschlagsrechnung passt zur Schlussrechnung */
  abziehbar: boolean;
}

const fmtZahl = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function abschlagAbzug(inv: AbschlagLike, satz = 19): AbschlagAbzug {
  const gross = runde(Number(inv.gross_amount) || 0);
  const net = runde(Number(inv.net_amount) || 0);
  const paidRaw = inv.status === 'bezahlt' ? gross : Math.min(Math.max(Number(inv.paid_amount) || 0, 0), gross);
  const gezahlt = paidRaw > 0;
  // keine Zahlung → voller Rechnungsbetrag (nur bei ausdrücklicher Auswahl relevant)
  const basis = gezahlt ? paidRaw : gross;
  const anteil = gross > 0 ? basis / gross : 0;
  const netto = basis === gross ? net : runde(net * anteil);
  const brutto = basis;
  return {
    id: inv.id,
    nummer: inv.invoice_number,
    datum: inv.invoice_date,
    netto,
    ust: runde(brutto - netto),
    brutto,
    gezahlt,
    teilweise: gezahlt && paidRaw < gross,
    abziehbar: Number(inv.tax_rate) === satz,
  };
}

export function baueAbzugsPositionen(abzuege: AbschlagAbzug[]): RechnungsPosition[] {
  return abzuege.map((a) => {
    const m = String(a.datum || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    const datum = m ? `${m[3]}.${m[2]}.${m[1]}` : a.datum;
    const zusatz = a.teilweise ? ', anteilig bezahlt' : !a.gezahlt ? ', noch nicht bezahlt' : '';
    return {
      bezeichnung: `abzüglich Abschlagsrechnung ${a.nummer} vom ${datum} (netto ${fmtZahl(a.netto)} €, USt ${fmtZahl(a.ust)} €, brutto ${fmtZahl(a.brutto)} €${zusatz})`,
      menge: 1, einheit: 'Pauschale', einzelpreis: -a.netto,
      abzug: { nummer: a.nummer, datum, netto: a.netto, ust: a.ust, brutto: a.brutto, ...(a.teilweise ? { teilweise: true } : {}), ...(!a.gezahlt ? { gezahlt: false } : {}) },
    };
  });
}

/** Kurzer Hinweistext für die Rechnung: Gesamtleistung und abgezogene Abschläge. */
export function abzugsHinweis(gesamtNetto: number, abzuege: AbschlagAbzug[], satz = 19): string | undefined {
  if (abzuege.length === 0) return undefined;
  const abNetto = runde(abzuege.reduce((s, a) => s + a.netto, 0));
  const abUst = runde(abzuege.reduce((s, a) => s + a.ust, 0));
  const gesUst = runde(gesamtNetto * satz / 100);
  return `Gesamtleistung netto ${fmtZahl(gesamtNetto)} € (USt ${fmtZahl(gesUst)} €), abzüglich vereinnahmter Abschläge netto ${fmtZahl(abNetto)} € (USt ${fmtZahl(abUst)} €).`;
}

/** Abzug der gewählten Abschläge ist so hoch wie oder höher als die Gesamtleistung (Rest ≤ 0). */
export function istAbzugZuHoch(gesamtNetto: number, abzuege: AbschlagAbzug[]): boolean {
  if (abzuege.length === 0) return false;
  const ab = runde(abzuege.reduce((s, a) => s + a.netto, 0));
  return runde(gesamtNetto - ab) <= 0;
}

/** Ein Abschlag über 100 % der Gesamtleistung ist unzulässig (nur prüfbar, wenn eine Gesamtleistung vorliegt). */
export function istAbschlagZuHoch(abschlagNetto: number, gesamtNetto: number): boolean {
  return gesamtNetto > 0 && runde(abschlagNetto) > runde(gesamtNetto);
}
