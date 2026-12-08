/* eslint-disable @typescript-eslint/no-explicit-any */
// ============================================================
// SCAFFOLD OS – Aufmaß: Eingabe der Materialberechnung aus den Schritt-Daten (reine Logik)
//
// Unverändert aus Schritt 6 herausgelöst, damit Schritt 6 und das Aufmaß-Cockpit dieselbe Eingabe bauen.
// ============================================================
import { dauerTage } from '@/lib/projektdauer';
import { systemAnzeigename } from '@/lib/calculations/geruest-systeme';
import { geruesttypZuScaffoldType } from '@/lib/calculations/scaffold-engine';
import { gewerkeVonStep1 } from '@/lib/aufmass-projekt-session';
import { balkoneFuerAbschnitt } from '@/lib/balkon';

export function mapDachform(d: string): string {
  const map: Record<string, string> = { Satteldach: 'satteldach', Flachdach: 'flachdach', Pultdach: 'pultdach', Walmdach: 'walmdach', Mansarddach: 'mansardendach', Zeltdach: 'satteldach' };
  return map[d] || 'flachdach';
}
export function mapFassade(f: string): string {
  const map: Record<string, string> = { Klinker: 'mauerwerk', WDVS: 'wdvs', Beton: 'beton', Naturstein: 'mauerwerk', Glas: 'glas', Holz: 'holz', Putz: 'mauerwerk', Denkmalschutz: 'denkmal' };
  return map[f] || 'mauerwerk';
}
export function mapHindernisse(step2: any): any[] {
  const list = step2.hindernisse || [];
  const map: Record<string, string> = { Erker: 'erker', Balkon: 'balkon', Wintergarten: 'sonstiges', Kamin: 'schornstein', Gaube: 'gaube', Markise: 'sonstiges' };
  const obstacles = list.map((h: string) => ({ type: map[h] || 'sonstiges', count: 1, notes: h }));
  if (step2.werbeanlagen) obstacles.push({ type: 'werbeanlage', count: 1, notes: 'Werbeanlage' });
  if (step2.garagen) obstacles.push({ type: 'sonstiges', count: 1, notes: 'Garage/Nebengebäude' });
  return obstacles;
}
// FIX (Bug-Report: "Gewerke wird auch nicht gespeichert"): Schritt 1
// speichert seit der Umstellung auf Mehrfachauswahl unter s1.gewerke
// (string[]) – hier wurde aber noch überall das alte, seit dieser
// Migration nie mehr befüllte Einzelfeld s1.gewerk gelesen (immer
// undefined). Dadurch zeigten Zusammenfassung und Angebots-PDF trotz
// Auswahl in Schritt 1 immer "–" bzw. rechneten mit dem Trade-Default
// "allgemein". Für die Anzeige werden jetzt alle ausgewählten Gewerke
// aufgelistet; für das strukturelle "trade"-Feld der Kalkulation wird
// – bei mehreren Gewerken – dasselbe Prioritäts-Mapping verwendet, das
// schon in Schritt 1 (getLastklasse) für die dortige Lastklassen-
// Einschätzung gilt, keine neue Regel.
export function mapGewerkeZuTrade(gewerke: string[]): string {
  const g = gewerke || [];
  if (g.includes('WDVS/Fassade') || g.includes('Putz')) return 'fassade';
  if (g.includes('Dach')) return 'dach';
  if (g.includes('Fenster')) return 'fenster';
  return 'allgemein';
}
// NEU: Gerüstsystem-Anzeige inkl. gemischter Systeme (unterschiedliche
// Hersteller je Abschnitt, siehe Schritt 3 "Gerüstsystem je Abschnitt").
// Liefert den Hauptsystem-Namen für Abschnitt 1 sowie – falls mindestens
// ein zusätzlicher Abschnitt bewusst ein abweichendes System gewählt hat
// (a.system gesetzt und ungleich Hauptsystem) – eine Aufschlüsselung je
// Abschnitt. Rein informativ: Material-/Feldlängen-Berechnung bleibt wie
// bisher an die Standard-Feldlänge in Schritt 3 gekoppelt.
export function mapGefahren(step4: any): string[] {
  const hazards: string[] = [];
  if (step4.hochspannung) hazards.push('hochspannung');
  if (step4.bahnstrecke) hazards.push('bahnstrecke');
  if (step4.oeffentlicher_weg) hazards.push('oeffentlicher_weg');
  if (step4.glasfassade) hazards.push('glasfassade');
  if (step4.denkmalschutz) hazards.push('denkmalschutz');
  if (step4.nachbargrundstueck) hazards.push('nachbargrundstueck');
  return hazards;
}
/** Eingabe der Materialberechnung (/api/ki-material) aus den Schritten 1 bis 4. Eine Quelle für Schritt 6 und das Cockpit. */
export function baueScaffoldInput(s1: any, s2: any, s3: any, s4: any) {
  // NEU: Brücken-Aufmaß – Spannweiten werden wie Abschnitte behandelt
  // (jede Spannweite = eine Sektion für die Mengenberechnung), aber mit
  // eigener Breite je Feld statt einer einzigen Gebäudebreite.
  if (s1.projektart === 'bruecke' && s2.bruecke) {
    const spannweiten = (s2.bruecke.spannweiten || []).filter((sp: any) => parseFloat(sp.spannweiteM) > 0)
    const hoehe = parseFloat(s2.bruecke.hoeheUeberGrundM) || 0
    const breite = parseFloat(spannweiten[0]?.breiteM) || parseFloat(s2.breite) || 2
    const sections = spannweiten.map((sp: any, i: number) => ({ bezeichnung: sp.bezeichnung || `Feld ${i + 1}`, lengthM: parseFloat(sp.spannweiteM), heightM: hoehe }))
    return {
      customer: s1.name || '', address: s1.adresse || '', trade: 'bruecke',
      projectDurationDays: dauerTage(s1) ?? 30, lengthM: sections.reduce((s: number, x: any) => s + x.lengthM, 0), heightM: hoehe,
      widthM: breite, eavesHeightM: hoehe, roofForm: 'kein' as const,
      roofOverhangM: 0, facadeType: 'putz' as const, obstacles: [],
      sections,
      scaffoldType: geruesttypZuScaffoldType(s3.geruesttyp), deckingType: (s3.belag || 'stahl').toLowerCase(),
      fieldLengthM: parseFloat(s3.feldlänge || s3.feldlange) || 2.07, groundType: (s3.untergrund || s3.boden || 'beton').toLowerCase(),
      manufacturer: systemAnzeigename(s3.system, s3.customSystem) || undefined,
      anchorType: (s4.anker || 'fassadenanker').toLowerCase(), groundCondition: (s4.untergrund || 'beton').toLowerCase(),
      hasSlope: false, hasLightShafts: false, hasBasement: false, needsLoadDistribution: s2.bruecke.untergrundArt === 'gewaesser' || s2.bruecke.untergrundArt === 'gelaende',
      environment: { hasPowerLines: false, hasVegetation: false, hasNeighborProperty: false, hasPublicTraffic: s2.bruecke.untergrundArt === 'strasse', needsNoParkingZone: s2.bruecke.verkehrEinschraenkungNoetig, needsSpecialUse: s2.bruecke.verkehrEinschraenkungNoetig, hasStorageArea: false, hasTruckAccess: false, needsCrane: false, needsProtectionRoof: false, needsSafetyNet: s2.bruecke.untergrundArt === 'strasse' || s2.bruecke.untergrundArt === 'schiene' || s2.bruecke.untergrundArt === 'gewaesser' },
      windZone: (parseInt(s4.windzone) as 1 | 2 | 3 | 4) || 2, hazards: s2.bruecke.untergrundArt === 'strasse' ? ['oeffentlicher_weg'] : s2.bruecke.untergrundArt === 'schiene' ? ['bahnstrecke'] : [], additionalNotes: s4.zusaetzliche_hinweise || '',
      bruecke: { aufhaengung: s2.bruecke.aufhaengung, untergrundArt: s2.bruecke.untergrundArt, verkehrEinschraenkungNoetig: s2.bruecke.verkehrEinschraenkungNoetig },
    }
  }
  // NEU: Mehrere Abschnitte (unterschiedliche Höhen/ums Eck) aus Schritt 2,
  // falls vorhanden. Abschnitt 1 = die Haupt-Länge/Höhe oben im Formular.
  const zusatzAbschnitte = Array.isArray(s2.abschnitte) ? s2.abschnitte : [];
  const rohZusatz: { bezeichnung?: string; laenge?: string; hoehe?: string; geruesttyp?: string }[] = zusatzAbschnitte;
  const gueltigeZusatzAbschnitte = rohZusatz
    .map((a, originalIndex) => ({ a, originalIndex }))
    .filter(({ a }) => parseFloat(a.laenge ?? '') > 0 && parseFloat(a.hoehe ?? '') > 0)
    .map(({ a, originalIndex }, i: number) => {
      const balkone = balkoneFuerAbschnitt(s2.balkone, originalIndex + 1);
      return { bezeichnung: a.bezeichnung || `Abschnitt ${i + 2}`, lengthM: parseFloat(a.laenge ?? ''), heightM: parseFloat(a.hoehe ?? ''), scaffoldType: a.geruesttyp ? geruesttypZuScaffoldType(a.geruesttyp) : undefined, ...(balkone.length > 0 ? { balkone } : {}) };
    });
  // Balkone an der Hauptfassade (Abschnitt 1): erzwingen "sections", auch ohne weitere Abschnitte.
  const hauptBalkone = balkoneFuerAbschnitt(s2.balkone, 0);
  const hauptLaenge = parseFloat(s2.laenge) || 0;
  const hauptHoehe = parseFloat(s2.hoehe) || 0;
  const sections = gueltigeZusatzAbschnitte.length > 0 || (hauptBalkone.length > 0 && hauptLaenge > 0 && hauptHoehe > 0)
    ? [{ bezeichnung: gueltigeZusatzAbschnitte.length > 0 ? 'Abschnitt 1' : 'Fassade', lengthM: hauptLaenge, heightM: hauptHoehe, ...(hauptBalkone.length > 0 ? { balkone: hauptBalkone } : {}) }, ...gueltigeZusatzAbschnitte]
    : undefined;

  return {
    customer: s1.name || '', address: s1.adresse || '', trade: mapGewerkeZuTrade(gewerkeVonStep1(s1)),
    projectDurationDays: dauerTage(s1) ?? 30, lengthM: parseFloat(s2.laenge) || 0, heightM: parseFloat(s2.hoehe) || 0,
    widthM: parseFloat(s2.breite) || 0, eavesHeightM: parseFloat(s2.traufhoehe) || 0, roofForm: mapDachform(s2.dachform),
    roofOverhangM: parseFloat(s2.dachueberstand) || 0, facadeType: mapFassade(s2.fassade), obstacles: mapHindernisse(s2),
    sections,
    scaffoldType: geruesttypZuScaffoldType(s3.geruesttyp), deckingType: (s3.belag || 'stahl').toLowerCase(),
    fieldLengthM: parseFloat(s3.feldlänge || s3.feldlange) || 2.07, groundType: (s3.untergrund || s3.boden || 'beton').toLowerCase(),
    manufacturer: systemAnzeigename(s3.system, s3.customSystem) || undefined,
    anchorType: (s4.anker || 'fassadenanker').toLowerCase(), groundCondition: (s4.untergrund || 'beton').toLowerCase(),
    hasSlope: s4.gefaelle || false, hasLightShafts: s4.lichtschaechte || false, hasBasement: s4.keller || false,
    needsLoadDistribution: s4.lastverteilplatten || false,
    // Phase 88: falscher Key behoben - Schritt 4 speichert 'kranErforderlich'
    // (Hinweis bewusst in eigener Zeile: ein Zeilenkommentar mitten in
    // dem Object-Literal würde den Rest der Zeile auskommentieren).
    environment: { hasPowerLines: s4.freileitungen || false, hasVegetation: s4.vegetation || false, hasNeighborProperty: s4.nachbargrundstueck || false, hasPublicTraffic: s2.durchfahrt || false, needsNoParkingZone: s4.halteverbotszone || false, needsSpecialUse: s4.sondernutzung || false, hasStorageArea: s4.lagerflaeche || false, hasTruckAccess: s4.lkw_zufahrt || false, needsCrane: s4.kranErforderlich || false, needsProtectionRoof: s4.schutzdach || false, needsSafetyNet: s4.fangnetz || false },
    windZone: (parseInt(s4.windzone) as 1|2|3|4) || 1, hazards: mapGefahren(s4), additionalNotes: s4.zusaetzliche_hinweise || '',
  };
}

