// ============================================================
// SCAFFOLD OS – Abrechnungsprüfung (Faktura F6, reine Logik)
// Prüft VOR dem Anlegen einer Rechnung zu einer Baustelle, ob die Abrechnung stimmig bleibt. Es wird nie etwas still geändert:
// Abweichungen werden gemeldet und gehen nur mit dokumentierter Begründung durch (Freigabe, steht im Änderungsverlauf).
// Alle Beträge netto. Stornierte Rechnungen zählen nicht, Gutschriften sind negativ gespeichert und mindern.
// ============================================================

export type AbweichungCode =
  | 'UEBER_AUFTRAGSWERT' | 'DOPPELTE_SCHLUSSRECHNUNG' | 'ABSCHLAG_NACH_SCHLUSS' | 'SCHLUSS_SCHLIESST_NICHT' | 'GLEICHER_BETRAG' | 'ZAHLUNG_UEBER_BETRAG' | 'AUFMASS_POSITION_OHNE_BEZUG' | 'VORHALTUNG_FREIE_MIETE'

export interface Abweichung { code: AbweichungCode; text: string; betrag?: number }

import { berechneForderung } from './forderung'

export interface PruefRechnung {
  id?: string
  invoice_number?: string
  invoice_type?: string | null
  status: string
  net_amount: number
  invoice_date?: string | null
  /** Bauabschnitt (z. B. Dach); leer = gilt für den ganzen Auftrag */
  bauabschnitt?: string | null
}

