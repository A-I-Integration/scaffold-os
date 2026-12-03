// ============================================================
// SCAFFOLD OS – Disposition: Material je Einsatz prüfen (rein, ohne Datenbank)
// Lager knapp, Rückführung größer als Baustellenbestand, Ladung zu schwer für das Fahrzeug.
// Alles Warnungen mit Ausnahme der sicher belegbaren Überladung (alle Gewichte bekannt) = Konflikt.
// Gebucht wird hier NICHTS: Lagerbewegungen bleiben im Lager-Modul.
// ============================================================

import type { Befund } from './konflikte';

export type Richtung = 'zur_baustelle' | 'von_baustelle' | 'umlagerung';
export interface MatZeile { inventory_id: string; menge: number; richtung: Richtung }
export interface Artikel { id: string; name: string; quantity: number; weight_kg?: number | null }

export interface MaterialPruefung {
  zeilen: MatZeile[];
  artikel: Artikel[];
  /** Menge je Artikel, die andere offene Einsätze bereits aus dem Lager fordern. */
  reserviert: Record<string, number>;
  /** Bestand der Baustelle (site_stock) je Artikel. */
  baustellenbestand: Record<string, number>;
  /** Summe der Nutzlast der eingeplanten Fahrzeuge; null = kein Fahrzeug oder keine Nutzlast hinterlegt. */
  nutzlastKg: number | null;
  hatFahrzeug: boolean;
}

const summe = (zeilen: MatZeile[], richtung?: Richtung) => {
  const m: Record<string, number> = {};
  for (const z of zeilen) if (!richtung || z.richtung === richtung) m[z.inventory_id] = (m[z.inventory_id] ?? 0) + z.menge;
  return m;
};

export function ladungsgewichtKg(zeilen: MatZeile[], artikel: Artikel[]): { kg: number; ohneGewicht: string[] } {
  const a = new Map(artikel.map((x) => [x.id, x]));
  let kg = 0; const ohne = new Set<string>();
  for (const z of zeilen) {
    const w = Number(a.get(z.inventory_id)?.weight_kg ?? 0);
    if (w > 0) kg += w * z.menge; else ohne.add(a.get(z.inventory_id)?.name ?? z.inventory_id);
  }
  return { kg: Math.round(kg * 10) / 10, ohneGewicht: [...ohne] };
}

export function pruefeMaterial(p: MaterialPruefung): Befund[] {
  const out: Befund[] = [];
  const a = new Map(p.artikel.map((x) => [x.id, x]));
  const name = (id: string) => a.get(id)?.name ?? id;

  for (const [id, menge] of Object.entries(summe(p.zeilen, 'zur_baustelle'))) {
    const frei = (a.get(id)?.quantity ?? 0) - (p.reserviert[id] ?? 0);
    if (menge > frei) out.push({ schwere: 'warnung', regel: 'lager_knapp', ressource: id, text: `${name(id)}: ${menge} geplant, im Lager frei ${Math.max(0, frei)}.` });
  }
  for (const [id, menge] of Object.entries(summe(p.zeilen, 'von_baustelle'))) {
    const da = p.baustellenbestand[id] ?? 0;
    if (menge > da) out.push({ schwere: 'warnung', regel: 'rueckfuehrung', ressource: id, text: `${name(id)}: ${menge} zurück geplant, laut Bestand liegen ${da} auf der Baustelle.` });
  }
  if (p.zeilen.length > 0) {
    const { kg, ohneGewicht } = ladungsgewichtKg(p.zeilen, p.artikel);
    if (!p.hatFahrzeug) out.push({ schwere: 'warnung', regel: 'kein_fahrzeug', text: 'Material ist geplant, aber kein Fahrzeug im Einsatz.' });
    if (ohneGewicht.length > 0) out.push({ schwere: 'warnung', regel: 'gewicht_fehlt', text: `Gewicht fehlt bei: ${ohneGewicht.join(', ')}. Die Ladung kann nicht sicher geprüft werden.` });
    if (p.nutzlastKg != null && kg > p.nutzlastKg)
      out.push({ schwere: ohneGewicht.length === 0 ? 'konflikt' : 'warnung', regel: 'nutzlast', text: `Ladung ${kg} kg übersteigt die Nutzlast von ${p.nutzlastKg} kg.` });
  }
  return out;
}

export const UEBERGAENGE: Record<Richtung, Record<string, string[]>> = {
  zur_baustelle: { geplant: ['verladen', 'storniert'], verladen: ['unterwegs', 'geplant', 'storniert'], unterwegs: ['geliefert'], geliefert: [], storniert: ['geplant'] },
  von_baustelle: { geplant: ['verladen', 'storniert'], verladen: ['unterwegs', 'geplant', 'storniert'], unterwegs: ['zurueck_bestaetigt'], zurueck_bestaetigt: [], storniert: ['geplant'] },
  umlagerung: { geplant: ['verladen', 'storniert'], verladen: ['unterwegs', 'geplant', 'storniert'], unterwegs: ['geliefert'], geliefert: [], storniert: ['geplant'] },
};
/** Rückbuchung (zurueck_bestaetigt) gibt es nur für Rückführungen und erst nach „unterwegs“. */
export const uebergangErlaubt = (richtung: Richtung, von: string, nach: string) => UEBERGAENGE[richtung]?.[von]?.includes(nach) ?? false;
