// ============================================================
// SCAFFOLD OS – Arbeitgeberdarlehen je Mitarbeiter
// Der Betrieb trägt den Restbetrag zum Stichtag, die Monatsrate und optional einen Zinssatz ein. Alles Weitere
// (Restbetrag heute, Verlauf je Monat) rechnet diese Datei. Es gibt keine vorbelegten Zahlen.
//
// Rechenregeln (monatsweise, ab dem Monat des Stichtags):
//  • Aufstockung (+) und Sondertilgung (−) wirken ab dem Monat, in dem ihr Datum liegt, vor der Monatsrate.
//  • Neue Rate und neuer Zinssatz gelten ab dem Monat ihres Datums.
//  • Raten werden erst ab „erste Rate im Monat“ abgezogen. Davor bleibt der Restbetrag unverändert.
//  • Zinsen je Raten-Monat = Restbetrag am Monatsanfang × Zinssatz ÷ 12. Zinssatz 0 = zinsloses Darlehen.
//  • Aussetzung: In dem Monat des Datums wird keine Rate gezahlt. Die Zinsen für diesen Monat werden trotzdem berechnet (Restbetrag am Monatsanfang
//    × Zinssatz ÷ 12) und dem Restbetrag zugeschlagen, es wird nichts getilgt. Die Laufzeit verlängert sich um einen Monat.
//    Mehrere Aussetzungen sind möglich.
//  • Tilgung = Rate − Zinsen. Die letzte Rate ist so hoch wie der Rest samt Zinsen. Der Restbetrag wird nie negativ.
// ============================================================
import { istIsoDatum } from './personalstamm';
import { zahlAusEingabeStreng } from './zahl-eingabe';

export const EREIGNIS_ARTEN = [
  { value: 'aufstockung', label: 'Aufstockung (Darlehen wird erhöht)' },
  { value: 'sondertilgung', label: 'Sondertilgung (Einmalzahlung)' },
  { value: 'rate', label: 'Neue monatliche Rate' },
  { value: 'zinssatz', label: 'Neuer Zinssatz' },
  { value: 'aussetzung', label: 'Rate aussetzen (einen Monat keine Rate)' },
] as const;
export type EreignisArt = (typeof EREIGNIS_ARTEN)[number]['value'];
export const EREIGNIS_LABEL: Record<string, string> = { aufstockung: 'Aufstockung', sondertilgung: 'Sondertilgung', rate: 'Neue Rate', zinssatz: 'Neuer Zinssatz', aussetzung: 'Rate ausgesetzt' };

export interface Darlehen { start_datum: string; start_betrag: number; zinssatz: number; rate: number; rate_ab: string }
export interface Ereignis { art: string; datum: string; wert: number }
export interface PlanZeile { monat: string; anfang: number; zinsen: number; rate: number; tilgung: number; rest: number }

const r2 = (n: number) => Math.round(n * 100) / 100;
const leer = (v: unknown) => v === undefined || v === null || String(v).trim() === '';
const monatVon = (iso: string) => iso.slice(0, 7);
const naechster = (m: string) => { const [j, mm] = m.split('-').map(Number); return mm === 12 ? `${j + 1}-01` : `${j}-${String(mm + 1).padStart(2, '0')}`; };

