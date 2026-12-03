// ============================================================
// SCAFFOLD OS – Disposition: Fahrtenplan eines Tages (rein, ohne Datenbank)
// Aus den Einsätzen eines Tages wird je Fahrzeug eine Fahrt: Hof → Baustellen (nach Startzeit) → Hof.
// Strecke/Zeit kommen aus dem Routing-Dienst (Pkw-Profil, KEINE Lkw-Beschränkungen).
// Maut ist eine SCHÄTZUNG aus dem am Fahrzeug hinterlegten Satz je km, keine amtliche Berechnung.
// ============================================================

import { zufahrtBefunde, type Befund, type FahrzeugKurz, type Zufahrt } from './konflikte';

export interface FahrtEinsatz {
  id: string; art: string; start_zeit: string | null; ende_zeit: string | null;
  project_id: string; projekt_name: string | null; adresse: string | null;
  zufahrt: Zufahrt | null;
  fahrzeug_ids: string[]; fahrer_ids: string[];
  tour_id?: string | null;
}
export interface FahrzeugFahrt {
  fahrzeug: FahrzeugKurz & { maut_pro_km_cent?: number | null; achslast_kg?: number | null };
  stopps: FahrtEinsatz[];
  fahrer_ids: string[];
  befunde: Befund[];
}

const zeitSort = (a: FahrtEinsatz, b: FahrtEinsatz) => (a.start_zeit ?? '99:99').localeCompare(b.start_zeit ?? '99:99');

export function baueFahrten(einsaetze: FahrtEinsatz[], fahrzeuge: (FahrzeugKurz & { maut_pro_km_cent?: number | null })[]): FahrzeugFahrt[] {
  const out: FahrzeugFahrt[] = [];
  for (const f of fahrzeuge) {
    const stopps = einsaetze.filter((e) => e.fahrzeug_ids.includes(f.id)).sort(zeitSort);
    if (stopps.length === 0) continue;
    const befunde: Befund[] = [];
    for (const s of stopps) if (s.zufahrt) befunde.push(...zufahrtBefunde(f, s.zufahrt).map((b) => ({ ...b, text: `${s.projekt_name ?? 'Baustelle'}: ${b.text}` })));
    const fahrer = [...new Set(stopps.flatMap((s) => s.fahrer_ids))];
    out.push({ fahrzeug: f, stopps, fahrer_ids: fahrer, befunde });
  }
  return out;
}

/** Summe der Meter entlang der Punktreihenfolge (Matrix[i][j] = Meter von i nach j). */
export function strecke(matrix: (number | null)[][] | null, reihenfolge: number[]): number | null {
  if (!matrix || reihenfolge.length < 2) return null;
  let sum = 0;
  for (let i = 0; i < reihenfolge.length - 1; i++) {
    const v = matrix[reihenfolge[i]]?.[reihenfolge[i + 1]];
    if (v == null) return null;
    sum += v;
  }
  return sum;
}

/** Maut-Schätzung in Euro; null, wenn kein Satz hinterlegt oder keine Strecke bekannt. */
export function mautSchaetzung(km: number | null, centProKm: number | null | undefined): number | null {
  if (km == null || centProKm == null || !(centProKm >= 0)) return null;
  return Math.round(km * centProKm) / 100;
}
