// ============================================================
// lib/calculations/scaffold-engine.ts
// SCAFFOLD OS – KI-Materialberechnungs-Engine
// ============================================================
// Eingabe: ScaffoldInput (Aufmaß-Daten)
// Ausgabe: KIAnalysis (Materialliste + Kosten + Risiko)
// ============================================================

import { balkonWirkung } from '../balkon';
import { lueckeBeiGleichenFeldern, LUECKE_KONSOLEN_JE_LAGE, LUECKE_ROHRE_JE_LAGE } from './feld-luecke';
import {
  ScaffoldBalkon,
  ScaffoldInput,
  MaterialItem,
  KIAnalysis,
  ScaffoldType,
} from '@/types/scaffold';

// --- ARTIKEL-DATENBANK ---
// Später kann dies aus Supabase inventory-Tabelle kommen.
// Aktuell statisch, aber zentral verwaltet.

const ARTICLE_DB: Record<
  string,
  Omit<MaterialItem, 'quantity' | 'totalPrice'>
> = {
  'RA-001': {
    articleNumber: 'RA-001',
    name: 'Rahmen 0,73 m',
    category: 'Rahmen',
    unit: 'Stk',
    unitPrice: 45.0,
    weightKg: 12.5,
    riskLevel: 'low',
    aiRecommendation: 'Standard-Rahmen für Feldlänge 2,07 m',
  },
  'RA-002': {
    articleNumber: 'RA-002',
    name: 'Rahmen 1,09 m',
    category: 'Rahmen',
    unit: 'Stk',
    unitPrice: 52.0,
    weightKg: 15.2,
    riskLevel: 'low',
    aiRecommendation: 'Für breitere Felder oder Hindernisumgehung',
  },
  'RA-003': {
    articleNumber: 'RA-003',
    name: 'Rahmen 1,40 m',
    category: 'Rahmen',
    unit: 'Stk',
    unitPrice: 58.0,
    weightKg: 18.0,
    riskLevel: 'low',
    aiRecommendation: 'Für große Feldlängen oder breite Durchgänge',
  },
  'AB-001': {
    articleNumber: 'AB-001',
    name: 'Arbeitsbühne Stahl 2,07 m',
    category: 'Belag',
    unit: 'Stk',
    unitPrice: 85.0,
    weightKg: 22.0,
    riskLevel: 'low',
    aiRecommendation: 'Standard-Arbeitsbühne',
  },
  'AB-002': {
    articleNumber: 'AB-002',
    name: 'Arbeitsbühne Stahl 2,50 m',
    category: 'Belag',
    unit: 'Stk',
    unitPrice: 98.0,
    weightKg: 26.0,
    riskLevel: 'low',
    aiRecommendation: 'Für 2,50 m Feldlänge',
  },
  'AB-003': {
    articleNumber: 'AB-003',
    name: 'Arbeitsbühne Stahl 3,00 m',
    category: 'Belag',
    unit: 'Stk',
    unitPrice: 112.0,
    weightKg: 31.0,
    riskLevel: 'low',
    aiRecommendation: 'Für 3,00 m Feldlänge',
  },
  'DI-001': {
    articleNumber: 'DI-001',
    name: 'Diagonale 2,07 m',
    category: 'Diagonalen',
    unit: 'Stk',
    unitPrice: 28.0,
    weightKg: 8.5,
    riskLevel: 'low',
    aiRecommendation: 'Stabilisierung je Feld',
  },
  'DI-002': {
    articleNumber: 'DI-002',
    name: 'Diagonale 2,50 m',
    category: 'Diagonalen',
    unit: 'Stk',
    unitPrice: 32.0,
    weightKg: 9.8,
    riskLevel: 'low',
    aiRecommendation: 'Stabilisierung für 2,50 m Felder',
  },
  'DI-003': {
    articleNumber: 'DI-003',
    name: 'Diagonale 3,00 m',
    category: 'Diagonalen',
    unit: 'Stk',
    unitPrice: 36.0,
    weightKg: 11.2,
    riskLevel: 'low',
    aiRecommendation: 'Stabilisierung für 3,00 m Felder',
  },
  'GE-001': {
    articleNumber: 'GE-001',
    name: 'Geländer 2,07 m',
    category: 'Geländer',
    unit: 'Stk',
    unitPrice: 35.0,
    weightKg: 7.2,
    riskLevel: 'low',
    aiRecommendation: 'Brüstungsgeländer je Ebene',
  },
  'GE-002': {
    articleNumber: 'GE-002',
    name: 'Geländer 2,50 m',
    category: 'Geländer',
    unit: 'Stk',
    unitPrice: 40.0,
    weightKg: 8.5,
    riskLevel: 'low',
    aiRecommendation: 'Brüstungsgeländer für 2,50 m Felder',
  },
  'GE-003': {
    articleNumber: 'GE-003',
    name: 'Geländer 3,00 m',
    category: 'Geländer',
    unit: 'Stk',
    unitPrice: 45.0,
    weightKg: 9.8,
    riskLevel: 'low',
    aiRecommendation: 'Brüstungsgeländer für 3,00 m Felder',
  },
  'KU-001': {
    articleNumber: 'KU-001',
    name: 'Kupplung Dreh',
    category: 'Kupplungen',
    unit: 'Stk',
    unitPrice: 4.5,
    weightKg: 0.8,
    riskLevel: 'low',
    aiRecommendation: 'Verbindung von Rahmen und Diagonalen',
  },
  'KU-002': {
    articleNumber: 'KU-002',
    name: 'Kupplung Fest',
    category: 'Kupplungen',
    unit: 'Stk',
    unitPrice: 3.8,
    weightKg: 0.7,
    riskLevel: 'low',
    aiRecommendation: 'Festverbindung',
  },
  'FP-001': {
    articleNumber: 'FP-001',
    name: 'Fußplatte verstellbar',
    category: 'Fundamente',
    unit: 'Stk',
    unitPrice: 18.0,
    weightKg: 5.5,
    riskLevel: 'low',
    aiRecommendation: 'Grundplatte je Standfuß',
  },
  'GR-001': {
    articleNumber: 'GR-001',
    name: 'Gerüstrohr (Lückenschluss), Preis und Gewicht eintragen',
    category: 'Rohre',
    unit: 'm',
    unitPrice: 0,
    weightKg: 0,
    riskLevel: 'medium',
    aiRecommendation: 'Schließt die Restlücke an der Ecke zusammen mit Konsolen; Ausführung nach Aufbau- und Verwendungsanleitung prüfen',
  },
  'KO-001': {
    articleNumber: 'KO-001',
    name: 'Konsole 0,73 m',
    category: 'Konsolen',
    unit: 'Stk',
    unitPrice: 32.0,
    weightKg: 9.0,
    riskLevel: 'medium',
    aiRecommendation: 'Für Überstände und Dacharbeiten',
  },
  'BB-001': {
    articleNumber: 'BB-001',
    name: 'Bordbrett 2,07 m',
    category: 'Bordbretter',
    unit: 'Stk',
    unitPrice: 22.0,
    weightKg: 6.5,
    riskLevel: 'low',
    aiRecommendation: 'Seitenschutz / Absturzsicherung',
  },
  'AN-001': {
    articleNumber: 'AN-001',
    name: 'Fassadenanker Standard',
    category: 'Anker',
    unit: 'Stk',
    unitPrice: 15.0,
    weightKg: 2.5,
    riskLevel: 'low',
    aiRecommendation: 'Standard-Fassadenanker',
  },
  'AN-002': {
    articleNumber: 'AN-002',
    name: 'Düsenanker WDVS',
    category: 'Anker',
    unit: 'Stk',
    unitPrice: 28.0,
    weightKg: 3.2,
    riskLevel: 'medium',
    aiRecommendation: 'Für WDVS-Fassaden – kein Wärmebrückenrisiko',
  },
  'AN-003': {
    articleNumber: 'AN-003',
    name: 'Dachanker',
    category: 'Anker',
    unit: 'Stk',
    unitPrice: 35.0,
    weightKg: 4.0,
    riskLevel: 'medium',
    aiRecommendation: 'Für Dachbefestigung',
  },
  'AN-004': {
    articleNumber: 'AN-004',
    name: 'Gewichtsanker',
    category: 'Anker',
    unit: 'Stk',
    unitPrice: 85.0,
    weightKg: 25.0,
    riskLevel: 'high',
    aiRecommendation: 'Nur wenn keine Fassadenbefestigung möglich',
  },
  'LV-001': {
    articleNumber: 'LV-001',
    name: 'Lastverteilplatte',
    category: 'Fundamente',
    unit: 'Stk',
    unitPrice: 45.0,
    weightKg: 18.0,
    riskLevel: 'medium',
    aiRecommendation: 'Bei weichem Untergrund oder hohen Lasten',
  },
  'SP-001': {
    articleNumber: 'SP-001',
    name: 'Spindeltreppe',
    category: 'Treppen',
    unit: 'Stk',
    unitPrice: 450.0,
    weightKg: 85.0,
    riskLevel: 'medium',
    aiRecommendation: 'Zugang je 3–4 Ebenen',
  },
  'SS-001': {
    articleNumber: 'SS-001',
    name: 'Seitenschutznetz 2,07 m',
    category: 'Sicherheit',
    unit: 'm²',
    unitPrice: 3.5,
    weightKg: 0.4,
    riskLevel: 'low',
    aiRecommendation: 'Wind- und Absturzsicherung',
  },
  'SD-001': {
    articleNumber: 'SD-001',
    name: 'Schutzdach',
    category: 'Sicherheit',
    unit: 'Stk',
    unitPrice: 850.0,
    weightKg: 120.0,
    riskLevel: 'high',
    aiRecommendation: 'Bei öffentlichem Verkehrsraum oder Bahnstrecke',
  },
  'FN-001': {
    articleNumber: 'FN-001',
    name: 'Fangnetz',
    category: 'Sicherheit',
    unit: 'm²',
    unitPrice: 4.2,
    weightKg: 0.5,
    riskLevel: 'medium',
    aiRecommendation: 'Unterhalb von Brüstungen',
  },
};

