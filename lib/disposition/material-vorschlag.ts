// ============================================================
// SCAFFOLD OS – Disposition: Materialvorschlag für einen Einsatz (rein)
// Aufbau/Lieferung/Umbau: Bedarf aus der Aufmaß-Materialliste, abzüglich dem, was schon auf der Baustelle liegt oder
//   in der Disposition für diese Baustelle geplant ist.
// Abbau/Abholung: Was laut Baustellenbestand dort liegt, abzüglich bereits geplanter Rückführungen.
// Zuordnung zum Lagerartikel wie bei der Angebots-Annahme: Artikelnummer, sonst genau gleicher Name. Nichts wird geraten.
// ============================================================

import { baueLagerIndex, findeLagerartikel, einheitenPassen, type LagerArtikelKurz, type MaterialZeileKurz } from '@/lib/lager-zuordnung';
import type { MatZeile } from './material';

export interface VorschlagEingabe {
  art: string;
  materialList: (MaterialZeileKurz & { unit?: string })[];
  lager: LagerArtikelKurz[];
  /** Menge je Artikel, die laut Bestand auf der Baustelle liegt. */
  baustellenbestand: Record<string, number>;
  /** Bereits in der Disposition für diese Baustelle geplante Mengen (ohne stornierte). */
  geplantZur: Record<string, number>;
  geplantVon: Record<string, number>;
}
export interface Vorschlag { zeilen: (MatZeile & { name: string })[]; nichtGefunden: string[]; einheitAbweichend: string[] }

const BRINGEN = ['aufbau', 'lieferung', 'umbau'];
const HOLEN = ['abbau', 'abholung'];

export function schlageMaterialVor(e: VorschlagEingabe): Vorschlag {
  const out: Vorschlag = { zeilen: [], nichtGefunden: [], einheitAbweichend: [] };
  if (BRINGEN.includes(e.art)) {
    const index = baueLagerIndex(e.lager);
    const summe = new Map<string, { a: LagerArtikelKurz; menge: number }>();
    for (const z of e.materialList ?? []) {
      const menge = Math.ceil(Number(z.quantity) || 0);
      if (menge <= 0) continue;
      const { artikel } = findeLagerartikel(z, index);
      if (!artikel) { out.nichtGefunden.push(z.name); continue; }
      if (z.unit && artikel.unit && !einheitenPassen(z.unit, artikel.unit)) { out.einheitAbweichend.push(z.name); continue; }
      const alt = summe.get(artikel.id);
      summe.set(artikel.id, { a: artikel, menge: (alt?.menge ?? 0) + menge });
    }
    for (const [id, { a, menge }] of summe) {
      const rest = menge - (e.baustellenbestand[id] ?? 0) - (e.geplantZur[id] ?? 0);
      if (rest > 0) out.zeilen.push({ inventory_id: id, name: a.name, menge: rest, richtung: 'zur_baustelle' });
    }
  } else if (HOLEN.includes(e.art)) {
    const namen = new Map(e.lager.map((a) => [a.id, a.name]));
    for (const [id, da] of Object.entries(e.baustellenbestand)) {
      const rest = Math.floor(da) - (e.geplantVon[id] ?? 0);
      if (rest > 0) out.zeilen.push({ inventory_id: id, name: namen.get(id) ?? 'Artikel', menge: rest, richtung: 'von_baustelle' });
    }
  }
  return out;
}