const abs = (x: unknown): string => String(x ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
const runde = (n: number) => Math.round(n * 100) / 100
const zahl = (x: unknown) => { const n = Number(x); return Number.isFinite(n) ? n : 0 }
const eur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
const TOLERANZ = 1 // € – Rundung über Positionen und Steuer

export const MIN_GRUND_LAENGE = 5

export function pruefeAbrechnung(a: {
  art: string
  /** Nettobetrag der neuen Rechnung (bei Gutschrift negativ) */
  netto: number
  /** Angebot + bestätigte Nachträge; 0 = unbekannt (dann entfällt die Betragsprüfung) */
  auftragswert: number
  /** noch nicht bestätigte Nachträge, nur für den Hinweistext */
  nachtraegeOffen?: number
  bestehende: PruefRechnung[]
  /** bei „Neue Version“: die ersetzte Rechnung zählt nicht mit */
  ersetzteId?: string | null
  rechnungsdatum?: string | null
  /** Bauabschnitt der neuen Rechnung (aus dem Zwischenaufmaß); leer = ganzer Auftrag */
  bauabschnitt?: string | null
}): Abweichung[] {
  if (a.art === 'gutschrift') return []
  const netto = runde(zahl(a.netto))
  const bestehende = a.bestehende.filter((r) => r.status !== 'storniert' && (!a.ersetzteId || r.id !== a.ersetzteId))
  const bisher = runde(bestehende.reduce((s, r) => s + zahl(r.net_amount), 0))
  const out: Abweichung[] = []

  const meinAbschnitt = abs(a.bauabschnitt)
  const schlussListe = bestehende.filter((r) => r.invoice_type === 'schluss')
  if (a.art === 'schluss') {
    // Teilschlussrechnung (mit Bauabschnitt): doppelt nur im selben Abschnitt oder neben einer Schlussrechnung für den ganzen Auftrag.
    // Schlussrechnung für den ganzen Auftrag: doppelt neben jeder anderen Schlussrechnung (auch neben Teilschlussrechnungen).
    const treffer = meinAbschnitt
      ? schlussListe.filter((r) => !abs(r.bauabschnitt) || abs(r.bauabschnitt) === meinAbschnitt)
      : schlussListe
    if (treffer.length) {
      const nr = treffer[0].invoice_number
      const nurTeil = !meinAbschnitt && treffer.every((r) => !!abs(r.bauabschnitt))
      out.push({
        code: 'DOPPELTE_SCHLUSSRECHNUNG',
        text: meinAbschnitt
          ? `Für den Bauabschnitt „${a.bauabschnitt}“ bzw. den ganzen Auftrag gibt es schon eine Schlussrechnung${nr ? ` (${nr})` : ''}.`
          : nurTeil
            ? `Für diesen Auftrag gibt es schon Teilschlussrechnungen je Bauabschnitt${nr ? ` (${treffer.map((r) => r.invoice_number).join(', ')})` : ''}. Eine Schlussrechnung für den ganzen Auftrag würde diese Leistung doppelt berechnen.`
            : `Für diese Baustelle gibt es schon eine Schlussrechnung${nr ? ` (${nr})` : ''}.`,
      })
    }
  }
  if (a.art === 'abschlag') {
    // Abschlag mit Bauabschnitt: nach Schlussrechnung desselben Abschnitts oder des ganzen Auftrags nicht mehr. Ohne Abschnitt: nur nach einer Schlussrechnung für den ganzen Auftrag.
    const treffer = meinAbschnitt
      ? schlussListe.filter((r) => !abs(r.bauabschnitt) || abs(r.bauabschnitt) === meinAbschnitt)
      : schlussListe.filter((r) => !abs(r.bauabschnitt))
    if (treffer.length) {
      out.push({ code: 'ABSCHLAG_NACH_SCHLUSS', text: meinAbschnitt ? `Für den Bauabschnitt „${a.bauabschnitt}“ gibt es schon eine Schlussrechnung. Eine weitere Teilrechnung kommt danach nicht mehr in Frage.` : 'Für diese Baustelle gibt es schon eine Schlussrechnung. Eine weitere Teilrechnung kommt danach nicht mehr in Frage.' })
    }
  }

  if (a.auftragswert > 0) {
    const summe = runde(bisher + netto)
    if (summe > a.auftragswert + TOLERANZ) {
      const offen = zahl(a.nachtraegeOffen)
      out.push({
        code: 'UEBER_AUFTRAGSWERT', betrag: runde(summe - a.auftragswert),
        text: `Mit dieser Rechnung wären ${eur(summe)} netto abgerechnet, der Auftragswert beträgt ${eur(a.auftragswert)} (Überschreitung ${eur(summe - a.auftragswert)}).` +
          (offen > 0 ? ` Es gibt noch nicht bestätigte Nachträge über ${eur(offen)}; sie erhöhen den Auftragswert erst nach Bestätigung.` : ''),
      })
    } else if (a.art === 'schluss' && !meinAbschnitt && Math.abs(summe - a.auftragswert) > TOLERANZ) {
      // (Teilschlussrechnung eines Bauabschnitts schließt nicht den ganzen Auftrag: dort entfällt diese Prüfung)
      out.push({
        code: 'SCHLUSS_SCHLIESST_NICHT', betrag: runde(a.auftragswert - summe),
        text: `Die Schlussrechnung schließt die Abrechnung nicht ab: Abgerechnet wären ${eur(summe)} netto bei einem Auftragswert von ${eur(a.auftragswert)} (Differenz ${eur(a.auftragswert - summe)}).`,
      })
    }
  }

  if (a.rechnungsdatum && Math.abs(netto) > 0.005 && bestehende.some((r) => (r.invoice_type || 'standard') === a.art && Math.abs(zahl(r.net_amount) - netto) < 0.005 && String(r.invoice_date || '').slice(0, 10) === String(a.rechnungsdatum).slice(0, 10))) {
    out.push({ code: 'GLEICHER_BETRAG', text: `Es gibt schon eine gleichartige Rechnung über ${eur(netto)} mit demselben Datum. Möglicherweise wird sie doppelt angelegt.` })
  }
  return out
}

/** Begründung ausreichend? (nicht nur Leerzeichen) */
export const grundGueltig = (g: unknown): g is string => typeof g === 'string' && g.trim().length >= MIN_GRUND_LAENGE

// ─── Kontrollanzeige je Baustelle ───

export interface KontrollRechnung extends PruefRechnung { reference_invoice_number?: string | null; gross_amount?: number | null; paid_amount?: number | null; positions?: { art?: string }[] | null }

export interface Kontrollstand {
  angebotNetto: number
  nachtraegeBestaetigt: number
  nachtraegeAngefragt: number
  auftragswert: number
  abschlaege: number
  schluss: number
  sonstige: number
  /** Vorhaltung (Miete) – gehört nicht zum Auftragswert */
  vorhaltung: number
  gutschriften: number
  abgerechnet: number
  noch: number
  bezahltBrutto: number
  offenBrutto: number
  guthabenBrutto: number
  ungeklaertGutschriftBrutto: number
  abweichungen: Abweichung[]
}

/** Bestandsprüfung einer Baustelle: Summen nach Rechnungsart und alle Abweichungen, die jetzt schon bestehen. */
export function kontrolleBaustelle(a: { angebotNetto: number; nachtraegeBestaetigt: number; nachtraegeAngefragt: number; rechnungen: KontrollRechnung[] }): Kontrollstand {
  const istVorh = (r: KontrollRechnung) => Array.isArray(r.positions) && r.positions.length > 0 && r.positions.every((p) => p?.art === 'miete')
  const alleGueltig = a.rechnungen.filter((r) => r.status !== 'storniert')
  const gueltig = alleGueltig.filter((r) => !istVorh(r))
  const vorhaltung = runde(alleGueltig.filter(istVorh).reduce((s, r) => s + zahl(r.net_amount), 0))
  const summe = (f: (r: KontrollRechnung) => boolean) => runde(gueltig.filter(f).reduce((s, r) => s + zahl(r.net_amount), 0))
  const abschlaege = summe((r) => r.invoice_type === 'abschlag')
  const schluss = summe((r) => r.invoice_type === 'schluss')
  const gutschriften = summe((r) => r.invoice_type === 'gutschrift')
  const sonstige = summe((r) => !['abschlag', 'schluss', 'gutschrift'].includes(r.invoice_type || ''))
  const abgerechnet = runde(abschlaege + schluss + gutschriften + sonstige)
  const auftragswert = runde(zahl(a.angebotNetto) + zahl(a.nachtraegeBestaetigt))
  // Offene Forderung zentral (lib/forderung.ts), identisch zum Auftragsstand
  const ford = berechneForderung(a.rechnungen, {})
  const abw: Abweichung[] = []
  for (const r of alleGueltig) {
    const brutto = zahl(r.gross_amount)
    if (brutto > 0 && zahl(r.paid_amount) > brutto + 0.005) abw.push({ code: 'ZAHLUNG_UEBER_BETRAG', text: `Bei ${r.invoice_number || 'einer Rechnung'} ist mehr bezahlt (${eur(zahl(r.paid_amount))}) als berechnet (${eur(brutto)}).` })
  }
  const schlussListe = gueltig.filter((r) => r.invoice_type === 'schluss')
  // Gruppen: je Bauabschnitt eine eigene Folge, Rechnungen ohne Abschnitt gelten für den ganzen Auftrag
  const nachAbschnitt = new Map<string, KontrollRechnung[]>()
  for (const r of schlussListe) { const k = abs(r.bauabschnitt); nachAbschnitt.set(k, [...(nachAbschnitt.get(k) || []), r]) }
  const gesamtSchluss = nachAbschnitt.get('') || []
  const teilSchluss = schlussListe.filter((r) => !!abs(r.bauabschnitt))
  for (const [k, liste] of nachAbschnitt) {
    if (liste.length > 1) abw.push({ code: 'DOPPELTE_SCHLUSSRECHNUNG', text: `Es gibt ${liste.length} Schlussrechnungen${k ? ` für den Bauabschnitt „${liste[0].bauabschnitt}“` : ''} (${liste.map((r) => r.invoice_number).join(', ')}).` })
  }
  if (gesamtSchluss.length > 0 && teilSchluss.length > 0) abw.push({ code: 'DOPPELTE_SCHLUSSRECHNUNG', text: `Es gibt eine Schlussrechnung für den ganzen Auftrag (${gesamtSchluss.map((r) => r.invoice_number).join(', ')}) und Teilschlussrechnungen je Bauabschnitt (${teilSchluss.map((r) => r.invoice_number).join(', ')}).` })
  for (const [k, liste] of nachAbschnitt) {
    const letzte = liste.map((r) => String(r.invoice_date || '').slice(0, 10)).sort().pop() || ''
    const spaeter = gueltig.filter((r) => r.invoice_type === 'abschlag' && String(r.invoice_date || '').slice(0, 10) > letzte && (k === '' || abs(r.bauabschnitt) === k))
    if (spaeter.length) abw.push({ code: 'ABSCHLAG_NACH_SCHLUSS', text: `Teilrechnung nach der Schlussrechnung${k ? ` des Bauabschnitts „${liste[0].bauabschnitt}“` : ''}: ${spaeter.map((r) => r.invoice_number).join(', ')}.` })
  }
  if (auftragswert > 0 && abgerechnet > auftragswert + TOLERANZ) {
    abw.push({ code: 'UEBER_AUFTRAGSWERT', betrag: runde(abgerechnet - auftragswert), text: `Es ist mehr abgerechnet (${eur(abgerechnet)}) als der Auftragswert (${eur(auftragswert)}).` + (zahl(a.nachtraegeAngefragt) > 0 ? ` Angefragte Nachträge über ${eur(a.nachtraegeAngefragt)} sind noch nicht bestätigt und zählen nicht.` : '') })
  } else if (gesamtSchluss.length > 0 && teilSchluss.length === 0 && auftragswert > 0 && Math.abs(abgerechnet - auftragswert) > TOLERANZ) {
    abw.push({ code: 'SCHLUSS_SCHLIESST_NICHT', betrag: runde(auftragswert - abgerechnet), text: `Die Schlussrechnung schließt nicht ab: abgerechnet ${eur(abgerechnet)}, Auftragswert ${eur(auftragswert)} (Differenz ${eur(auftragswert - abgerechnet)}).` })
  }
  return {
    angebotNetto: runde(zahl(a.angebotNetto)), nachtraegeBestaetigt: runde(zahl(a.nachtraegeBestaetigt)), nachtraegeAngefragt: runde(zahl(a.nachtraegeAngefragt)),
    auftragswert, abschlaege, schluss, sonstige, vorhaltung, gutschriften, abgerechnet, noch: auftragswert > 0 ? Math.max(0, runde(auftragswert - abgerechnet)) : 0,
    bezahltBrutto: ford.bezahlt, offenBrutto: ford.offen, guthabenBrutto: ford.guthaben, ungeklaertGutschriftBrutto: ford.ungeklaert, abweichungen: abw,
  }
}

// ─── Korrekturkette ───

export interface KetteRechnung { id: string; invoice_number: string; invoice_type?: string | null; status: string; reference_invoice_number?: string | null }
export interface KetteEintrag { ersetzt?: string; ersetztDurch: string[]; gutschriften: string[]; bezug?: string }

/** Je Rechnung: wen sie ersetzt, von wem sie ersetzt wurde, welche Gutschriften sich auf sie beziehen, worauf sich eine Gutschrift bezieht. */
export function korrekturkette(liste: KetteRechnung[]): Map<string, KetteEintrag> {
  const nachNr = new Map(liste.map((r) => [r.invoice_number, r]))
  const m = new Map<string, KetteEintrag>(liste.map((r) => [r.id, { ersetztDurch: [], gutschriften: [] }]))
  for (const r of liste) {
    const ref = r.reference_invoice_number
    if (!ref || !nachNr.has(ref)) continue
    const ziel = nachNr.get(ref)!
    if (r.invoice_type === 'gutschrift') { m.get(r.id)!.bezug = ref; m.get(ziel.id)!.gutschriften.push(r.invoice_number) }
    else { m.get(r.id)!.ersetzt = ref; m.get(ziel.id)!.ersetztDurch.push(r.invoice_number) }
  }
  return m
}