// --- HILFSFUNKTIONEN ---

function getFrameHeight(scaffoldType: ScaffoldType): number {
  switch (scaffoldType) {
    case 'rahmen':
      return 2.0;
    case 'modul':
      return 1.5;
    case 'fahrbar':
      return 1.8;
    case 'hang':
      return 2.0;
    case 'spezial':
      return 2.0;
    default:
      return 2.0;
  }
}

// NEU: Übersetzt die in Schritt 3 wählbare Gerüst-ZWECK-Auswahl
// (Fassade/Fahr/Trag/Dach/Raum/Hänge) in den internen System-Typ
// (rahmen/modul/fahrbar/hang/spezial), den getFrameHeight() erwartet.
// BUGFIX: Vorher wurde der Zweck-Wert direkt (nur klein geschrieben)
// als System-Typ übergeben – da die Wortlisten nicht übereinstimmen
// ('fassade' ≠ 'rahmen', 'fahr' ≠ 'fahrbar', 'haenge' ≠ 'hang'), landete
// JEDE Auswahl im "sonst"-Fall von getFrameHeight() und hatte dadurch nie
// eine Auswirkung auf die Lagen-Berechnung.
export function geruesttypZuScaffoldType(geruesttyp: string | undefined): ScaffoldType {
  switch ((geruesttyp || '').toLowerCase()) {
    case 'fahr':
      return 'fahrbar';
    case 'haenge':
      return 'hang';
    // Fassade/Trag/Dach/Raum nutzen alle das übliche Rahmensystem – es
    // gibt für diese Zwecke keinen eigenen Systemtyp in der Kalkulation.
    case 'fassade':
    case 'trag':
    case 'dach':
    case 'raum':
    // Arbeits-/Schutzgerüst laufen über das normale Rahmensystem.
    case 'arbeit':
    case 'schutz':
    // ACHTUNG: Einhausung und Wetterschutzdach haben KEINE eigene Berechnung
    // (Plane, Binder, Dachfläche fehlen). Sie werden hier nur als Rahmen-
    // gerüst gerechnet – im Angebot (Schritt 6) deshalb Festpreis/m² nutzen.
    case 'einhausung':
    case 'wetterschutz':
    default:
      return 'rahmen';
  }
}