/** Verlauf je Monat vom Stichtag bis einschließlich bisMonat (JJJJ-MM). Endet früher, sobald nichts mehr offen ist. */
export function darlehenPlan(d: Darlehen, ereignisse: Ereignis[], bisMonat: string): PlanZeile[] {
  const zeilen: PlanZeile[] = [];
  let rest = r2(d.start_betrag), rate = d.rate, satz = d.zinssatz;
  const sortiert = [...ereignisse].sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0));
  let m = monatVon(d.start_datum);
  for (let i = 0; i < 1200 && m <= bisMonat; i++, m = naechster(m)) {
    for (const e of sortiert.filter(x => monatVon(x.datum) === m)) {
      const w = Number(e.wert);
      if (e.art === 'aufstockung') rest = r2(rest + w);
      else if (e.art === 'sondertilgung') rest = r2(Math.max(0, rest - w));
      else if (e.art === 'rate') rate = w;
      else if (e.art === 'zinssatz') satz = w;
    }
    const ausgesetzt = sortiert.some(x => x.art === 'aussetzung' && monatVon(x.datum) === m);
    const anfang = rest;
    if (anfang <= 0) { zeilen.push({ monat: m, anfang: 0, zinsen: 0, rate: 0, tilgung: 0, rest: 0 }); if (!sortiert.some(x => monatVon(x.datum) > m && x.art === 'aufstockung')) break; continue; }
    let zinsen = 0, zahlung = 0;
    if (m >= d.rate_ab) {
      zinsen = r2(anfang * (satz / 100) / 12);
      if (!ausgesetzt) zahlung = r2(Math.min(rate, anfang + zinsen));
    }
    if (ausgesetzt && m >= d.rate_ab) {
      // Keine Rate, aber die Zinsen laufen weiter: Sie erhöhen den Restbetrag.
      rest = r2(anfang + zinsen);
      zeilen.push({ monat: m, anfang, zinsen, rate: 0, tilgung: 0, rest });
      continue;
    }
    const tilgung = r2(Math.max(0, zahlung - zinsen));
    rest = r2(Math.max(0, anfang - tilgung));
    zeilen.push({ monat: m, anfang, zinsen: Math.min(zinsen, zahlung), rate: zahlung, tilgung, rest });
  }
  return zeilen;
}

/** Restbetrag, der heute noch offen ist: Stand zu Beginn des aktuellen Monats samt aller Änderungen bis heute. */
export function darlehenStand(d: Darlehen, ereignisse: Ereignis[], heute: string): { restbetrag: number; naechsteRate: number; monat: string; fertig: boolean } {
  const monat = monatVon(heute);
  if (monat < monatVon(d.start_datum)) return { restbetrag: r2(d.start_betrag), naechsteRate: 0, monat, fertig: false };
  const plan = darlehenPlan(d, ereignisse, monat);
  const zeile = plan.find(z => z.monat === monat);
  if (!zeile) return { restbetrag: plan.length ? plan[plan.length - 1].rest : r2(d.start_betrag), naechsteRate: 0, monat, fertig: true };
  return { restbetrag: zeile.anfang, naechsteRate: zeile.rate, monat, fertig: zeile.anfang <= 0 };
}

/** Hinweis, wenn die Rate die Zinsen nicht deckt (dann sinkt der Restbetrag nie). */
export function darlehenHinweis(d: Darlehen, ereignisse: Ereignis[]): string | null {
  if (d.rate === 0 && !ereignisse.some(e => e.art === 'rate' && Number(e.wert) > 0)) return null;
  const plan = darlehenPlan(d, ereignisse, '2099-12');
  const letzte = plan[plan.length - 1];
  if (plan.length >= 1200 || (letzte && letzte.rest > 0)) return 'Mit dieser Rate wird das Darlehen nicht vollständig getilgt: Die Rate deckt die Zinsen nicht. Bitte Rate oder Zinssatz prüfen.';
  return null;
}

type Fehler = { ok: false; fehler: string };
const betragPruefen = (v: unknown, name: string, max = 1000000, nullErlaubt = false): number | string => {
  const n = zahlAusEingabeStreng(v);
  if (!Number.isFinite(n) || n < 0 || (!nullErlaubt && n <= 0) || n > max) return `${name}: bitte eine Zahl ${nullErlaubt ? 'ab 0' : 'größer 0'} eingeben (z. B. 400 oder 400,50).`;
  return Math.round(n * 100) / 100;
};