/**
 * Fingerabdruck der Rechen-Eingabe: alles, was die Materialberechnung beeinflusst (ohne Kunde, Adresse und freie Hinweise).
 * Wird mit dem Ergebnis gespeichert (kiResult.eingabeStand), damit später erkennbar ist, ob sich seither Maße oder Angaben geändert haben.
 */
export function eingabeFingerabdruck(eingabe: Record<string, any>): string {
  const { customer: _k, address: _a, additionalNotes: _n, ...rest } = eingabe;
  void _k; void _a; void _n;
  return JSON.stringify(rest);
}

/**
 * Ist die gespeicherte Berechnung älter als die aktuellen Angaben?
 *   true  = Angaben wurden seit der Berechnung geändert
 *   false = Berechnung passt zu den Angaben
 *   null  = nicht feststellbar (noch keine Berechnung oder eine ältere ohne gespeicherten Stand)
 */
export function kalkulationVeraltet(data: unknown): boolean | null {
  const d = (data && typeof data === 'object' ? data : {}) as Record<string, any>;
  const stand = d.kiResult && typeof d.kiResult === 'object' ? d.kiResult.eingabeStand : undefined;
  if (typeof stand !== 'string' || !stand) return null;
  try { return stand !== eingabeFingerabdruck(baueScaffoldInput(d.step1 ?? {}, d.step2 ?? {}, d.step3 ?? {}, d.step4 ?? {})); } catch { return null; }
}