function determineScaffoldClass(input: ScaffoldInput): string {
  const { heightM, trade, windZone, facadeType } = input;
  let loadClass = 2;

  if (trade === 'werbeanlage' || trade === 'kamin') loadClass = 3;
  if (heightM > 24) loadClass = 4;
  if (heightM > 40) loadClass = 5;
  if (windZone >= 3 && heightM > 15) loadClass = 4;
  if (facadeType === 'glas') loadClass = 5;

  return `Gerüstklasse ${loadClass} (${
    loadClass === 2
      ? '200'
      : loadClass === 3
      ? '300'
      : loadClass === 4
      ? '400'
      : '500'
  } kg/m²)`;
}

function determineAnchorType(input: ScaffoldInput): {
  type: string;
  article: string;
  count: number;
  reason: string;
} {
  const { facadeType, anchorType, heightM, windZone } = input;
  let article = 'AN-001';
  let reason = 'Standard-Fassadenanker ausreichend';

  if (facadeType === 'wdvs') {
    article = 'AN-002';
    reason = 'WDVS erkannt: Düsenanker erforderlich (kein Wärmebrückenrisiko)';
  } else if (facadeType === 'glas') {
    article = 'AN-004';
    reason = 'Glasfassade: Gewichtsanker erforderlich – keine Bohrungen in Fassade';
  } else if (anchorType === 'dachanker') {
    article = 'AN-003';
    reason = 'Dachanker gewählt – Dachbefestigung';
  } else if (heightM > 20 || windZone >= 3) {
    article = 'AN-002';
    reason = 'Höhe > 20m oder Windzone 3/4: Verstärkte Anker erforderlich';
  }

  const fields = Math.ceil(input.lengthM / input.fieldLengthM);
  const levels = Math.ceil(input.heightM / getFrameHeight(input.scaffoldType));
  const count = Math.max(4, Math.ceil((fields * levels) / 3));

  return {
    type:
      article === 'AN-001'
        ? 'Fassadenanker'
        : article === 'AN-002'
        ? 'Düsenanker'
        : article === 'AN-003'
        ? 'Dachanker'
        : 'Gewichtsanker',
    article,
    count,
    reason,
  };
}