export type DarlehenErgebnis = { ok: true; bezeichnung: string | null; start_datum: string; start_betrag: number; zinssatz: number; rate: number; rate_ab: string; notiz: string | null } | Fehler;
export function pruefeDarlehen(e: { bezeichnung?: unknown; start_datum?: unknown; start_betrag?: unknown; zinssatz?: unknown; rate?: unknown; rate_ab?: unknown; notiz?: unknown }): DarlehenErgebnis {
  if (!istIsoDatum(String(e.start_datum ?? ''))) return { ok: false, fehler: 'Bitte das Datum angeben, zu dem der Restbetrag gilt.' };
  const betrag = betragPruefen(e.start_betrag, 'Restbetrag');
  if (typeof betrag === 'string') return { ok: false, fehler: betrag };
  const rate = betragPruefen(leer(e.rate) ? 0 : e.rate, 'Monatliche Rate', 1000000, true);
  if (typeof rate === 'string') return { ok: false, fehler: rate };
  let zinssatz = 0;
  if (!leer(e.zinssatz)) {
    const z = zahlAusEingabeStreng(e.zinssatz);
    if (!Number.isFinite(z) || z < 0 || z > 25) return { ok: false, fehler: 'Zinssatz: bitte eine Zahl zwischen 0 und 25 eingeben (z. B. 3,99). Leer = zinslos.' };
    zinssatz = Math.round(z * 100) / 100;
  }
  const rateAb = String(e.rate_ab ?? '').trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(rateAb)) return { ok: false, fehler: 'Bitte den Monat wählen, in dem die erste Rate abgezogen wird.' };
  if (rateAb < String(e.start_datum).slice(0, 7)) return { ok: false, fehler: 'Die erste Rate kann nicht vor dem Datum des Restbetrags liegen.' };
  return { ok: true, bezeichnung: leer(e.bezeichnung) ? null : String(e.bezeichnung).trim().slice(0, 120), start_datum: String(e.start_datum), start_betrag: betrag, zinssatz, rate, rate_ab: rateAb, notiz: leer(e.notiz) ? null : String(e.notiz).trim().slice(0, 300) };
}

export type EreignisErgebnis = { ok: true; art: EreignisArt; datum: string; wert: number; notiz: string | null } | Fehler;
export function pruefeDarlehenEreignis(e: { art?: unknown; datum?: unknown; wert?: unknown; notiz?: unknown }, startDatum: string): EreignisErgebnis {
  const art = String(e.art ?? '') as EreignisArt;
  if (!EREIGNIS_ARTEN.some(a => a.value === art)) return { ok: false, fehler: 'Bitte die Art der Änderung wählen.' };
  if (!istIsoDatum(String(e.datum ?? ''))) return { ok: false, fehler: 'Bitte angeben, ab wann die Änderung gilt.' };
  if (String(e.datum).slice(0, 7) < startDatum.slice(0, 7)) return { ok: false, fehler: 'Die Änderung kann nicht vor dem Darlehensbeginn liegen.' };
  let wert: number;
  if (art === 'aussetzung') {
    wert = 0;
  } else if (art === 'zinssatz') {
    const z = zahlAusEingabeStreng(e.wert);
    if (!Number.isFinite(z) || z < 0 || z > 25) return { ok: false, fehler: 'Zinssatz: bitte eine Zahl zwischen 0 und 25 eingeben (z. B. 3,99).' };
    wert = Math.round(z * 100) / 100;
  } else {
    const b = betragPruefen(e.wert, art === 'rate' ? 'Neue Rate' : 'Betrag', 1000000, art === 'rate');
    if (typeof b === 'string') return { ok: false, fehler: b };
    wert = b;
  }
  return { ok: true, art, datum: String(e.datum), wert, notiz: leer(e.notiz) ? null : String(e.notiz).trim().slice(0, 300) };
}

/** Beim Ändern des Darlehensbeginns: keine Änderung (Aufstockung, Rate …) darf vor den neuen Beginn fallen. */
export function ereignisVorBeginn(startDatum: string, ereignisse: { datum: string }[]): string | null {
  const zu = ereignisse.filter(e => e.datum.slice(0, 7) < startDatum.slice(0, 7));
  return zu.length ? 'Der neue Beginn liegt nach einer eingetragenen Änderung. Bitte zuerst diese Änderung anpassen oder löschen.' : null;
}
