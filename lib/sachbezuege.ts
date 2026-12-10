// ============================================================
// SCAFFOLD OS – Dauerhafte monatliche Sachbezüge je Mitarbeiter (z. B. Tankgutschein)
// Ein Eintrag gilt von „ab Monat“ bis „bis Monat“ (leer = unbefristet) und wird in jedem Monat dazwischen
// wie eine Sonderzahlung der Art „sachbezug“ mitgezählt (Lohnübersicht, Steuerberater-Paket, Brutto-Vorschau).
// ============================================================
import { zahlAusEingabeStreng } from './zahl-eingabe';

const MONAT = /^\d{4}-(0[1-9]|1[0-2])$/;
const leer = (v: unknown) => v === undefined || v === null || String(v).trim() === '';

export type SachbezugErgebnis =
  | { ok: true; bezeichnung: string; betrag: number; ab_monat: string; bis_monat: string | null; notiz: string | null }
  | { ok: false; fehler: string };

export function pruefeSachbezug(e: { bezeichnung?: unknown; betrag?: unknown; ab_monat?: unknown; bis_monat?: unknown; notiz?: unknown }): SachbezugErgebnis {
  if (leer(e.bezeichnung)) return { ok: false, fehler: 'Bitte eine Bezeichnung angeben (z. B. Tankgutschein).' };
  const bezeichnung = String(e.bezeichnung).trim().slice(0, 120);
  const n = zahlAusEingabeStreng(e.betrag);
  if (!Number.isFinite(n) || n <= 0 || n > 100000) return { ok: false, fehler: 'Der Betrag je Monat muss eine Zahl zwischen 0,01 und 100.000 € sein (z. B. 50 oder 49,90).' };
  const ab = String(e.ab_monat ?? '').trim();
  if (!MONAT.test(ab)) return { ok: false, fehler: 'Bitte den Monat wählen, ab dem der Sachbezug gilt.' };
  let bis: string | null = null;
  if (!leer(e.bis_monat)) {
    bis = String(e.bis_monat).trim();
    if (!MONAT.test(bis)) return { ok: false, fehler: 'Der Monat bei „bis“ ist ungültig.' };
    if (bis < ab) return { ok: false, fehler: '„Bis Monat“ liegt vor „ab Monat“.' };
  }
  return { ok: true, bezeichnung, betrag: Math.round(n * 100) / 100, ab_monat: ab, bis_monat: bis, notiz: leer(e.notiz) ? null : String(e.notiz).trim().slice(0, 300) };
}

export interface SachbezugZeile { id?: string; employee_id: string; bezeichnung: string; betrag: number | string; ab_monat: string; bis_monat?: string | null; notiz?: string | null }

/** Gilt der Eintrag in diesem Monat (JJJJ-MM)? */
export function sachbezugGiltIm(z: Pick<SachbezugZeile, 'ab_monat' | 'bis_monat'>, monat: string): boolean {
  return z.ab_monat <= monat && (!z.bis_monat || z.bis_monat >= monat);
}

/** Die in einem Monat geltenden Sachbezüge als Sonderzahlungs-Zeilen (Art „sachbezug“), damit alle Auswertungen sie ohne Umbau mitzählen. */
export function sachbezuegeImMonat(zeilen: SachbezugZeile[] | null | undefined, monat: string) {
  return (zeilen || [])
    .filter((z) => sachbezugGiltIm(z, monat))
    .map((z) => ({ employee_id: z.employee_id, art: 'sachbezug', bezeichnung: z.bezeichnung, betrag: Number(z.betrag), monat, notiz: z.notiz ?? null }));
}