// --- HAUPTBERECHNUNG ---

// Kalkulations-Grundlagen – kommen aus den Firmeneinstellungen
// (company_settings.calc_*). Alles optional: Ohne Einstellung gelten
// die bisherigen Standardwerte (Rückwärtskompatibel).
export interface CostSettings {
  hourlyRate?: number;    // Stundensatz €/h (Standard 65)
  hoursPerSqm?: number;   // Montagestunden pro m² (Standard 2,0)
  transportPerKg?: number;// Transport €/kg (Standard 0,80)
  transportMin?: number;  // Transport-Mindestpauschale € (Standard 250)
  tripFlat?: number;      // Fahrtkosten-Pauschale € pro Baustelle (Standard 0 = aus)
  permitLow?: number;     // Genehmigung bis 12 m (Standard 250)
  permitHigh?: number;    // Genehmigung über 12 m (Standard 450)
  craneDay?: number;      // Kran-Tagessatz (Standard 850)
}

/**
 * Welcher Artikel passt zur Feldlänge? Stufen wie bisher: ab 2,5 m die zweite,
 * ab 3,0 m die dritte Größe (Rahmen RA, Bühne AB, Diagonale DI, Geländer GE).
 */
export function artikelFuerFeldlaenge(praefix: 'RA' | 'AB' | 'DI' | 'GE', feldlaengeM: number): string {
  if (feldlaengeM >= 3.0) return `${praefix}-003`;
  if (feldlaengeM >= 2.5) return `${praefix}-002`;
  return `${praefix}-001`;
}

