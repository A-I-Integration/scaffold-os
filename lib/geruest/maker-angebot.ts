// ============================================================
// SCAFFOLD OS – Gerüst-Maker: Angebotsgrundlage (Kalkulation) und Projektdaten
// Reine Logik. Rechenweg wie die feste Berechnung (scaffold-engine): Selbstkosten = Material + Lohn + Transport + Fahrt + Genehmigung,
// Preisempfehlung = Selbstkosten / 0,75 (25 % Marge), aufgerundet. Werte (Stundensatz, Transport, Genehmigung) aus den Firmeneinstellungen.
// Kran ist nicht enthalten. Das Ergebnis ist die Vorab-Kalkulation; vor Versand sieht die Nutzerin den Preis und kann ihn überschreiben.
// ============================================================

import type { BuildingParams } from '@/lib/calculations/cad-engine'
import { berechneCadKosten, type CadKostenEinstellungen } from '@/lib/calculations/cad-kosten'
import type { KIAnalysis, MaterialItem } from '@/types/scaffold'

export interface MakerKostenEinstellungen extends CadKostenEinstellungen {
  calc_permit_low?: number | string | null
  calc_permit_high?: number | string | null
}

const runden = (n: number) => Math.round(n * 100) / 100
const zahlMin0 = (v: unknown, standard: number) => { const n = Number(v); return v !== null && v !== undefined && v !== '' && Number.isFinite(n) && n >= 0 ? n : standard }

export interface MakerKalkulation {
  ergebnis: KIAnalysis & { building: BuildingParams; systemId: string }
  /** Genehmigungen & Sonstiges (in den Selbstkosten enthalten) */
  sonstiges: number
}

export function baueMakerKalkulation(a: {
  materials: MaterialItem[]
  flaecheM2: number
  aufbauStunden: number
  einstellungen?: MakerKostenEinstellungen | null
  building: BuildingParams
  systemId: string
  systemName: string
}): MakerKalkulation {
  const gewichtKg = a.materials.reduce((s, m) => s + m.weightKg * m.quantity, 0)
  const kosten = berechneCadKosten(a.aufbauStunden, gewichtKg, a.einstellungen)
  const material = runden(a.materials.reduce((s, m) => s + m.totalPrice, 0))
  const sonstiges = a.building.heightM > 12 ? zahlMin0(a.einstellungen?.calc_permit_high, 450) : zahlMin0(a.einstellungen?.calc_permit_low, 250)
  const totalCost = runden(material + kosten.laborCost + kosten.transportCost + kosten.tripCost + sonstiges)
  const suggestedPrice = Math.ceil(totalCost / 0.75)
  const margin = suggestedPrice - totalCost
  const warnings = [`Vorab-Kalkulation aus dem Gerüst-Maker (${a.systemName}, ${a.flaecheM2.toFixed(1)} m²). Preis = Selbstkosten mit 25 % Marge, ohne Kran und ohne Umsatzsteuer. Maße und Preis vor Versand prüfen.`]
  if (material <= 0) warnings.push('Für die Stückliste sind keine Materialpreise hinterlegt (Lager pflegen). Der Preis ist deshalb unvollständig.')
  return {
    sonstiges,
    ergebnis: {
      materialList: a.materials, totalMaterialCost: material, totalWeightKg: Math.round(gewichtKg), estimatedLaborHours: a.aufbauStunden,
      laborCost: kosten.laborCost, transportCost: kosten.transportCost, tripCost: kosten.tripCost,
      totalCost, suggestedPrice, margin, marginPercent: suggestedPrice > 0 ? Math.round((margin / suggestedPrice) * 100) : 0,
      riskLevel: 'green', warnings, tips: [], scaffoldClass: 'Gerüst-Maker', requiredAnchorCount: 0, requiredLoadDistributionPlates: 0,
      totalAreaM2: a.flaecheM2, building: a.building, systemId: a.systemId,
    },
  }
}

/** Daten für POST /api/projects (gleiche Form wie das CAD-Angebot: Schritt 6 und Kundenseite lesen sie). */
export function baueMakerProjektDaten(a: {
  kundenName: string; adresse: string; land: string
  building: BuildingParams; systemId: string; ergebnis: MakerKalkulation['ergebnis']
  preisModus: 'ki' | 'pauschale'; pauschale: string
}): Record<string, unknown> {
  const b = a.building
  return {
    step1: { name: a.kundenName, adresse: a.adresse, land: a.land || 'Deutschland', gewerke: ['allgemein'], dauer: '30' },
    step2: {
      laenge: String(b.lengthM || ''), breite: String(b.widthM || ''), hoehe: String(b.heightM || ''), traufhoehe: String(b.eavesHeightM || ''),
      dachform: 'Flachdach', fassade: 'Putz', hindernisse: [], abschnitte: [], dachueberstand: '0', durchfahrt: false,
    },
    step3: { geruesttyp: 'fassade', system: a.systemId, customSystem: '', feldlange: '2.5', belag: 'stahl', gelander: true, diagonale: true, fahrbar: false, boden: 'beton' },
    kiResult: a.ergebnis, angebotsStatus: 'erstellt',
    ...(a.preisModus === 'pauschale' && a.pauschale ? { preisModus: 'pauschale', pauschale: a.pauschale } : {}),
    quelle: 'geruest-maker',
  }
}