export function calculateScaffoldMaterial(
  input: ScaffoldInput,
  articlePrices?: Record<string, Omit<MaterialItem, 'quantity' | 'totalPrice'>>,
  costs?: CostSettings
): KIAnalysis {
  const warnings: string[] = [];
  const tips: string[] = [];

  // 1. BASIS-GEOMETRIE
  // NEU: Mehrere Abschnitte (unterschiedliche Höhen/ums Eck) möglich.
  // Ohne "sections" läuft exakt die bisherige Ein-Abschnitt-Rechnung
  // (rückwärtskompatibel, keine Änderung am Ergebnis für bestehende
  // Projekte).
  const abschnitte = input.sections && input.sections.length > 0
    ? input.sections
    : [{ lengthM: input.lengthM, heightM: input.heightM, fieldLengthM: input.fieldLengthM, roofOverhangM: input.roofOverhangM, bezeichnung: 'Gerüst' }];

  // Größte Höhe über alle Abschnitte – maßgeblich für Lastklasse,
  // Risiko-Einstufung, Genehmigungsgrenze (12 m) und Anker-Typ, da die
  // strengste Anforderung des höchsten Punkts für das ganze Gerüst gilt.
  const maxHeightM = Math.max(...abschnitte.map(a => a.heightM));
  const totalLengthM = abschnitte.reduce((s, a) => s + a.lengthM, 0);
  const klassifizierungsInput: ScaffoldInput = { ...input, heightM: maxHeightM, lengthM: totalLengthM };

  let levels = 0, fields = 0, scaffoldArea = 0;
  let totalFrames = 0, totalDecks = 0, totalDiagonals = 0, totalRailings = 0;
  let totalCouplings = 0, totalFootPlates = 0, totalConsoles = 0, totalBoards = 0;
  let sideProtectionArea = 0, safetyNetArea = 0;
  // Mengen je Artikel: jeder Abschnitt wird mit dem zu SEINER Feldlänge passenden
  // Artikel gezählt (früher galt für alle Abschnitte der größte – siehe
  // artikelFuerFeldlaenge). Bei einer einheitlichen Feldlänge ergibt sich wie bisher
  // genau eine Zeile je Bauteil.
  const rahmenMengen = new Map<string, number>(), deckMengen = new Map<string, number>();
  const diagonalMengen = new Map<string, number>(), gelaenderMengen = new Map<string, number>();
  const zaehle = (m: Map<string, number>, key: string, menge: number) => m.set(key, (m.get(key) ?? 0) + menge);
  const sectionBreakdown: { bezeichnung: string; areaM2: number; fields: number; levels: number }[] = [];
  let balkonKonsolen = 0;
  let lueckenKonsolen = 0, lueckenRohrM = 0;
  const lueckenHinweise: string[] = [];
  const balkonHinweise: string[] = [];

  for (const a of abschnitte) {
    const fl = a.fieldLengthM || input.fieldLengthM;
    // NEU: eigener Gerüsttyp je Abschnitt möglich (z.B. Fassadengerüst +
    // Dachgerüst im selben Aufmaß) – bestimmt hier die Rahmenhöhe/Lagen-
    // Anzahl DIESES Abschnitts. Ohne Angabe gilt weiterhin der globale Typ.
    const aFrameHeight = getFrameHeight(a.scaffoldType || input.scaffoldType);
    const aLevels = Math.ceil(a.heightM / aFrameHeight);
    // Balkone: ausgesparte Balkone nehmen Länge weg (dort steht kein Feld),
    // durchlaufende brauchen zusätzliche Konsolen (Näherung, siehe lib/balkon.ts).
    const balkone = (a as { balkone?: ScaffoldBalkon[] }).balkone;
    const bw = balkonWirkung(a.lengthM, fl, balkone);
    const luecke = lueckeBeiGleichenFeldern(bw.laengeGeruestM, fl);
    const aFields = luecke ? luecke.felder : Math.ceil(bw.laengeGeruestM / fl);
    if (luecke) {
      lueckenKonsolen += LUECKE_KONSOLEN_JE_LAGE * aLevels;
      lueckenRohrM += LUECKE_ROHRE_JE_LAGE * luecke.lueckeM * aLevels;
      lueckenHinweise.push(`${a.bezeichnung || 'Abschnitt'}: ${aFields} Felder à ${fl.toLocaleString('de-DE')} m, Lücke ${luecke.lueckeM.toLocaleString('de-DE')} m an der Ecke`);
    }
    const aArea = bw.laengeGeruestM * a.heightM;
    if (bw.konsolenProLage > 0) balkonKonsolen += bw.konsolenProLage * aLevels;
    if (bw.anzahlAusgespart + bw.anzahlDurchlaufend > 0) {
      const name = a.bezeichnung || 'Abschnitt';
      const teile: string[] = [];
      if (bw.anzahlAusgespart > 0) teile.push(`${bw.anzahlAusgespart} ausgespart (−${bw.ausgespartM.toLocaleString('de-DE')} m Gerüstlänge)`);
      if (bw.anzahlDurchlaufend > 0) teile.push(`${bw.anzahlDurchlaufend} durchlaufend${bw.konsolenProLage > 0 ? ` (+${bw.konsolenProLage * aLevels} Konsolen)` : ''}`);
      balkonHinweise.push(`${name}: Balkone ${teile.join(', ')}`);
    }
    levels = Math.max(levels, aLevels); // für Anzeige: höchster Abschnitt
    fields += aFields;
    scaffoldArea += aArea;
    sectionBreakdown.push({ bezeichnung: a.bezeichnung || 'Abschnitt', areaM2: Math.round(aArea * 100) / 100, fields: aFields, levels: aLevels });

    // 2. RAHMEN
    totalFrames += aFields * aLevels * 2;
    zaehle(rahmenMengen, artikelFuerFeldlaenge('RA', fl), aFields * aLevels * 2);

    // 3. ARBEITSBÜHNEN
    totalDecks += aFields * aLevels;
    zaehle(deckMengen, artikelFuerFeldlaenge('AB', fl), aFields * aLevels);

    // 4. DIAGONALEN
    totalDiagonals += aFields * aLevels * 2;
    zaehle(diagonalMengen, artikelFuerFeldlaenge('DI', fl), aFields * aLevels * 2);

    // 5. GELÄNDER
    totalRailings += aFields * aLevels * 2;
    zaehle(gelaenderMengen, artikelFuerFeldlaenge('GE', fl), aFields * aLevels * 2);

    // 6. KUPPLUNGEN
    totalCouplings += aFields * aLevels * 4;

    // 8. KONSOLEN
    const roofOverhang = a.roofOverhangM ?? input.roofOverhangM;
    if (roofOverhang > 0.3) {
      totalConsoles += Math.ceil(aFields * (roofOverhang / 0.73));
    }

    // 9. BORDBRETTER
    totalBoards += aFields * aLevels;

    // 13. SEITENSCHUTZ
    sideProtectionArea += aArea;
  }
  // 7. FUßPLATTEN – bei Hängegerüst entfällt die Bodenständerung
  const istHaengend = input.bruecke?.aufhaengung === 'haengend';
  totalFootPlates = istHaengend ? 0 : totalFrames;
  const dachKonsolen = totalConsoles;
  totalConsoles += balkonKonsolen;
  totalConsoles += lueckenKonsolen;
  if (lueckenHinweise.length > 0) {
    warnings.push(`Lücke an der Ecke – ${lueckenHinweise.join('; ')}. Die Lücke wird mit Konsolen und Rohren geschlossen (Annahme: je Lage ${LUECKE_KONSOLEN_JE_LAGE} Konsole und ${LUECKE_ROHRE_JE_LAGE} Rohre in Lückenlänge, ${lueckenKonsolen} Konsole(n), ${Math.round(lueckenRohrM * 100) / 100} m Rohr; Preis und Gewicht des Rohrs bitte eintragen). Ausführung nach Aufbau- und Verwendungsanleitung des Systems prüfen, bei Bedarf Statik.`);
  }
  if (balkonHinweise.length > 0) {
    warnings.push(`Balkone berücksichtigt – ${balkonHinweise.join('; ')}. Konsolen-Anzahl ist eine Näherung (Annahme: Balkon über die ganze Abschnittshöhe) – bitte mit der Aufbau- und Verwendungsanleitung des Systems prüfen.`);
  }
  if (dachKonsolen > 0) {
    warnings.push(`Dachüberstand erkannt – Konsolen erforderlich (${dachKonsolen} Stk. über alle Abschnitte)`);
  }
  if (abschnitte.length > 1) {
    tips.push(`${abschnitte.length} Abschnitte erfasst (unterschiedliche Höhen/ums Eck) – Gesamtfläche ${Math.round(scaffoldArea)} m².`);
  }
  if (input.bruecke) {
    if (istHaengend) {
      warnings.push('Hängegerüst: Keine Fußplatten kalkuliert. Die Aufhängepunkte am Bauwerk und die zulässigen Lasten sind statisch NICHT durch diese Kalkulation abgedeckt – eigener Tragwerksnachweis durch einen Fachplaner/Prüfingenieur erforderlich.')
    } else {
      warnings.push('Traggerüst: Gründung/Standsicherheit auf dem Untergrund unter der Brücke (ggf. Gewässer/Gelände) separat statisch prüfen.')
    }
    if (input.bruecke.untergrundArt === 'strasse') warnings.push('Gerüst über Straßenverkehr: Auffangkonstruktion/Schutzabdeckung und verkehrsrechtliche Anordnung erforderlich.')
    if (input.bruecke.untergrundArt === 'schiene') warnings.push('Gerüst über Gleisanlage: Zustimmung des Eisenbahninfrastrukturunternehmens und Sicherungsposten (Sperrpause) erforderlich.')
    if (input.bruecke.untergrundArt === 'gewaesser') warnings.push('Gerüst über Gewässer: Wasserrechtliche Erlaubnis prüfen; Auftrieb/Kolkbildung bei Traggerüst-Gründung im Gewässer beachten.')
    if (input.bruecke.verkehrEinschraenkungNoetig) warnings.push('Verkehrseinschränkung für Auf-/Abbau angegeben: Verkehrsrechtliche Anordnung/Baustellenabsicherung rechtzeitig beantragen.')
  }

  // 10. ANKER (Anker-Typ richtet sich nach der höchsten Höhe im Gerüst)
  const anchorInfo = determineAnchorType(klassifizierungsInput);
  const totalAnchors = anchorInfo.count;
  if (input.facadeType === 'wdvs') {
    warnings.push(anchorInfo.reason);
    tips.push('WDVS-Fassade: Prüfen Sie Dämmstoff-Dicke vor Ankerwahl');
  }

  // 11. LASTVERTEILPLATTEN
  let totalLoadPlates = 0;
  if (
    input.needsLoadDistribution ||
    input.groundCondition === 'erdreich' ||
    input.groundCondition === 'kies'
  ) {
    totalLoadPlates = Math.ceil(totalFootPlates * 0.5);
    warnings.push('Weicher Untergrund – Lastverteilplatten empfohlen');
  }

  // 12. TREPPEN
  const totalStairs = Math.max(1, Math.ceil(levels / 3));

  // 14. SCHUTZDACH
  let protectionRoofCount = 0;
  if (
    input.environment.needsProtectionRoof ||
    input.hazards.includes('bahnstrecke') ||
    input.hazards.includes('oeffentlicher_weg')
  ) {
    protectionRoofCount = Math.max(1, Math.ceil(totalLengthM / 6));
    warnings.push(
      `Schutzdach erforderlich: ${
        input.hazards.includes('bahnstrecke')
          ? 'Bahnstrecke'
          : 'Öffentlicher Verkehrsraum'
      }`
    );
  }

  // 15. FANGNETZ
  if (input.environment.needsSafetyNet || maxHeightM > 12) {
    safetyNetArea = sideProtectionArea * 0.3;
    tips.push('Fangnetz empfohlen bei Höhe > 12m');
  }

  // --- MATERIAL-LISTE ZUSAMMENSTELLEN ---
  const materialList: MaterialItem[] = [];
  
  // ⭐ NEU: DB-Preise haben Vorrang vor Fallback
  const db = articlePrices || ARTICLE_DB;
  
  function addItem(articleKey: string, quantity: number) {
    const article = db[articleKey];   // ← GEÄNDERT: db statt ARTICLE_DB
    if (!article) return;
    materialList.push({
      ...article,
      quantity,
      totalPrice: Math.round(quantity * article.unitPrice * 100) / 100,
    });
  }

  for (const mengen of [rahmenMengen, deckMengen, diagonalMengen, gelaenderMengen]) {
    for (const [key, menge] of [...mengen.entries()].sort(([a], [b]) => a.localeCompare(b))) addItem(key, menge);
  }
  addItem('KU-001', totalCouplings);
  addItem('FP-001', totalFootPlates);
  if (totalConsoles > 0) addItem('KO-001', totalConsoles);
  addItem('BB-001', totalBoards);
  if (lueckenRohrM > 0) {
    // Das Rohr steht nicht in der Preisdatenbank: immer mit der Position aus der Standardliste (Preis 0, wird von Hand eingetragen)
    const rohr = db['GR-001'] ?? ARTICLE_DB['GR-001'];
    const menge = Math.round(lueckenRohrM * 100) / 100;
    materialList.push({ ...rohr, quantity: menge, totalPrice: Math.round(menge * rohr.unitPrice * 100) / 100 });
  }
  addItem(anchorInfo.article, totalAnchors);
  if (totalLoadPlates > 0) addItem('LV-001', totalLoadPlates);
  addItem('SP-001', totalStairs);
  addItem('SS-001', Math.ceil(sideProtectionArea));
  if (protectionRoofCount > 0) addItem('SD-001', protectionRoofCount);
  if (safetyNetArea > 0) addItem('FN-001', Math.ceil(safetyNetArea));

  // --- KOSTENBERECHNUNG ---
  const totalMaterialCost = materialList.reduce(
    (sum, item) => sum + item.totalPrice,
    0
  );
  const totalWeightKg = materialList.reduce(
    (sum, item) => sum + item.weightKg * item.quantity,
    0
  );

  // Lohn: Stunden/m² × Stundensatz – aus den Einstellungen, Standard 2,0 h/m² × 65 €/h
  const estimatedLaborHours = Math.ceil(scaffoldArea * (costs?.hoursPerSqm ?? 2.0));
  const laborCost = estimatedLaborHours * (costs?.hourlyRate ?? 65);

  // Transport: €/kg mit Mindestpauschale – aus den Einstellungen, Standard 0,80 €/kg mind. 250 €
  const transportCost = Math.max(
    costs?.transportMin ?? 250,
    Math.ceil(totalWeightKg * (costs?.transportPerKg ?? 0.8))
  );

  // Fahrtkosten-Pauschale (Sprit + Fuhrpark-Nutzung) – nur wenn in den Einstellungen gesetzt
  const tripCost = costs?.tripFlat && costs.tripFlat > 0 ? costs.tripFlat : 0;

  // Genehmigungen & Sonstiges – aus den Einstellungen (höchster Abschnitt maßgeblich)
  const permitCost = maxHeightM > 12 ? (costs?.permitHigh ?? 450) : (costs?.permitLow ?? 250);
  const craneCost = input.environment.needsCrane ? (costs?.craneDay ?? 850) : 0;

  const totalCost =
    totalMaterialCost + laborCost + transportCost + tripCost + permitCost + craneCost;

  // Preisempfehlung mit 25% Marge
  const suggestedPrice = Math.ceil(totalCost / 0.75);
  const margin = suggestedPrice - totalCost;
  const marginPercent = Math.round((margin / suggestedPrice) * 100);

  // RISIKO-AMPEL (höchster Abschnitt maßgeblich)
  let riskLevel: 'green' | 'yellow' | 'red' = 'green';
  if (
    maxHeightM > 24 ||
    input.windZone >= 3 ||
    input.hazards.includes('hochspannung') ||
    input.hazards.includes('bahnstrecke')
  ) {
    riskLevel = 'red';
  } else if (
    maxHeightM > 12 ||
    input.facadeType === 'wdvs' ||
    input.facadeType === 'glas' ||
    input.hazards.length > 0
  ) {
    riskLevel = 'yellow';
  }

  // Zusätzliche Warnungen
  if (maxHeightM > 24)
    warnings.push('Fassadenhöhe über 24m – Statik prüfen lassen!');
  if (input.windZone >= 3)
    warnings.push(
      `Windzone ${input.windZone} erkannt – erhöhte Anforderungen an Verankerung`
    );
  if (input.facadeType === 'glas')
    warnings.push('Glasfassade: Besondere Vorsichtsmaßnahmen erforderlich');
  if (input.hazards.includes('denkmalschutz'))
    warnings.push('Denkmalschutz: Genehmigungsverfahren einplanen');

  // Tipps
  if (input.obstacles.length > 0) {
    tips.push(
      `${input.obstacles.length} Hindernis(se) erkannt – Sonderkonstruktionen budgetieren`
    );
  }
  if (input.projectDurationDays > 90) {
    tips.push('Projektdauer > 90 Tage – Langzeitmiete prüfen');
  }

  return {
    materialList,
    totalMaterialCost: Math.round(totalMaterialCost * 100) / 100,
    totalWeightKg: Math.round(totalWeightKg * 100) / 100,
    estimatedLaborHours,
    laborCost: Math.round(laborCost * 100) / 100,
    transportCost: Math.round(transportCost * 100) / 100,
    tripCost: Math.round(tripCost * 100) / 100,
    totalCost: Math.round(totalCost * 100) / 100,
    suggestedPrice: Math.round(suggestedPrice * 100) / 100,
    margin: Math.round(margin * 100) / 100,
    marginPercent,
    riskLevel,
    warnings,
    tips,
    scaffoldClass: determineScaffoldClass(klassifizierungsInput),
    requiredAnchorCount: totalAnchors,
    requiredLoadDistributionPlates: totalLoadPlates,
    sectionBreakdown: abschnitte.length > 1 ? sectionBreakdown : undefined,
    totalAreaM2: Math.round(scaffoldArea * 100) / 100,
  };
}