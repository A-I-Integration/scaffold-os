// ============================================================
// lib/calculations/cad-engine.ts
// SCAFFOLD OS – CAD Geometrie-Engine v3
// Mehrseitige Gerüste, Eckverbindungen, echte Treppen
// ============================================================

import { GeruestSystem, findeSystem } from './geruest-systeme'
import { PASSFELD_UEBERSTAND_MAX_M, LUECKE_MAX_M } from './feld-luecke'
import { ausgleichTeile, ausgleichAchse, ausgleichHoeheM, type AusgleichTeil } from './abtreppung'
import { Terrain, type GelaendeProfil } from './gelaende'
import { MaterialItem } from '@/types/scaffold'
import { modellHash } from './modell-stand'
import { type UmrissPunkt, pruefeUmriss, normalisiereUmriss, umrissKanten, umrissEcken, geruestEckpunkt, umrissBox, zentriereUmriss, kantenHoehenNormalisiert } from './cad-umriss'
import { KONSOLE_BREITE_M, type CadBalkon } from '../balkon'
import { fassadenFlaechenAusGeschossen } from '../cad/fassaden-flaechen'
import { kantenHoehenAusGeschossen } from '../cad/kanten-hoehen-aus-geschossen'
import { dachModellAus, dachkanteAnWand, dachHoeheAn } from '../cad/dach-modell'
import { erzeugeFassadenAbschnitte } from '../cad/fassaden-abschnitte'

/** Länge der Podeste der Außentreppe an den Turmenden (m) – zugleich Breite des Durchgangs im Gerüstgeländer. */
export const TREPPEN_PODEST_M = 0.6

export interface SeitenProfilPunkt { posM: number; dachkanteM: number; gelaendeM?: number }

export interface BuildingSection {
  bezeichnung?: string
  laengeM: number
  hoeheM: number
  winkelGrad?: number // Abwinklung ggü. der Richtung des vorherigen Abschnitts (0 = geradeaus, 90 = rechtwinklige Ecke)
  // NEU: eigene Dachform je Abschnitt (z.B. Kirchenschiff Satteldach,
  // angebauter Turm eigene Form) – fehlt sie, gilt die globale Dachform
  // des Gebäudes (Rückwärtskompatibilität).
  roofForm?: 'flachdach' | 'satteldach' | 'walmdach' | 'pultdach' | 'mansardendach' | 'kein'
  roofHoeheM?: number
  /** false = dieser Abschnitt wird NICHT eingerüstet (nur Darstellung, z. B. Kirchenschiff neben dem eingerüsteten Turm). Standard: eingerüstet. */
  geruest?: boolean
  /** true = auch den (Walm-)Dachhelm dieses Abschnitts einrüsten: Die Lagen über dem Schaft werden nach innen versetzt und kürzer, so wie die Dachfläche schmaler wird (Annahme: alle Dachflächen gleich geneigt). */
  helmGeruest?: boolean
  /** Nur Darstellung: Turmhaube (Zwiebel mit Laterne) über dem Schaft; verändert Gerüst und Mengen nicht. */
  haube?: 'zwiebel-laterne'
  /** Je Seite: Gerüst erst ab dieser Höhe (m über Gelände), weil darunter ein anderes Gebäude davorsteht (z. B. Nachbarhaus vor der Turmwand). Annahme: Das Gerüst steht dort auf dem verdeckenden Gebäude – Lastabtrag muss der Statiker prüfen. */
  geruestAbHoeheM?: Partial<Record<'front' | 'back' | 'left' | 'right', number>>
  /** Eigene Tiefe dieses Abschnitts in m (z. B. Turm 9 m tief an einem 12 m tiefen Schiff). Fehlt sie, gilt die Gebäudetiefe (widthM). */
  tiefeM?: number
  /** Verschiebung der Mittellinie dieses Abschnitts nach vorne (+) oder hinten (−) in m gegenüber der Gebäudemitte. Standard 0 = mittig. */
  versatzM?: number
}

/** Abstand Unterkante Durchgangsrahmen-Binder → Oberkante der Lage (m): Binder im Modell 0,40 m hoch, 0,05 m Abstand. */
export const BINDER_UNTERKANTE_M = 0.45

/** Artikelnummer des Durchgangsrahmen-Binders vor Türen (kein Fantasiepreis: Preis und Gewicht kommen aus dem Lager der Firma). */
export const DURCHGANG_ARTIKELNUMMER = 'DR-001'

export interface GeruestOptionen {
  /** Gerüstbreite in m – muss eine der Breiten des gewählten Systems sein */
  breiteM?: number
  /** Abstand Wand → innere Gerüstlinie in m (Standard 0,30) */
  wandabstandM?: number
  /** Abstand Wand → innere Gerüstlinie je Seite in m; fehlende Seiten nehmen `wandabstandM`. Gilt bei Rechteck und abgestuftem Gebäude, nicht im Umriss-Modus. */
  wandabstandSeiteM?: Partial<Record<'front' | 'back' | 'left' | 'right', number>>
  /** feste Feldlänge in m – muss eine der Feldlängen des Systems sein (sonst automatisch) */
  feldlaengeM?: number
  /** false = keine automatische Treppe */
  treppe?: boolean
  /** Interne Hilfe für von Hand gesetzte Treppen: genau diese Außentreppe an diesem (untersten) Feld erzeugen, auf jeder Seite/Kante – wie die automatische Treppe */
  treppeFeldId?: string
  /** Treppe im Gerüstfeld statt davor: Der Belag des Treppenfelds entfällt auf den durchlaufenen Lagen, die Läufe stehen bündig in der Gerüstflucht (Standard: aus = Treppe vor dem Gerüst). */
  treppeImFeld?: boolean
  /** Vertikale Bekleidung mit Kederplane an der Außenachse zwischen zwei Höhen (m über Gelände), an allen Gerüstseiten; nur ganze Lagen im Bereich werden bekleidet */
  kederplane?: { vonM: number; bisM: number }
  /** Dachfangwand: Schutzwand auf dem obersten Belag an den Traufseiten geneigter Dächer. `hoeheM` = Wandhöhe, `abTraufeM` = erst ab dieser Traufhöhe (0 = immer). Die Werte legt die Firma selbst fest (Vorschrift/Statik prüfen), es gibt keine festen Vorgaben im Code. */
  dachfang?: { hoeheM: number; abTraufeM?: number }
  /** Schutzdächer von Hand: ersetzt die automatische Lage über den Türen (leere Liste = keine Schutzdächer). `vonM` = Abstand vom Anfang der Gerüstseite, `hoeheM` = Höhe der Unterkante über Gelände (Standard 4 m) */
  schutzdaecher?: Array<{ seite?: 'front' | 'back' | 'left' | 'right'; vonM: number; laengeM: number; hoeheM?: number }>
  /** false = Türen nicht freihalten. Standard (leer/true): vor jeder Tür im Erdgeschoss entsteht in der untersten Lage ein Durchgang (kein Fuß-Querriegel, keine Diagonale, Durchgangsrahmen-Binder). */
  tuerenFreihalten?: boolean
  /** Höhe des Geländes am Fuß jeder Seite in m, bezogen auf ±0,00 (Fußboden Erdgeschoss): negativ = Gelände liegt tiefer (Hang, Talseite). Der Fußpunkt der Seite folgt dem Gelände; Lagen und Anker rechnen ab dort. Nur beim einfachen Gebäude (nicht Abschnitte/Umriss). */
  gelaendeSeiteM?: Partial<Record<'front' | 'back' | 'left' | 'right', number>>
  /** Schräger Hang je Seite: Geländekote am Anfang (vonM) und Ende (bisM) der Seite in m, bezogen auf ±0,00. Der Gerüstfuß treppt je Feld ab (Ausgleichsstiel + Spindel). Hat Vorrang vor gelaendeSeiteM. */
  gelaendeLinieSeiteM?: Partial<Record<'front' | 'back' | 'left' | 'right', { vonM: number; bisM: number }>>
  /** Geländehöhe an den vier Gebäudeecken (m, bezogen auf ±0,00): fl=vorne-links, fr=vorne-rechts, bl=hinten-links, br=hinten-rechts. Steuert Gerüst UND 3D-Gelände aus einer Quelle; alle Seiten treppen entsprechend ab. Höchste Priorität. */
  gelaendeEckenM?: { fl: number; fr: number; bl: number; br: number }
  /** Geländelinie je Seite als Stützpunkte (posM ab Seitenanfang in Feldrichtung: vorne/hinten links→rechts, links hinten→vorne, rechts hinten→vorne; hoeheM bezogen auf ±0,00). Zwischen den Punkten linear. Hat Vorrang vor Eck-, Linien- und Seitenwerten der jeweiligen Seite. */
  gelaendeProfilM?: GelaendeProfil
  /** Geländeebenen (Flächen mit Höhe) als Quelle des Geländeprofils. Die Engine liest nur gelaendeProfilM; diese Liste hält die Eingabe für die Bearbeitung (siehe lib/cad/gelaende-ebenen.ts). */
  gelaendeEbenen?: import('@/lib/cad/gelaende-ebenen').GelaendeEbene[]
  /** Pultdach: Seite mit der niedrigen Traufe (dort endet das Dach bei `eavesHeightM`, gegenüber beim First `heightM`, an den Seitenwänden steigt es gleichmäßig). Fehlt die Angabe, gilt die Traufe vorsichtig für alle Seiten. */
  pultNiedrigeSeite?: 'front' | 'back' | 'left' | 'right'
  /** Profil je Gerüstseite aus den Ansichten: Dachkante (und Gelände) in m über ±0,00 an Stützstellen entlang der Wand. `posM` = Lage ab Wandmitte (vorne/hinten: + nach rechts, links/rechts: + Richtung Vorderseite). Hat Vorrang vor Giebel-/Pult-/Traufe-Regeln. Gelände: das Gerüst steht am tiefsten Punkt und wird dort höher. */
  seitenProfil?: Partial<Record<'front' | 'back' | 'left' | 'right', SeitenProfilPunkt[]>>
  /** Personen-/Lastenaufzug an einer Gerüstseite (außen vor dem Gerüst) */
  aufzug?: AufzugOptionen
}

/** Angrenzende Dachfläche (Vorbau/Anbau) neben dem Schaft, aus dem Modell erkannt (Näherung): Grundlage für Dachflächenschutz und Überbrückung im LV. */
export interface AnbauDach {
  seite: 'front' | 'back' | 'left' | 'right'
  flaecheM2: number
  /** Breite entlang der Wand (m) */
  breiteM: number
  /** Tiefe vor der Wand (m) */
  tiefeM: number
  /** Höhe der Dachfläche über Gelände (m) */
  hoeheM: number
  /** true, wenn von Hand eingetragen (kein Modell-Vorschlag) */
  vonHand?: boolean
}

/** Eine Tür mit fester Lage im Erdgeschoss. */
export interface CadTuer {
  id: string
  side: 'front' | 'back' | 'left' | 'right'
  /** Mitte der Tür, gemessen ab Fassadenmitte (m) */
  offsetAlongM: number
  widthM: number
  heightM: number
  /** Aufschlag der Tür: nach innen (Standard) oder nach außen ins Gerüst */
  aufschlag?: 'innen' | 'aussen'
  /** Anzahl Türflügel (Standard 1); je Flügel gilt Türbreite ÷ Flügel */
  fluegel?: 1 | 2
  /** Einflügelig, Aufschlag nach außen: Flügel klappt beim Öffnen bis zur Wand zurück – in Richtung der kleineren (minus, Standard) oder größeren (plus) Koordinate ab Fassadenmitte */
  anschlag?: 'minus' | 'plus'
  /** Gerüst läuft vor dieser Tür durch (Tür wird nicht benutzt, z. B. Nebentür). Standard: Durchgang freihalten. */
  ueberbauen?: boolean
  /** Durchfahrt statt Tür (Fahrzeug- oder Gassendurchfahrt): gleiche Freihaltung, aber eigener Hinweis zur Überbrückung. */
  durchfahrt?: boolean
}

/** Ein Vorbau (WC-Erker, Windfang, Treppenhaus) vor einer Wand. An Vorder- und Rückseite führt das Gerüst um ihn herum; an linker und rechter Seite ist er nur Ansicht. */
export interface CadVorbau {
  id: string
  side: 'front' | 'back' | 'left' | 'right'
  /** Mitte des Vorbaus, gemessen ab Fassadenmitte (m) */
  offsetAlongM: number
  /** Breite entlang der Wand (m) */
  breiteM: number
  /** Tiefe vor der Wand (m) */
  tiefeM: number
  /** Höhe über Gelände (m) */
  hoeheM: number
}

/** Ein Fenster mit fester Lage (z. B. aus dem Plan gelesen). */
export interface CadFenster {
  id: string
  side: 'front' | 'back' | 'left' | 'right'
  /** Mitte des Fensters, gemessen ab Fassadenmitte (m) */
  offsetAlongM: number
  /** Unterkante über dem Gelände (m) */
  bottomY: number
  widthM: number
  heightM: number
  /** Geschoss, 0 = Erdgeschoss */
  floorIndex: number
}

export interface AufzugOptionen {
  seite: 'front' | 'back' | 'left' | 'right'
  /** Förderhöhe bis (m über Gelände); leer = oberste Gerüstlage */
  bisM?: number
  /** Anzahl Haltestellen (für das LV) */
  haltestellen?: number
  /** Tragkraft in kg (für das LV): Personen / Lasten; leer = 500 / 800 */
  tragkraftPersonenKg?: number
  tragkraftLastKg?: number
  /** true = wird von einem Fremdunternehmen gemietet (nicht im eigenen Material/Lager, Kosten von Hand); false = aus dem eigenen Inventar */
  gemietet: boolean
  /** Kosten netto, von Hand (Aufbau/Montage, Vorhaltung je Woche, Abbau) */
  kostenAufbauEur?: number
  kostenVorhaltungJeWocheEur?: number
  kostenAbbauEur?: number
}

/** Das Gebäude ist in der 3D-Szene um 0,5 m gegenüber den Gerüst-Koordinaten versetzt (siehe Seiten-Geometrie). */
export const GEBAEUDE_SZENEN_VERSATZ_M = 0.5
export const WANDABSTAND_MIN_M = 0.05
export const WANDABSTAND_MAX_M = 0.6
/** ANNAHME: bis 0,30 m Wandabstand ist ohne Zusatzmaßnahmen üblich – bitte mit der Aufbau- und Verwendungsanleitung prüfen. */
export const WANDABSTAND_HINWEIS_AB_M = 0.3

export interface BuildingParams {
  /** Nordrichtung des Projekts in Grad (0 = Norden, 90 = Osten, 180 = Süden, 270 = Westen): Himmelsrichtung, in die „oben“ im Grundriss (Rückseite) zeigt. Ohne Angabe bleiben vorne/hinten/links/rechts (alte Projekte). Dreht das Modell nicht. */
  nordrichtungGrad?: number
  lengthM: number
  widthM: number
  heightM: number
  eavesHeightM: number
  roofHeightM: number
  roofForm: 'flachdach' | 'satteldach' | 'walmdach' | 'pultdach' | 'mansardendach' | 'kein'
  floors: number
  floorHeightsM: number[]
  windowCount: number
  doorCount: number
  balconyCount: number
  overhangM: number
  setbackM: number
  /** Seiten (links/rechts), deren Wand zum Nachbarabschnitt (z. B. Turm am Kirchenschiff) ab Boden eingerüstet wird, statt erst über dem Dach des Nachbarn. Handentscheidung: Lastabtrag über dem Nachbargebäude muss der Statiker prüfen. */
  seitenAbBoden?: ('front' | 'back' | 'left' | 'right')[]
  // Optional: Dachrand-Absturzschutz (nur Flachdach, nicht bei gestuften Gebäuden):
  // zusätzliches Geländer 1,0 m über der Dachkante auf der obersten Lage.
  dachrandSchutz?: boolean
  sides: ('front' | 'back' | 'left' | 'right')[]
  // NEU: mehrteiliges Gebäude (unterschiedliche Höhen/Ecken) – wenn gesetzt
  // (2+ Einträge), wird die Gebäudeform aus diesen Abschnitten aufgebaut,
  // statt der einzelnen lengthM/heightM oben. Dieselbe Grundidee wie die
  // "Abschnitte" im Aufmaß, hier zusätzlich mit optionalem Eckwinkel.
  sections?: BuildingSection[]
  // NEU: Gebäude-Umriss als Vieleck (Eckpunkte x/z in m). Wenn gesetzt (3+ Punkte),
  // folgt das Gerüst dem Umriss Kante für Kante; lengthM/widthM sind dann nur
  // das umschließende Rechteck. Balkone/Fenster/Türen sind im Umriss-Modus noch aus.
  umriss?: UmrissPunkt[]
  /** Nur Umriss-Modus: eigene Höhe je Kante (m), Eintrag i = Kante von Punkt i zu Punkt i+1 (z. B. Garage/Terrasse niedriger als der Hauptbau). Ohne Angabe gilt heightM. */
  umrissKantenHoeheM?: number[]
  /** Geschosskonturen aus dem PDF-Aufmaß. Ohne Höhenfreigabe nur Geometrie-Rohdaten. */
  planGeschossKonturen?: { ebene: number; titel: string; umriss: UmrissPunkt[] }[]
  /** Explizite OKFF-Koten aus dem PDF; bleiben Vorschläge bis zur manuellen Bestätigung im CAD. */
  planGeschossHoehenVorschlaege?: { ebene: number; titel: string; obenM: number; text: string; bestaetigungErforderlich: true }[]
  /** Geprüfte Geschosskonturen für die eigenständige Fassadenanalyse. Höhen sind OKFF-/Wandoberkanten in m. */
  fassadenGeschosse?: { name: string; obenM: number; umriss: UmrissPunkt[] }[]
  /** Nur Umriss-Modus, vom CAD-Modell gesetzt (nicht eingeben): bestätigte Geschosse in Szenen-Koordinaten (wie `umriss`), nur für die 3D-Darstellung gestufter Gebäude. */
  geschossKoerper?: { name: string; obenM: number; umriss: UmrissPunkt[] }[]
  /** Nur Umriss-Modus, nur Darstellung (z. B. aus amtlichem 3D-Gebäudemodell): Dachflächen und Giebelwände über der Traufe. Punkte [x, y, z] in der Plan-Basis des Umrisses (y = Höhe über Gelände); der Umriss-Modus legt sie wie den Umriss in die Szene. Wände des Umrisses enden dann an der Traufe. */
  oberbau?: { art: 'dach' | 'wand'; p: [number, number, number][] }[]
  /** Nur Umriss-Modus, Satteldach: Kanten (Index im angegebenen Umriss), an denen die Wand bis zum First reicht (Giebel). Dort läuft das Gerüst bis zum First, an den übrigen Kanten (Traufseiten) bis zur Rinne (Rinnen-Regel). Ohne Angabe gilt wie bisher überall die Gebäudehöhe. */
  giebelKanten?: number[]
  /** Abstand des obersten Belags unter der Dachlinie am Giebel (m); Voreinstellung 1 m */
  giebelAbstandM?: number
  /** Unbestätigte Konturen aus dem Aufmaß-PDF; Höhenvorschläge müssen im CAD manuell bestätigt werden. */
  // NEU: Einstellungen für die automatische Gerüst-Erzeugung (alles optional;
  // ohne Angabe gelten die bisherigen Standardwerte).
  geruestOptionen?: GeruestOptionen
  /** Angrenzende Dachflächen aus dem Modell (Vorschlag, siehe AnbauDach) */
  anbauDaecher?: AnbauDach[]
  // NEU: Lastklasse nach DIN EN 12811-1 (1-6) – bisher nirgends erfasst,
  // aber nötig, um die Regelausführungs-Grenzen einer Zulassung zu prüfen.
  lastklasse?: number
  /** Verwendung des Gerüsts (Arbeiten am Mauerwerk, Putz …): Vorbelegung für Lastklasse, Breitenklasse und Gerüstbreite, alles von Hand änderbar */
  verwendung?: string
  // NEU: einzelne Balkone mit fester Position (Seite, Abstand von der Fassadenmitte,
  // Breite, Auskragung, Geschoss). Wenn gesetzt, ersetzen sie die automatisch
  // gleichmäßig verteilten Balkone aus balconyCount.
  balconies?: CadBalkon[]
  /** Türen einzeln planen (Seite, Lage, Maße). Wenn gesetzt, ersetzen sie die gleichmäßig verteilten Türen aus doorCount (nicht im Umriss-Modus). */
  tueren?: CadTuer[]
  /** Fenster einzeln mit fester Lage (aus dem Plan). Wenn gesetzt, ersetzen sie die gleichmäßig verteilten Fenster aus windowCount (nicht im Umriss-Modus). */
  fensterFest?: CadFenster[]
  /** Fenster/Türen aus dem Plan mit Lage in Metern in der Plan-Basis des Umrisses; gelten im Umriss-Modus (Zuordnung zur nächsten Umrisskante) */
  /** Terrassen/Balkone aus dem Plan (Lage in Metern in der Plan-Basis des Umrisses); im Umriss-Modus als Platte mit Geländer dargestellt */
  /** Intern (Oberbau): nur diese Kanten des Umrisses werden eingerüstet */
  geruestNurKanten?: number[]
  /** Umriss-Modus: Feldfolge je Kante (Schlüssel = Kantenindex wie geruestNurKanten, Werte = Feldlängen in m in Zählrichtung). Ohne Eintrag teilt die Berechnung die Kante wie bisher selbst. Beliebige Längen sind erlaubt (kein Katalogzwang); passt die Summe nicht zur Gerüstlänge der Kante, siehe Warnungen FELDFOLGE_*. */
  feldFolgeKanten?: Record<number, number[]>
  /** Wie feldFolgeKanten, aber diese Felder stehen am Ende der Kante (der Rest wird dazwischen automatisch aufgeteilt) */
  feldFolgeEndeKanten?: Record<number, number[]>
  /** Umriss-Modus: ein Anker an jeder Ecke (am Endfeld jeder Kante), in jeder 2. Lage, zusätzlich zur normalen Verankerung (ohne Doppelungen) */
  eckAnker?: boolean
  /** Intern (Unterbau am Keller-Block): Geländehöhe in den Szenen-Koordinaten dieses Umrisses statt der Fläche aus geruestOptionen */
  gelaendeUeberschreibung?: (x: number, z: number) => number
  /** Intern (Unterbau am Keller-Block): Lagenraster so legen, dass der oberste Belag genau auf dieser Höhe liegt (statt am tiefsten Geländepunkt zu beginnen) */
  belagObergrenzeM?: number
  /** Umriss des Untergeschosses aus dem Plan (Plan-Basis, wie `umriss`); im Umriss-Modus als Holzfassade unter dem Erdgeschoss gezeichnet */
  untergeschoss?: UmrissPunkt[]
  /** Szenen-Koordinaten des Untergeschosses (vom Umriss-Modus berechnet) */
  untergeschossKoerper?: UmrissPunkt[]
  /** Grundgrenze aus dem Plan (Linienstücke in Metern in der Plan-Basis des Umrisses); nur Darstellung im 3D-Modell, getrennt von den Gerüstlagen */
  planGrundgrenze?: { x1: number; z1: number; x2: number; z2: number }[]
  /** Szenen-Koordinaten der Grundgrenze (vom Umriss-Modus berechnet) */
  grundgrenzeLinien?: { x1: number; z1: number; x2: number; z2: number }[]
  planTerrassen?: { ebene: number; titel: string; x: number; z: number; laengeM: number; tiefeM: number }[]
  /** Szenen-Koordinaten der Terrassen (vom Umriss-Modus berechnet) */
  terrassen?: { ebene: number; x0: number; z0: number; x1: number; z1: number; bottomY: number }[]
  planOeffnungen?: { ebene: number; typ: 'tuer' | 'fenster'; x: number; z: number; breiteM: number; bruestungM?: number; sturzM?: number }[]
  /** Vorbauten (aus dem Plan gelesen), nur zur Ansicht im 3D-Modell */
  vorbauten?: CadVorbau[]
}

export interface GebaeudeSegment {
  bezeichnung?: string
  laengeM: number
  hoeheM: number
  startX: number
  startZ: number
  endX: number
  endZ: number
  mitteX: number
  mitteZ: number
  rotationYRad: number
  // NEU: eigene Dachform/-höhe je Abschnitt, durchgereicht aus BuildingSection
  roofForm?: BuildingSection['roofForm']
  roofHoeheM?: number
  haube?: BuildingSection['haube']
  tiefeM?: number
  versatzM?: number
}

/**
 * Berechnet die Position/Ausrichtung jedes Gebäudeabschnitts nach dem
 * Schildkröten-Prinzip: jeder Abschnitt startet dort, wo der vorherige
 * endet, in der Richtung, die sich aus dem kumulierten Winkel ergibt.
 * Reine Geometrie-Berechnung, unabhängig von Three.js – deshalb auch ohne
 * laufenden Browser testbar.
 */
export function berechneGebaeudeSegmente(sections: BuildingSection[]): GebaeudeSegment[] {
  const segmente: GebaeudeSegment[] = []
  let x = 0, z = 0, winkelRad = 0
  for (const s of sections) {
    winkelRad += ((s.winkelGrad || 0) * Math.PI) / 180
    const dx = Math.cos(winkelRad) * s.laengeM
    const dz = Math.sin(winkelRad) * s.laengeM
    const mitteX = x + dx / 2
    const mitteZ = z + dz / 2
    segmente.push({
      bezeichnung: s.bezeichnung, laengeM: s.laengeM, hoeheM: s.hoeheM,
      startX: x, startZ: z, endX: x + dx, endZ: z + dz,
      mitteX, mitteZ, rotationYRad: -winkelRad,
      roofForm: s.roofForm, roofHoeheM: s.roofHoeheM, tiefeM: s.tiefeM, versatzM: s.versatzM, haube: s.haube,
    })
    x += dx
    z += dz
  }
  return segmente
}

/**
 * Gerade mehrteiliges Gebäude: 2+ Abschnitte, alle ohne Eckwinkel
 * (z. B. Höhenstufen). Nur dafür folgt das Gerüst den Abschnitten;
 * bei Ecken (Winkel ≠ 0) wird es weiter aus Länge/Höhe erzeugt.
 */
/** Gerüstfläche (Länge × Höhe) aller eingerüsteten Abschnitte für die aktiven Seiten: vorne/hinten je Abschnitt, links/rechts am ersten/letzten Abschnitt. */
export function stufenFlaecheM2(abschnitte: BuildingSection[], seiten: string[], breiteM: number, rasterM?: number): number {
  // Mit Raster: jede Höhe wird auf die Oberkante der obersten Gerüstlage aufgerundet (gebautes Gerüst statt Gebäudehöhe)
  const hoehe = (h: number) => (rasterM && rasterM > 0 ? Math.max(1, Math.ceil(h / rasterM - 1e-9)) * rasterM : h)
  let sum = 0
  for (const s of seiten) {
    if (s === 'front' || s === 'back') sum += abschnitte.filter((a) => a.geruest !== false).reduce((t, a) => t + a.laengeM * hoehe(a.hoeheM), 0)
    else {
      const a = s === 'left' ? abschnitte[0] : abschnitte[abschnitte.length - 1]
      if (a.geruest !== false) sum += (a.tiefeM ?? breiteM) * hoehe(a.hoeheM)
    }
  }
  return sum
}

/** true, wenn dieser Abschnitt einen Dachhelm hat, der mit eingerüstet werden soll (nur Walmdach/Pyramide mit Höhe). */
export function helmAktiv(a: BuildingSection, b: BuildingParams): boolean {
  return a.geruest !== false && a.helmGeruest === true && (a.roofHoeheM ?? 0) > 0 && (a.roofForm ?? b.roofForm) === 'walmdach'
}

/** true, wenn an der Stelle x (Gebäudemitte = 0) ein Abschnitt liegt, der nicht eingerüstet wird. */
export function abschnittOhneGeruestBeiX(b: BuildingParams, x: number): boolean {
  if (!hatGeradeAbschnitte(b)) return false
  let cur = -b.sections!.reduce((sum, a) => sum + a.laengeM, 0) / 2
  for (const sec of b.sections!) {
    if (x < cur + sec.laengeM) return sec.geruest === false
    cur += sec.laengeM
  }
  return b.sections![b.sections!.length - 1].geruest === false
}

export function hatGeradeAbschnitte(b: BuildingParams): boolean {
  return !!b.sections && b.sections.length >= 1 &&
    b.sections.every((s) => !s.winkelGrad && s.laengeM > 0 && s.hoeheM > 0)
}

/**
 * Entfernt leere Abschnitte (Länge oder Höhe 0, z. B. ein frisch angelegter, noch nicht ausgefüllter „Anbau“).
 * Ohne das gilt die ganze Abschnittsliste als „nicht gerade“ und die Abschnitts-Einstellungen
 * (Wand verdeckt bis Höhe, eigene Tiefe, nicht einrüsten …) werden stillschweigend ignoriert.
 * Bleibt genau ein Abschnitt übrig, gilt seine Tiefe als Gebäudetiefe.
 */
export function bereinigeAbschnitte(b: BuildingParams): BuildingParams {
  const sec = b.sections
  if (!sec || sec.length === 0) return b
  const voll = sec.filter((s) => s.laengeM > 0 && s.hoeheM > 0)
  if (voll.length === sec.length || voll.length === 0) return b
  const neu: BuildingParams = { ...b, sections: voll }
  if (voll.length === 1 && voll[0].tiefeM && voll[0].tiefeM > 0) neu.widthM = voll[0].tiefeM
  return neu
}

export interface ScaffoldField {
  id: string
  /** Nur am Hang: unterstes Feld einer Spalte steht auf dem Gelände – Ausgleichsstiel und Fußspindel dieses Feldes (je Rahmenstiel) */
  /** Fußausgleich am untersten Belag dieses Feldes (Feldmitte). `von`/`bis`: Ausgleich der beiden Ständer am Feldanfang/-ende (in Richtung der Seite wie die Geländelinie), da das Gelände unter dem Feld abfällt. */
  fuss?: { stielM: number; spindelM: number; spindel80: boolean; rahmenM?: number; von?: AusgleichTeil; bis?: AusgleichTeil; /** äußere Ständerreihe, wenn dort anderes Gelände liegt als innen */ vonAussen?: AusgleichTeil; bisAussen?: AusgleichTeil }
  index: number
  lengthM: number
  widthM: number
  positionX: number
  positionY: number
  positionZ: number
  side: 'front' | 'back' | 'left' | 'right'
  levelIndex: number
  isCorner?: boolean
  /** unterste Lage vor einer Tür: Durchgang (siehe GeruestOptionen.tuerenFreihalten) */
  durchgang?: boolean
  /** Durchgang: Belag, Geländer und Bordbrett dieser Lage entfallen (die Lage liegt unterhalb des Binders über der Tür) */
  durchgangOffen?: boolean
  /** Durchgang: oberste freigehaltene Lage – hier liegt der Durchgangsrahmen-Binder, der Belag darüber bleibt */
  durchgangOben?: boolean
  /** Randfeld neben einer Türöffnung: Rahmen am Rand der Öffnung doppelt und zusätzliche Diagonale (minus/plus = welches Feldende an der Öffnung liegt) */
  verstaerkt?: { minus?: boolean; plus?: boolean }
  // Nur Umriss-Modus: Nummer der Gebäudekante und Drehwinkel des Feldes um die Hochachse.
  kante?: number
  yaw?: number
}

export interface ScaffoldLevel {
  id: string
  index: number
  heightM: number
  bottomY: number
  topY: number
  fields: ScaffoldField[]
}

export interface ScaffoldAnchor {
  id: string
  positionX: number
  positionY: number
  positionZ: number
  side: 'front' | 'back' | 'left' | 'right'
  type: string
  // Nur Umriss-Modus: Drehung des Ankers um die Hochachse
  yaw?: number
  /** Länge des Ankerrohrs in m (Umriss-Modus: von 10 cm in der Wand bis zur Innenstütze); fehlt sie, gilt 0,3 m */
  laengeM?: number
}

export interface ScaffoldComponent3D {
  /** Nur Treppenturm: Steighöhe je Lauf (m), wenn die Lagen unterschiedlich hoch sind */
  lagenHoehenM?: number[]
  /** Nur Rahmen: Rahmenbreite (Abstand Innen-/Außenstütze) in m – die Darstellung zeichnet dann einen echten Leiterrahmen mit zwei Stützen. */
  rahmenBreiteM?: number
  id: string
  type: 'frame' | 'deck' | 'railing' | 'diagonal' | 'footplate' | 'coupling' | 'anchor' | 'console' | 'stair' | 'net' | 'board' | 'protection_roof' | 'safety_net' | 'load_plate' | 'corner_brace' | 'ladder' | 'sheeting' | 'elevator' | 'ausgleich'
  articleNumber: string
  name: string
  /** true = Fremdleistung (z. B. gemieteter Aufzug): kommt nicht in die Stückliste des eigenen Materials */
  extern?: boolean
  position: [number, number, number]
  rotation: [number, number, number]
  scale: [number, number, number]
  color: string
  fieldId?: string
  levelId?: string
  /** Zugehörigkeit zu einer Baugruppe (z. B. Treppe, Feld, Konsole); fehlt bei Einzelteilen und in alten Projekten */
  assemblyId?: string
  // Nur Treppenturm im Feld (Scaffmax-Stil): Anzahl Läufe (je Lage einer,
  // im Zickzack) und Richtung des ersten Laufs (1 = links→rechts, -1 = umgekehrt).
  flights?: number
  flightStartDir?: 1 | -1
  // Außentreppe: Länge der Podeste an den Enden (m); 0/leer = Lauf über die ganze Länge
  podestM?: number
  // Außentreppe: alle Läufe in dieselbe Richtung (true) statt im Zickzack
  gleichlauf?: boolean
}

export interface ScaffoldAssembly {
  id: string
  art: 'treppe' | 'feld' | 'konsole' | 'sonstige'
  memberIds: string[]
}

export interface CADModel {
  building: BuildingParams
  system: GeruestSystem | null
  fields: ScaffoldField[]
  levels: ScaffoldLevel[]
  anchors: ScaffoldAnchor[]
  components3D: ScaffoldComponent3D[]
  totalLengthM: number
  totalHeightM: number
  totalAreaM2: number
  /** Fläche des tatsächlich gebauten Gerüsts (bis Oberkante der obersten Lage); Grundlage der Arbeitsstunden. Fehlt sie, gilt totalAreaM2. */
  gebauteFlaecheM2?: number
  /** Seiten mit eingerüsteter Wand: ganz (vollSeiten) oder erst ab einer Höhe (teilSeiten, z. B. Turmwand neben einem niedrigeren Anbau); nur bei mehrteiligen Gebäuden */
  seitenAufbau?: { vollSeiten: number; teilSeiten: { seite: 'front' | 'back' | 'left' | 'right'; abM: number }[] }
  fieldCount: number
  levelCount: number
  warnings: CADWarning[]
  /** Optional gespeicherte Baugruppen. Maßgeblich ist `assemblyId` an den Bauteilen; die Liste wird mit leiteBaugruppenAb (lib/cad/baugruppen.ts) daraus abgeleitet, damit sie nach manuellen Änderungen nicht veraltet. */
  assemblies?: ScaffoldAssembly[]
  // Nur Umriss-Modus: Gerüst-Eckpunkte (Schnitt der Innenlinien benachbarter Kanten)
  umrissEcken?: UmrissGeruestEcke[]
  /** Aus Geschosskonturen abgeleitete Wandflächen; noch keine automatisch eingerüsteten Teilflächen. */
  fassadenFlaechen?: import('@/lib/cad/fassaden-flaechen').FassadenFlaeche[]
  fassadenAbschnitte?: import('@/lib/cad/fassaden-abschnitte').FassadenAbschnitt[]
}

export interface UmrissGeruestEcke {
  /** Kante, an deren Ende die Ecke liegt (die nächste Kante beginnt hier) */
  kante: number
  x: number
  z: number
  /** Drehwinkel der Kante `kante` */
  yaw: number
  konvex: boolean
  innenwinkelGrad: number
}

export interface CADWarning {
  type: 'error' | 'warning' | 'info'
  code: string
  message: string
  fieldId?: string
  levelId?: string
}

export function calculateFieldDivision(
  buildingLengthM: number,
  system: GeruestSystem,
  preferredFieldLength?: number,
  /** true: Die Wand stößt an ein Nachbargerüst – das Passfeld-Paar darf nicht überstehen (Summe = Sollmaß), sonst bleibt das Restfeld ein kürzeres Endfeld */
  exakt = false
): { fields: number; fieldLengthM: number; remainderM: number; distribution: number[]; /** Passfeld-Paar am Ende (nur Katalogmaße), wenn die Wand nicht auf Standardfelder aufgeht */ passfeld?: { laengenM: [number, number]; sollM: number; ueberstandM: number }; /** Ein Feld statt Passfeld-Paar: Die Restlücke bis zur Ecke wird mit Konsolen und Rohren geschlossen */ luecke?: { feldM: number; sollM: number; lueckeM: number } } {
  const available = system.feldlangenM
  const target = preferredFieldLength || system.standardFeldlangeM
  const bestLength = available.reduce((best, curr) => {
    const bestFields = Math.ceil(buildingLengthM / best)
    const currFields = Math.ceil(buildingLengthM / curr)
    const bestRemainder = Math.abs(buildingLengthM - bestFields * best)
    const currRemainder = Math.abs(buildingLengthM - currFields * curr)
    if (currFields < bestFields) return curr
    if (currFields > bestFields) return best
    return currRemainder < bestRemainder ? curr : best
  }, target)
  const fields = Math.max(1, Math.ceil(buildingLengthM / bestLength))
  const actualLength = fields * bestLength
  const remainder = actualLength - buildingLengthM
  const distribution: number[] = []
  for (let i = 0; i < fields; i++) distribution.push(bestLength)
  // Restfeld-Regel (Passfeld mit Teilung): Das Restmaß wird nicht als Sonderlänge gebaut, sondern auf die beiden letzten Felder
  // verteilt, die nur Katalogmaße haben. Von den Paaren, die mindestens das Restmaß der letzten zwei Felder decken (das Gerüst
  // endet nie vor der Wand), gilt das mit dem kleinsten Überstand; bei Gleichstand das mit den größeren Einzelfeldern.
  let passfeld: { laengenM: [number, number]; sollM: number; ueberstandM: number } | undefined
  let luecke: { feldM: number; sollM: number; lueckeM: number } | undefined
  if (remainder > 0.1 && fields > 1) {
    const soll = parseFloat((2 * bestLength - remainder).toFixed(2))
    let best: [number, number] | null = null
    for (const a of available) for (const b of available) {
      if (a + b + 1e-9 < soll) continue
      if (exakt && a + b - soll > 0.005) continue
      const x: [number, number] = [Math.max(a, b), Math.min(a, b)]
      if (!best) { best = x; continue }
      const d = x[0] + x[1] - soll, db = best[0] + best[1] - soll
      if (d < db - 1e-9 || (Math.abs(d - db) <= 1e-9 && x[1] > best[1])) best = x
    }
    if (best) {
      distribution[fields - 2] = best[0]
      distribution[fields - 1] = best[1]
      passfeld = { laengenM: [best[0], best[1]], sollM: soll, ueberstandM: parseFloat((best[0] + best[1] - soll).toFixed(2)) }
      // Großer Überstand: Lieber ein Feld mit kleiner Restlücke, die mit Konsolen und Rohren geschlossen wird (Annahme: Überstand > 1,0 m, Lücke höchstens 0,5 m)
      if (!exakt && passfeld.ueberstandM > PASSFELD_UEBERSTAND_MAX_M) {
        const ein = available.filter((a) => soll - a > 0.005 && soll - a <= LUECKE_MAX_M + 1e-9).sort((a, b) => b - a)[0]
        if (ein !== undefined) {
          distribution.splice(fields - 2, 2, ein)
          luecke = { feldM: ein, sollM: soll, lueckeM: parseFloat((soll - ein).toFixed(2)) }
          passfeld = undefined
        }
      }
    } else if (exakt) {
      // Kein exaktes Katalogpaar: Das Endfeld wird auf das Restmaß gekürzt, damit es nicht in das Nachbargerüst ragt
      distribution[fields - 1] = parseFloat((bestLength - remainder).toFixed(2))
    }
  }
  return { fields: distribution.length, fieldLengthM: bestLength, remainderM: remainder, distribution, ...(passfeld ? { passfeld } : {}), ...(luecke ? { luecke } : {}) }
}

/** Der oberste Belag liegt höchstens so weit ÜBER der Rinne (Traufe) bzw. der Dachkante, in m (Vorgabe: Oberkante Belag = Traufe + 1,00 m; alle Beläge waagerecht). */
export const BELAG_UEBER_RINNE_M = 1.0
/** Pultdach: Der oberste Belag liegt an jeder Wand mindestens so viel unter der Dachkante (Traufe bzw. First) – die höchste Lage im Raster, die das einhält. */
export const BELAG_UNTER_DACHKANTE_PULT_M = 1.0
/** Flachdach: Der oberste Belag liegt mindestens so weit UNTER der Dachkante/Attika (Gebäudehöhe). Vorgabe aus dem Betrieb (Michelle Merola);
 *  fachlich noch mit Gerüstbauer und Herstellerunterlagen abzugleichen. Keine sicherheitstechnische Freigabe. Mindestens eine Lage. */
export const BELAG_UNTER_FLACHDACHKANTE_M = 1.0
export const flachdachBelagUnterKante = (roofForm: string | undefined): number => (roofForm === 'flachdach' ? BELAG_UNTER_FLACHDACHKANTE_M : 0)

/**
 * Geländekote an den vier Gebäudeecken (m, bezogen auf ±0,00; negativ = tiefer), aus „Gelände je Seite“,
 * der schrägen Geländelinie (vonM/bisM) und – als Rückfall – dem Seitenprofil. Je Ecke der tiefere der beiden
 * anliegenden Seitenwerte. Gemeinsame Quelle für Gerüstberechnung (cad-engine) und 3D-Darstellung (Scaffold3D),
 * damit Gelände und Gerüst immer zusammenpassen. front = +z, back = −z, left = −x, right = +x.
 */
export function eckenGelaendeM(building: BuildingParams): { fl: number; fr: number; bl: number; br: number } {
  const o = building.geruestOptionen
  const ec = o?.gelaendeEckenM
  const ecGueltig = !!(ec && (['fl', 'fr', 'bl', 'br'] as const).every((k) => Number.isFinite(ec[k])))
  const lm = o?.gelaendeLinieSeiteM ?? {}
  const gm = o?.gelaendeSeiteM ?? {}
  const flach = (sd: 'front' | 'back' | 'left' | 'right'): number => {
    if (typeof gm[sd] === 'number' && Number.isFinite(gm[sd])) return gm[sd] as number
    const prof = o?.seitenProfil?.[sd]?.map((q) => q.gelaendeM).filter((g): g is number => typeof g === 'number' && Number.isFinite(g))
    return prof && prof.length ? Math.min(...prof) : 0
  }
  const terr = new Terrain(o?.gelaendeProfilM)
  /** Bekannte Geländehöhe am Anfang/Ende einer Seite; undefined, wenn für diese Seite nichts angegeben ist. */
  const endeBekannt = (sd: 'front' | 'back' | 'left' | 'right', which: 'von' | 'bis'): number | undefined => {
    const pl = terr.linie(sd)
    if (pl) return which === 'von' ? pl[0].hoeheM : pl[pl.length - 1].hoeheM
    const l = lm[sd]
    if (l && Number.isFinite(l.vonM) && Number.isFinite(l.bisM)) return which === 'von' ? l.vonM : l.bisM
    if (typeof gm[sd] === 'number' && Number.isFinite(gm[sd])) return gm[sd] as number
    const prof = o?.seitenProfil?.[sd]?.map((q) => q.gelaendeM).filter((g): g is number => typeof g === 'number' && Number.isFinite(g))
    return prof && prof.length ? Math.min(...prof) : undefined
  }
  const ende = (sd: 'front' | 'back' | 'left' | 'right', which: 'von' | 'bis'): number => endeBekannt(sd, which) ?? flach(sd)
  // Eine Seite ohne Angabe sagt nichts über die Ecke: es zählen nur die Seiten, für die das Gelände bekannt ist (sonst zöge „unbekannt = 0“ die Ecke zur Nulllinie)
  const tief = (a: number, b: number, bekanntA = true, bekanntB = true) => (bekanntA && bekanntB ? Math.min(a, b) : bekanntA ? a : bekanntB ? b : Math.min(a, b))
  const k = (sd: 'front' | 'back' | 'left' | 'right', w: 'von' | 'bis') => endeBekannt(sd, w) !== undefined
  const aus = {
    fl: tief(ende('front', 'von'), ende('left', 'bis'), k('front', 'von'), k('left', 'bis')),
    fr: tief(ende('front', 'bis'), ende('right', 'bis'), k('front', 'bis'), k('right', 'bis')),
    bl: tief(ende('back', 'von'), ende('left', 'von'), k('back', 'von'), k('left', 'von')),
    br: tief(ende('back', 'bis'), ende('right', 'von'), k('back', 'bis'), k('right', 'von')),
  }
  if (!ecGueltig) return aus
  // Vier Eckhöhen sind angegeben: Eine Ecke, an der eine Seite eine Geländelinie (Profil) hat, folgt dieser Linie – sonst gälten an derselben
  // Ecke zwei Höhen (Linie der Seite und Eckwert), und das Gerüst der Nachbarseite stünde im Boden oder schwebte.
  const hatP = (sd: 'front' | 'back' | 'left' | 'right') => !!terr.linie(sd)
  return {
    fl: hatP('front') || hatP('left') ? aus.fl : ec!.fl,
    fr: hatP('front') || hatP('right') ? aus.fr : ec!.fr,
    bl: hatP('back') || hatP('left') ? aus.bl : ec!.bl,
    br: hatP('back') || hatP('right') ? aus.br : ec!.br,
  }
}

/**
 * Geländehöhe an einer Stelle (x, z) im Koordinatensystem des Baukörpers (Mitte 0/0; front = +z, back = −z, left = −x, right = +x) für die 3D-Fläche.
 * Die vier Seitenlinien (Geländeprofil, sonst linear aus den Eckhöhen) werden über das Rechteck gespannt (Coons-Fläche);
 * außerhalb des Hauses gelten die Randwerte weiter. Gerüst und Darstellung nutzen dieselben Eckhöhen und Profile.
 */
export function gelaendeHoeheFn(building: BuildingParams): (x: number, z: number) => number {
  const E = eckenGelaendeM(building)
  const terr = new Terrain(building.geruestOptionen?.gelaendeProfilM)
  const L = building.lengthM || 1, W = building.widthM || 1
  const linie = (sd: 'front' | 'back' | 'left' | 'right', von: number, bis: number, laenge: number) => (t: number): number => {
    const h = terr.heightAt(sd, Math.min(1, Math.max(0, t)) * laenge)
    return h !== undefined ? h : von + (bis - von) * Math.min(1, Math.max(0, t))
  }
  const hF = linie('front', E.fl, E.fr, L), hB = linie('back', E.bl, E.br, L)
  // Seiten ohne eigene Linie laufen linear zwischen den Ecken, die vorne/hinten vorgeben (so passen alle vier Kanten an den Ecken zusammen)
  const hL = linie('left', hB(0), hF(0), W), hR = linie('right', hB(1), hF(1), W)
  return (x, z) => {
    const u = Math.min(1, Math.max(0, x / L + 0.5)), v = Math.min(1, Math.max(0, z / W + 0.5)) // v: 0 = hinten, 1 = vorne
    const kante = (1 - v) * hB(u) + v * hF(u) + (1 - u) * hL(v) + u * hR(v)
    const ecke = (1 - u) * (1 - v) * hB(0) + u * (1 - v) * hB(1) + (1 - u) * v * hF(0) + u * v * hF(1)
    return kante - ecke
  }
}

/** Reserve für die Treppenkante im Umriss-Modus: längste Kante, gemessen an der untersten Lage, die es auf dieser Kante gibt (Hang: Lage 0 kann überall fehlen). */
export function waehleTreppenKanteReserve(fields: Array<{ kante?: number; levelIndex: number; lengthM: number }>): number | undefined {
  const unten = new Map<number, number>()
  fields.forEach((f) => { if (f.kante !== undefined) unten.set(f.kante, Math.min(unten.get(f.kante) ?? Infinity, f.levelIndex)) })
  const laenge = new Map<number, number>()
  fields.forEach((f) => { if (f.kante !== undefined && f.levelIndex === unten.get(f.kante)) laenge.set(f.kante, (laenge.get(f.kante) ?? 0) + f.lengthM) })
  let best: number | undefined
  laenge.forEach((len, k) => { if (best === undefined || len > (laenge.get(best) ?? 0) + 1e-9) best = k })
  return best
}

/** Welche Kante des Umrisses ist „vorne“? Die, deren Außenseite am stärksten nach +z zeigt; bei Gleichstand (±0,25) die weiter rechts liegende, dann die längere. */
export function waehleVordereKante(teile: Array<{ kante: number; levelIndex: number; lengthM: number; x: number; nz: number }>): number | undefined {
  if (!teile.length) return undefined
  // Kantenlänge = längste Lage der Kante (am Hang fehlen unten Felder: die unterste Lage allein sagt nichts über die Kante)
  const proKante = new Map<number, { nz: number; x: number; n: number; laengeJeLage: Map<number, number> }>()
  for (const t of teile) {
    const e = proKante.get(t.kante) ?? { nz: t.nz, x: 0, n: 0, laengeJeLage: new Map<number, number>() }
    e.x += t.x; e.n += 1; e.laengeJeLage.set(t.levelIndex, (e.laengeJeLage.get(t.levelIndex) ?? 0) + t.lengthM); proKante.set(t.kante, e)
  }
  const liste = [...proKante.entries()].map(([k, e]) => ({ k, nz: e.nz, x: e.x / e.n, laenge: Math.max(...e.laengeJeLage.values()) }))
  const lang = liste.filter((e) => e.laenge >= 3)
  const pool = lang.length ? lang : liste
  const maxNz = Math.max(...pool.map((e) => e.nz))
  if (maxNz < 0.3) return undefined // keine Kante zeigt nach vorne: bisherige Regel (längste Kante)
  const vorn = pool.filter((e) => e.nz >= maxNz - 0.25)
  vorn.sort((a, b) => b.x - a.x || b.laenge - a.laenge)
  return vorn[0].k
}

export function calculateLevels(
  buildingHeightM: number,
  system: GeruestSystem,
  groundOffsetM: number = 0,
  /** > 0: oberster Belag höchstens so weit unter `buildingHeightM` (abrunden statt aufrunden), mindestens eine Lage */
  belagUnterKanteM: number = 0
): { levels: number; levelHeightM: number; levelsData: { index: number; bottomY: number; topY: number }[] } {
  const rasterH = system.rasterHoeheM
  const levels = belagUnterKanteM > 0
    ? Math.max(1, Math.floor((buildingHeightM - belagUnterKanteM) / rasterH + 1e-6))
    : Math.max(1, Math.ceil(buildingHeightM / rasterH))
  const levelsData: { index: number; bottomY: number; topY: number }[] = []
  for (let i = 0; i < levels; i++) {
    const bottomY = groundOffsetM + i * rasterH
    const topY = bottomY + rasterH
    levelsData.push({ index: i, bottomY: parseFloat(bottomY.toFixed(2)), topY: parseFloat(topY.toFixed(2)) })
  }
  return { levels, levelHeightM: rasterH, levelsData }
}

// ============================================================
// SEITEN-GEOMETRIE (Umfassungsgerüst)
// Alle Bauteile eines Feldes werden in einem lokalen "Vorne"-Koordinatensystem
// erzeugt (Länge entlang x, nach außen +z). Für Hinten/Links/Rechts wird das
// Ergebnis um das Gebäude gedreht (Hinten 180°, Links -90°, Rechts +90°),
// damit Geländer außen, Beläge richtig herum und alle Seiten am Haus liegen.
// Das Gebäude ist in der Szene um 0,5 m nach hinten versetzt gezeichnet
// (Vorderkante z = -0,5) – darum rechnen wir mit Lv = L + 1 und Wv = W + 1.
// ============================================================
type SeitenId = 'front' | 'back' | 'left' | 'right'
interface SeitenRahmen {
  yaw: number
  /** true = keine Verschiebung/Drehung nötig (Vorderseite) */
  identitaet: boolean
  toLocal: (x: number, z: number) => [number, number]
  toWorld: (lx: number, lz: number) => [number, number]
}
export function seitenRahmen(side: SeitenId, building: { lengthM: number; widthM?: number }): SeitenRahmen {
  const Lv = (building.lengthM || 0) + 1
  const Wv = (building.widthM || 0) + 1
  switch (side) {
    case 'back':
      return { yaw: Math.PI, identitaet: false, toLocal: (x, z) => [-x, -z - Wv], toWorld: (lx, lz) => [-lx, -lz - Wv] }
    case 'left':
      return { yaw: -Math.PI / 2, identitaet: false, toLocal: (x, z) => [z + Wv / 2, -x - Lv / 2], toWorld: (lx, lz) => [-(lz + Lv / 2), lx - Wv / 2] }
    case 'right':
      return { yaw: Math.PI / 2, identitaet: false, toLocal: (x, z) => [-(z + Wv / 2), x - Lv / 2], toWorld: (lx, lz) => [lz + Lv / 2, -lx - Wv / 2] }
    default:
      return { yaw: 0, identitaet: true, toLocal: (x, z) => [x, z], toWorld: (lx, lz) => [lx, lz] }
  }
}

/**
 * Rahmen mit frei gewähltem Ursprung (px, pz) und Drehwinkel yaw (Umriss-Modus).
 * Lokal: x entlang der Kante, +z nach außen. Die Welt-Richtung von lokal-x ist
 * (cos yaw, -sin yaw) und von lokal-z (sin yaw, cos yaw).
 */
export function rahmenAnPunkt(px: number, pz: number, yaw: number): SeitenRahmen {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  return {
    yaw,
    identitaet: false,
    toLocal: (x, z) => [(x - px) * c - (z - pz) * s, (x - px) * s + (z - pz) * c],
    toWorld: (lx, lz) => [px + lx * c + lz * s, pz - lx * s + lz * c],
  }
}

/** Rahmen eines Feldes: im Umriss-Modus um das Feld selbst, sonst nach Seite. */
export function feldRahmen(field: { side: SeitenId; positionX: number; positionZ: number; yaw?: number; kante?: number }, building: { lengthM: number; widthM?: number }): SeitenRahmen {
  if (field.kante !== undefined && field.yaw !== undefined) return rahmenAnPunkt(field.positionX, field.positionZ, field.yaw)
  return seitenRahmen(field.side, building)
}

/** Dreht eine Euler-Rotation (XYZ) zusätzlich um die Hochachse (yaw). */
function eulerMitYaw(rot: [number, number, number], yaw: number): [number, number, number] {
  if (!yaw) return rot
  const c1 = Math.cos(rot[0] / 2), s1 = Math.sin(rot[0] / 2)
  const c2 = Math.cos(rot[1] / 2), s2 = Math.sin(rot[1] / 2)
  const c3 = Math.cos(rot[2] / 2), s3 = Math.sin(rot[2] / 2)
  const b = {
    x: s1 * c2 * c3 + c1 * s2 * s3,
    y: c1 * s2 * c3 - s1 * c2 * s3,
    z: c1 * c2 * s3 + s1 * s2 * c3,
    w: c1 * c2 * c3 - s1 * s2 * s3,
  }
  const a = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }
  const q = {
    x: a.x * b.w + a.w * b.x + a.y * b.z - a.z * b.y,
    y: a.y * b.w + a.w * b.y + a.z * b.x - a.x * b.z,
    z: a.z * b.w + a.w * b.z + a.x * b.y - a.y * b.x,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  }
  const m11 = 1 - 2 * (q.y * q.y + q.z * q.z)
  const m12 = 2 * (q.x * q.y - q.z * q.w)
  const m13 = 2 * (q.x * q.z + q.y * q.w)
  const m22 = 1 - 2 * (q.x * q.x + q.z * q.z)
  const m23 = 2 * (q.y * q.z - q.x * q.w)
  const m32 = 2 * (q.y * q.z + q.x * q.w)
  const m33 = 1 - 2 * (q.x * q.x + q.y * q.y)
  const ey = Math.asin(Math.max(-1, Math.min(1, m13)))
  if (Math.abs(m13) < 0.9999999) return [Math.atan2(-m23, m33), ey, Math.atan2(-m12, m11)]
  return [Math.atan2(m32, m22), ey, 0]
}

/** Lokales Bauteil (Vorne-System) ins Szenen-System der Seite übertragen. */
function bauteilInWelt(c: ScaffoldComponent3D, rahmen: SeitenRahmen): void {
  if (rahmen.identitaet) return
  const [wx, wz] = rahmen.toWorld(c.position[0], c.position[2])
  c.position = [wx, c.position[1], wz]
  c.rotation = eulerMitYaw(c.rotation, rahmen.yaw)
}

const gleicherPlatz = (a: { positionX: number; positionZ: number }, b: { positionX: number; positionZ: number }, tol: number): boolean =>
  Math.abs(a.positionX - b.positionX) < tol && Math.abs(a.positionZ - b.positionZ) < tol

export function generateScaffoldComponents(model: CADModel): ScaffoldComponent3D[] {
  const components: ScaffoldComponent3D[] = []
  const { system, fields, levels, building } = model
  if (!system) return components

  const colorFrame = '#3b82f6'
  const colorDeck = '#f59e0b'
  const colorRailing = '#ef4444'
  const colorDiagonal = '#8b5cf6'
  const colorFoot = '#6b7280'
  const colorAnchor = '#10b981'
  const colorBoard = '#d97706'
  const colorNet = '#06b6d4'
  const colorStair = '#84cc16'
  const colorConsole = '#f43f5e'
  const colorRoof = '#f97316'
  const colorLoadPlate = '#78716c'
  const colorCorner = '#6366f1'

  // Gruppiere Felder nach Seite und Lage
  const fieldsBySide = new Map<string, ScaffoldField[]>()
  fields.forEach(f => {
    const key = `${f.side}-${f.levelIndex}`
    if (!fieldsBySide.has(key)) fieldsBySide.set(key, [])
    fieldsBySide.get(key)!.push(f)
  })

  // === TREPPEN-PLAN (Außentreppe) ===
  // Wie in der Praxis steht die Treppe VOR dem Gerüst und gehört nicht zu ihm: das
  // Gerüst bleibt vollständig (Belag, Geländer). Der Treppenturm ist genau ein Gerüstfeld
  // lang (steile Läufe), hat je Lage einen Lauf (alle in dieselbe Richtung) und auf jeder
  // Lage Podeste an beiden Enden, von denen man durch Lücken im Geländer auf den Belag
  // des Gerüsts tritt.
  const TREPPEN_BREITE_M = 0.65
  const TREPPEN_ABSTAND_M = 0.05 // Lücke zwischen Belag-Außenkante und Treppe
  // Treppenseite: Rechteck = Vorderseite; Umriss = die längste Kante
  const kantenLaenge = new Map<number, number>()
  fields.forEach((f) => { if (f.kante !== undefined && f.levelIndex === 0) kantenLaenge.set(f.kante, (kantenLaenge.get(f.kante) ?? 0) + f.lengthM) })
  let treppenKante: number | undefined
  kantenLaenge.forEach((len, k) => { if (treppenKante === undefined || len > (kantenLaenge.get(treppenKante) ?? 0) + 1e-9) treppenKante = k })
  // Standardplatz „vorne rechts“: Umriss = die Kante, deren Außenseite nach vorne (+z) zeigt, bei mehreren die am weitesten rechts liegende
  // (nur Kanten mit mindestens einem Feld an ihrer untersten Lage; kürzere Vorsprünge zählen erst, wenn sonst keine Kante nach vorne zeigt).
  {
    const vorne = waehleVordereKante(fields.filter((f) => f.kante !== undefined).map((f) => {
      const r = feldRahmen(f, building)
      const [ox, oz] = r.toWorld(0, 0), [nx, nz] = r.toWorld(0, 1)
      return { kante: f.kante as number, levelIndex: f.levelIndex, lengthM: f.lengthM, x: f.positionX, nz: (nz - oz) / Math.max(1e-9, Math.hypot(nx - ox, nz - oz)) }
    }))
    if (vorne !== undefined) treppenKante = vorne
  }
  // Reserve (nur wenn oben keine Kante gefunden wurde): längste Kante nach der jeweils untersten vorhandenen Lage. Greift nicht, wo es heute schon eine Treppe gibt.
  if (treppenKante === undefined) treppenKante = waehleTreppenKanteReserve(fields)
  const erzwungenesFeld = building.geruestOptionen?.treppeFeldId ? fields.find((f) => f.id === building.geruestOptionen?.treppeFeldId) : undefined
  const istTreppenFeld = (f: ScaffoldField): boolean => erzwungenesFeld ? f.side === erzwungenesFeld.side && f.kante === erzwungenesFeld.kante : f.side === 'front' && (f.kante === undefined || f.kante === treppenKante)
  // Am Hang kann die unterste Lage der Treppenseite fehlen (liegt unter dem Gelände): die Treppe beginnt an der untersten vorhandenen Lage
  const treppeU = fields.reduce((m, f) => (istTreppenFeld(f) ? Math.min(m, f.levelIndex) : m), Infinity)
  const treppeUnten = Number.isFinite(treppeU) ? treppeU : 0
  const treppenFelder0 = fields.filter((f) => istTreppenFeld(f) && f.levelIndex === treppeUnten).sort((a, b) => a.index - b.index)
  const warnEinmal = (code: string, type: CADWarning['type'], message: string) => {
    if (!model.warnings.some((w) => w.code === code)) model.warnings.push({ type, code, message })
  }
  const treppeAktiv = building.geruestOptionen?.treppe !== false
  const treppeIm = !!building.geruestOptionen?.treppeImFeld
  let stairSpan: { a: ScaffoldField; b: ScaffoldField; lagen: number } | undefined
  if (treppeAktiv && treppenFelder0.length > 0) {
    // bevorzugt etwas von der Ecke weg: das zweite Feld der Kante, sonst das erste.
    // Felder vor einer Tür (Durchgang) werden übersprungen – dort wird gegangen, nicht die Treppe gestellt.
    const frei = treppenFelder0.filter((f) => !f.durchgang)
    const kandidaten = frei.length > 0 ? frei : treppenFelder0
    const entlangRechts = (f: ScaffoldField): number => {
      // x im Feldrahmen der Treppenseite: je größer, desto weiter rechts (Betrachtung von vorne)
      return f.kante === undefined ? f.positionX : f.positionX
    }
    // Die Treppe soll möglichst bis ganz nach oben führen: unter den Kandidaten gewinnt das Feld mit den meisten
    // durchgehenden Lagen; bei Gleichstand gilt die bisherige Vorliebe (zweites Feld, dann erstes, dann die übrigen).
    const lagenAn = (f: ScaffoldField): number => {
      let n = 0
      while (n < levels.length - treppeUnten && fields.some((g) => istTreppenFeld(g) && g.levelIndex === treppeUnten + n && gleicherPlatz(g, f, 0.01))) n++
      return n
    }
    // Standardplatz vorne rechts: das zweite Feld von rechts (nicht direkt an der Ecke), sonst das rechteste, dann die übrigen von rechts nach links.
    // Rechts = größeres x der Gerüstseite (Vorderseite) bzw. des Feldrahmens der Kante.
    const rechtsZuerst = [...kandidaten].sort((a, b) => entlangRechts(b) - entlangRechts(a))
    const reihenfolge = [rechtsZuerst[1], rechtsZuerst[0], ...rechtsZuerst.slice(2)].filter((f): f is ScaffoldField => !!f)
    let feld = reihenfolge[0]
    let bestLagen = lagenAn(feld)
    for (const f of reihenfolge) { const n = lagenAn(f); if (n > bestLagen) { feld = f; bestLagen = n } }
    // Von Hand gesetzt: genau an dem gewählten Feld (auch vor einer Tür), nicht an der Standardstelle
    if (erzwungenesFeld) feld = treppenFelder0.find((f) => gleicherPlatz(f, erzwungenesFeld, 0.01)) ?? erzwungenesFeld
    stairSpan = { a: feld, b: feld, lagen: 0 }
    if (treppenFelder0.some((f) => f.durchgang)) {
      const alleRechts = [...treppenFelder0].sort((x, y) => entlangRechts(y) - entlangRechts(x))
      const standard = alleRechts[1] ?? alleRechts[0]
      if (frei.length === 0) model.warnings.push({ type: 'warning', code: 'TREPPE_VOR_TUER', message: 'Alle Felder der Treppenseite liegen vor einer Tür: die Treppe steht trotzdem dort. Bitte Türen oder Treppenseite prüfen.' })
      else if (standard.durchgang) model.warnings.push({ type: 'info', code: 'TREPPE_VERSETZT', message: 'Die Treppe wurde von ihrer üblichen Stelle weg versetzt, weil dort eine Tür liegt (Durchgang).' })
    }
  }
  if (stairSpan) {
    const { a, b } = stairSpan
    let lagen = 0
    while (lagen < levels.length - treppeUnten &&
      fields.some((f) => istTreppenFeld(f) && f.levelIndex === treppeUnten + lagen && gleicherPlatz(f, a, 0.01)) &&
      fields.some((f) => istTreppenFeld(f) && f.levelIndex === treppeUnten + lagen && gleicherPlatz(f, b, 0.01))) lagen++
    stairSpan.lagen = lagen
    if (lagen === 0) stairSpan = undefined
    else if (lagen < levels.length - treppeUnten) warnEinmal('TREPPE_ENDET', 'info', `Die Treppe führt bis Lage ${lagen}: darüber fehlen die Gerüstfelder an ihrer Stelle. Weiter oben bitte einen Zugang von Hand ergänzen.`)
  }
  // Die automatische Treppe ist an, es entsteht aber keine: nicht still bleiben, sondern den Grund nennen
  if (treppeAktiv && !stairSpan) {
    warnEinmal('TREPPE_FEHLT', 'warning', treppenFelder0.length === 0
      ? `Die automatische Treppe fehlt: Auf der Treppenseite gibt es kein Gerüstfeld (Seite nicht eingerüstet oder Feld entfernt). Bitte eine Treppe von Hand setzen oder die Seite einrüsten. Felder je Kante: ${[...new Set(fields.map((f) => f.kante ?? 'vorne'))].map((k) => `${k === 'vorne' ? 'vorne' : `Kante ${Number(k) + 1}`} ${fields.filter((f) => (f.kante ?? 'vorne') === k).length}`).join(', ') || 'keine'}.`
      : 'Die automatische Treppe fehlt: An der vorgesehenen Stelle liegt keine durchgehende Lage. Bitte eine Treppe von Hand setzen.')
  }
  // Durchgänge im Geländer: Feld-ID (in der jeweiligen Lage) → Durchgang am linken und/oder rechten Feldende.
  // Alle Läufe steigen von links nach rechts: auf jeder Lage endet ein Lauf am rechten Podest (Durchgang rechts)
  // und der nächste beginnt am linken Podest (Durchgang links, außer auf der obersten Lage).
  const durchgang = new Map<string, { links: boolean; rechts: boolean }>()
  if (stairSpan) {
    for (let j = 0; j < stairSpan.lagen; j++) {
      const feldJ = fields.find((f) => istTreppenFeld(f) && f.levelIndex === treppeUnten + j && gleicherPlatz(f, stairSpan!.a, 0.01))
      if (feldJ) durchgang.set(feldJ.id, { links: j % 2 === 1, rechts: j % 2 === 0 }) // Zickzack: gerade Läufe enden rechts, ungerade links
    }
    if (treppeIm) warnEinmal('TREPPE_IM_FELD', 'info', 'Die Treppe steht im Gerüstfeld: Der Belag des Treppenfelds entfällt auf den Lagen, die sie durchläuft; die Podeste liegen bündig an den Enden. Die Läufe sind dort steiler als bei einer Treppe vor dem Gerüst. Standsicherheit und Aussteifung sind in der Statik zu prüfen.')
    else warnEinmal('TREPPE_AUSSEN', 'info', 'Die Treppe steht als Außentreppe vor dem Gerüst (ein Feld lang, Läufe im Zickzack; auf jeder Lage ein Podest mit Durchgang zum Gerüstbelag am jeweiligen Ende). Anschluss an das Gerüst und Standsicherheit der Treppe sind in der Statik zu prüfen.')
  }

  // Dachrand-Schutz nur bei Flachdach und einheitlicher Gebäudehöhe (keine Stufen)
  const dachrandSchutz = !!building.dachrandSchutz && building.roofForm === 'flachdach' && !hatGeradeAbschnitte(building)

  // Durchgang über mehrere Felder: zwischen zwei benachbarten Durchgangsfeldern stehen weder Rahmen noch Fußplatten
  // (sie stünden mitten im Türdurchgang); der Durchgangsrahmen-Binder jedes Feldes überbrückt die Lücke.
  const entlang = (f: ScaffoldField): number => feldEntlangFassade(f.side, f.positionX, f.positionZ, building)
  const dgNachbar = (f: ScaffoldField, richtung: -1 | 1): boolean => {
    if (!f.durchgang) return false
    const grenze = entlang(f) + richtung * f.lengthM / 2
    return fields.some((g) => g.id !== f.id && g.durchgang && g.side === f.side && g.levelIndex === f.levelIndex && Math.abs(entlang(g) - richtung * g.lengthM / 2 - grenze) < 0.05)
  }

  // Lage einer Seite: bei Hang hat jede Seite ihren eigenen Fußpunkt (Lagen-Kennung `level-<seite>-<nr>`)
  const lage = (sd: string, idx: number) => levels.find((l) => l.index === idx && l.id === `level-${sd}-${idx}`) ?? levels.find((l) => l.index === idx)
  // === BASIS-BAUTEILE (pro Feld) ===
  fields.forEach((field) => {
    const { lengthM, widthM, levelIndex, side } = field
    const level = lage(side, levelIndex)
    if (!level) return
    // Lokale Position im Vorne-System; am Ende der Schleife wird gedreht.
    const rahmen = feldRahmen(field, building)
    const [positionX, positionZ] = rahmen.toLocal(field.positionX, field.positionZ)
    const ersterIdx = components.length
    const yBottom = level.bottomY
    const yTop = level.topY
    const levelH = level.heightM

    // Rahmen links + rechts
    const dgLinks = dgNachbar(field, -1), dgRechts = dgNachbar(field, 1)
    if (!dgLinks) components.push({ id: `frame-${field.id}-left`, type: 'frame', articleNumber: getFrameArticle(lengthM), name: `Rahmen ${lengthM}m`, position: [positionX - lengthM / 2 + 0.02, yBottom + levelH / 2, positionZ], rotation: [0, 0, 0], scale: [0.073, levelH, 0.04], rahmenBreiteM: widthM, color: colorFrame, fieldId: field.id, levelId: level.id })
    if (!dgRechts) components.push({ id: `frame-${field.id}-right`, type: 'frame', articleNumber: getFrameArticle(lengthM), name: `Rahmen ${lengthM}m`, position: [positionX + lengthM / 2 - 0.02, yBottom + levelH / 2, positionZ], rotation: [0, 0, 0], scale: [0.073, levelH, 0.04], rahmenBreiteM: widthM, color: colorFrame, fieldId: field.id, levelId: level.id })

    // Randfeld neben einer Türöffnung: zweiter Rahmen am Rand der Öffnung und zusätzliche Diagonale
    if (field.verstaerkt) {
      const rahmenArt = getFrameArticle(lengthM)
      const verst = (seite: 'minus' | 'plus') => {
        const vorz = seite === 'minus' ? -1 : 1
        components.push({ id: `frame-${field.id}-verst-${seite}`, type: 'frame', articleNumber: rahmenArt, name: `Verstärkungsrahmen Tür ${lengthM}m`, position: [positionX + vorz * (lengthM / 2 - 0.16), yBottom + levelH / 2, positionZ], rotation: [0, 0, 0], scale: [0.073, levelH, 0.04], rahmenBreiteM: widthM, color: colorFrame, fieldId: field.id, levelId: level.id })
      }
      if (field.verstaerkt.minus) verst('minus')
      if (field.verstaerkt.plus) verst('plus')
      const diagLenV = Math.sqrt(lengthM * lengthM + levelH * levelH)
      components.push({ id: `diagonal-${field.id}-verst`, type: 'diagonal', articleNumber: getDiagonalArticle(lengthM), name: `Verstärkungsdiagonale Tür ${lengthM}m`, position: [positionX, yBottom + levelH / 2, positionZ], rotation: [0, 0, -Math.atan2(levelH, lengthM)], scale: [0.03, diagLenV, 0.03], color: colorDiagonal, fieldId: field.id, levelId: level.id })
    }

    // Querriegel
    if (!field.durchgang) components.push({ id: `rail-${field.id}-bottom`, type: 'frame', articleNumber: 'QR-001', name: 'Querriegel', position: [positionX, yBottom + 0.05, positionZ], rotation: [0, 0, 0], scale: [lengthM, 0.04, 0.04], color: colorFrame, fieldId: field.id, levelId: level.id })
    if (!(field.durchgang && !field.durchgangOben)) components.push({ id: `rail-${field.id}-top`, type: 'frame', articleNumber: 'QR-001', name: 'Querriegel', position: [positionX, yTop - 0.05, positionZ], rotation: [0, 0, 0], scale: [lengthM, 0.04, 0.04], color: colorFrame, fieldId: field.id, levelId: level.id })

    // Arbeitsbühne – im Treppenfeld entfällt der Belag ganz (der Lauf nimmt das Feld ein,
    // Austritt auf den Belag des Nachbarfelds).
    if (!(treppeIm && durchgang.has(field.id))) {
      components.push({ id: `deck-${field.id}`, type: 'deck', articleNumber: getDeckArticle(lengthM), name: `Arbeitsbühne ${lengthM}m`, position: [positionX, yTop, positionZ + widthM / 2 - 0.02], rotation: [-Math.PI / 2, 0, 0], scale: [lengthM - 0.05, widthM - 0.05, 0.02], color: colorDeck, fieldId: field.id, levelId: level.id })
    }

    // Geländer
    {
      // Durchgang zur Außentreppe: Geländer am Podest-Ende um die Podestlänge kürzen
      const dg = treppeIm ? undefined : durchgang.get(field.id) // im Feld liegt der Zugang in Feldlängsrichtung: Außengeländer bleibt geschlossen
      const dgL = dg?.links ? TREPPEN_PODEST_M : 0
      const dgR = dg?.rechts ? TREPPEN_PODEST_M : 0
      const railLen = Math.max(0.3, lengthM - dgL - dgR)
      const railX = positionX + (dgL - dgR) / 2
      components.push({ id: `railing-${field.id}-top`, type: 'railing', articleNumber: getRailingArticle(lengthM), name: `Geländer ${lengthM}m`, position: [railX, yTop + 0.5, positionZ + widthM - 0.045], rotation: [0, 0, 0], scale: [railLen, 1.0, 0.04], color: colorRailing, fieldId: field.id, levelId: level.id })
    }

    // Durchgang vor einer Tür: Durchgangsrahmen-Binder trägt die Lage darüber (Preis/Gewicht aus dem Lager)
    if (field.durchgang && field.durchgangOben) {
      components.push({ id: `durchgang-${field.id}`, type: 'frame', articleNumber: DURCHGANG_ARTIKELNUMMER, name: 'Durchgangsrahmen-Binder (Tür)', position: [positionX, yTop - 0.25, positionZ], rotation: [0, 0, 0], scale: [lengthM, 0.4, 0.06], color: '#0ea5e9', fieldId: field.id, levelId: level.id })
    }

    // Diagonalen (alternierend) – im Durchgang vor einer Tür entfällt die Diagonale
    if (levelIndex % 2 === 0 && !field.durchgang) {
      const diagLen = Math.sqrt(lengthM * lengthM + levelH * levelH)
      components.push({ id: `diagonal-${field.id}`, type: 'diagonal', articleNumber: getDiagonalArticle(lengthM), name: `Diagonale ${lengthM}m`, position: [positionX, yBottom + levelH / 2, positionZ], rotation: [0, 0, Math.atan2(levelH, lengthM)], scale: [0.03, diagLen, 0.03], color: colorDiagonal, fieldId: field.id, levelId: level.id })
    }

    // Fußplatten (nur unterste Lage). Am Hang steht das unterste Feld einer Spalte mit Ausgleichsstiel und Fußspindel auf dem Gelände.
    if (field.fuss) {
      const fu = field.fuss
      const spArt = fu.spindel80 ? 'FS-080' : 'FS-060'
      const spName = fu.spindel80 ? 'Fußspindel 80 (Auszug bis 0,55 m)' : 'Fußspindel 60 (Auszug bis 0,41 m)'
      const agArt = `AG-${String(Math.round(fu.stielM * 100)).padStart(3, '0')}`
      const agName = `Ausgleichsstiel ${fu.stielM.toFixed(2).replace('.', ',')} m`
      // Ständer links/rechts im lokalen Seitenrahmen → Feldanfang/-ende in Richtung der Geländelinie
      const rfSeite = seitenRahmen(field.side, building)
      const [lwx, lwz] = rfSeite.toWorld(-1, 0), [rwx, rwz] = rfSeite.toWorld(1, 0)
      const linksIstVon = field.kante !== undefined || feldEntlangFassade(field.side, lwx, lwz, building) < feldEntlangFassade(field.side, rwx, rwz, building)
      const teilFuer = (tag: string): AusgleichTeil => {
        const vonSeite = tag.startsWith('left') === linksIstVon
        const aussen = tag.endsWith('-aussen') ? (vonSeite ? fu.vonAussen : fu.bisAussen) : undefined
        return aussen ?? (vonSeite ? fu.von : fu.bis) ?? fu
      }
      const fuesse: [string, number, number][] = [['left', -lengthM / 2 + 0.02, 0], ['right', lengthM / 2 - 0.02, 0], ['left-aussen', -lengthM / 2 + 0.02, widthM - 0.075], ['right-aussen', lengthM / 2 - 0.02, widthM - 0.075]]
      fuesse.forEach(([tag, dx, dz]) => {
        if ((tag.startsWith('left') && dgLinks) || (tag.startsWith('right') && dgRechts)) return
        const fp = teilFuer(tag)
        const spArtP = fp.spindel80 ? 'FS-080' : 'FS-060'
        const spNameP = fp.spindel80 ? 'Fußspindel 80 (Auszug bis 0,55 m)' : 'Fußspindel 60 (Auszug bis 0,41 m)'
        const agArtP = `AG-${String(Math.round(fp.stielM * 100)).padStart(3, '0')}`
        const agNameP = `Ausgleichsstiel ${fp.stielM.toFixed(2).replace('.', ',')} m`
        // Zusatzrahmen unter der Achse (tiefes Gelände): ein Stellrahmen je Achse (am inneren Ständer geführt, trägt innen und außen);
        // Stiel und Spindel beginnen erst darunter
        const rahmenM = fp.rahmenM ?? 0
        const yAb = yBottom - rahmenM
        if (rahmenM > 0 && !tag.endsWith('-aussen')) components.push({ id: `zusatzrahmen-${field.id}-${tag}`, type: 'frame', articleNumber: getFrameArticle(lengthM), name: `Rahmen ${lengthM}m`, position: [positionX + dx, yBottom - rahmenM / 2, positionZ], rotation: [0, 0, 0], scale: [0.073, rahmenM, 0.04], rahmenBreiteM: widthM, color: colorFrame, fieldId: field.id, levelId: level.id })
        const yStielUnten = yAb - fp.stielM
        // Stiel und Spindel-Auszug werden als ein durchgehender Pfosten bis zur Fußplatte gezeichnet (Stückliste: beide Teile getrennt)
        const pfostenH = fp.stielM + fp.spindelM
        if (fp.stielM > 0) components.push({ id: `ausgleich-${field.id}-${tag}`, type: 'ausgleich', articleNumber: agArtP, name: agNameP, position: [positionX + dx, yAb - pfostenH / 2, positionZ + dz], rotation: [0, 0, 0], scale: [0.05, pfostenH, 0.05], color: colorFoot, fieldId: field.id, levelId: level.id })
        if (fp.stielM <= 0 && fp.spindelM > 0.01) components.push({ id: `spindelschaft-${field.id}-${tag}`, type: 'ausgleich', articleNumber: spArtP, name: spNameP, extern: true, position: [positionX + dx, yAb - fp.spindelM / 2, positionZ + dz], rotation: [0, 0, 0], scale: [0.04, fp.spindelM, 0.04], color: colorFoot, fieldId: field.id, levelId: level.id }) // nur Darstellung, nicht in der Stückliste
        components.push({ id: `spindel-${field.id}-${tag}`, type: 'footplate', articleNumber: spArtP, name: spNameP, position: [positionX + dx, yStielUnten - fp.spindelM - 0.02, positionZ + dz], rotation: [0, 0, 0], scale: [0.15, 0.04, 0.15], color: colorFoot, fieldId: field.id, levelId: level.id })
      })
      // Tiefe Lücke bis zum Gelände: der Stiel-Abschnitt braucht wie eine Lage Riegel (innen/außen) und ab 1 m Höhe eine Diagonale
      const gapM = Math.max(fu.von || fu.bis ? 0 : ausgleichHoeheM(fu), ausgleichHoeheM(fu.von), ausgleichHoeheM(fu.bis), ausgleichHoeheM(fu.vonAussen), ausgleichHoeheM(fu.bisAussen))
      if (gapM >= 0.5 && !field.durchgang) {
        const yR = yBottom - gapM + 0.5
        ;[0, widthM - 0.075].forEach((dz, k) => components.push({ id: `ausgleich-riegel-${field.id}-${k}`, type: 'frame', articleNumber: 'QR-001', name: 'Querriegel', position: [positionX, yR, positionZ + dz], rotation: [0, 0, 0], scale: [lengthM, 0.04, 0.04], color: colorFrame, fieldId: field.id, levelId: level.id }))
        const hD = yBottom - yR
        if (hD >= 0.5) {
          const dl = Math.sqrt(lengthM * lengthM + hD * hD)
          components.push({ id: `ausgleich-diagonale-${field.id}`, type: 'diagonal', articleNumber: getDiagonalArticle(lengthM), name: `Diagonale ${lengthM}m`, position: [positionX, yR + hD / 2, positionZ], rotation: [0, 0, Math.atan2(hD, lengthM)], scale: [0.03, dl, 0.03], color: colorDiagonal, fieldId: field.id, levelId: level.id })
        }
        // Ab 1 m Höhe über dem Gelände ist der Stiel-Abschnitt eine Anfangslage: Belag und Geländer auf Höhe der Rahmenunterkante,
        // sonst stünde über dem Boden eine Lücke ohne Arbeitsplatz (Zugang dorthin: Leiter, nicht Teil des Modells)
        if (gapM >= 1.0 && !(treppeIm && durchgang.has(field.id))) {
          components.push({ id: `ausgleich-deck-${field.id}`, type: 'deck', articleNumber: getDeckArticle(lengthM), name: `Arbeitsbühne ${lengthM}m`, position: [positionX, yBottom, positionZ + widthM / 2 - 0.02], rotation: [-Math.PI / 2, 0, 0], scale: [lengthM - 0.05, widthM - 0.05, 0.02], color: colorDeck, fieldId: field.id, levelId: level.id })
          components.push({ id: `ausgleich-board-${field.id}`, type: 'board', articleNumber: 'BB-001', name: `Bordbrett ${lengthM}m`, position: [positionX, yBottom + 0.105, positionZ + widthM - 0.06], rotation: [0, 0, 0], scale: [lengthM, 0.19, 0.02], color: colorBoard, fieldId: field.id, levelId: level.id })
          components.push({ id: `ausgleich-gelaender-${field.id}`, type: 'railing', articleNumber: getRailingArticle(lengthM), name: `Geländer ${lengthM}m`, position: [positionX, yBottom + 0.5, positionZ + widthM - 0.045], rotation: [0, 0, 0], scale: [lengthM, 1.0, 0.04], color: colorRailing, fieldId: field.id, levelId: level.id })
        }
      }
    } else if (levelIndex === 0) {
      if (!dgLinks) components.push({ id: `foot-${field.id}-left`, type: 'footplate', articleNumber: 'FP-001', name: 'Fußplatte', position: [positionX - lengthM / 2 + 0.02, yBottom - 0.02, positionZ], rotation: [0, 0, 0], scale: [0.15, 0.04, 0.15], color: colorFoot, fieldId: field.id, levelId: level.id })
      if (!dgRechts) components.push({ id: `foot-${field.id}-right`, type: 'footplate', articleNumber: 'FP-001', name: 'Fußplatte', position: [positionX + lengthM / 2 - 0.02, yBottom - 0.02, positionZ], rotation: [0, 0, 0], scale: [0.15, 0.04, 0.15], color: colorFoot, fieldId: field.id, levelId: level.id })
      // Außenstützen des Rahmens (Rahmenbreite abzüglich Rand): eigene Fußplatten
      if (!dgLinks) components.push({ id: `foot-${field.id}-left-aussen`, type: 'footplate', articleNumber: 'FP-001', name: 'Fußplatte', position: [positionX - lengthM / 2 + 0.02, yBottom - 0.02, positionZ + widthM - 0.075], rotation: [0, 0, 0], scale: [0.15, 0.04, 0.15], color: colorFoot, fieldId: field.id, levelId: level.id })
      if (!dgRechts) components.push({ id: `foot-${field.id}-right-aussen`, type: 'footplate', articleNumber: 'FP-001', name: 'Fußplatte', position: [positionX + lengthM / 2 - 0.02, yBottom - 0.02, positionZ + widthM - 0.075], rotation: [0, 0, 0], scale: [0.15, 0.04, 0.15], color: colorFoot, fieldId: field.id, levelId: level.id })
    }

    // Kupplungen
    if (!dgLinks) components.push({ id: `coupling-${field.id}-1`, type: 'coupling', articleNumber: 'KU-001', name: 'Kupplung', position: [positionX - lengthM / 2 + 0.02, yTop, positionZ], rotation: [0, 0, 0], scale: [0.05, 0.05, 0.05], color: colorFrame, fieldId: field.id, levelId: level.id })
    if (!dgRechts) components.push({ id: `coupling-${field.id}-2`, type: 'coupling', articleNumber: 'KU-001', name: 'Kupplung', position: [positionX + lengthM / 2 - 0.02, yTop, positionZ], rotation: [0, 0, 0], scale: [0.05, 0.05, 0.05], color: colorFrame, fieldId: field.id, levelId: level.id })

    // Bordbretter
    components.push({ id: `board-${field.id}`, type: 'board', articleNumber: 'BB-001', name: `Bordbrett ${lengthM}m`, position: [positionX, yTop + 0.105, positionZ + widthM - 0.06], rotation: [0, 0, 0], scale: [lengthM, 0.19, 0.02], color: colorBoard, fieldId: field.id, levelId: level.id })

    // Dachrand-Absturzschutz (optional, nur Flachdach, nicht bei gestuften Gebäuden):
    // auf der obersten Lage ein zusätzliches Geländer, dessen Handlauf 1,0 m über der
    // Dachkante bzw. dem Belag (je nachdem, was höher liegt) endet, mit Pfosten an den
    // Feldenden. ANNAHME: Maß 1,0 m – Anforderungen der Norm/BG bitte prüfen.
    if (dachrandSchutz && !fields.some((g) => g.side === side && g.levelIndex === levelIndex + 1 && Math.abs(g.positionX - field.positionX) < 0.01 && Math.abs(g.positionZ - field.positionZ) < 0.01)) {
      const basisY = Math.max(yTop, building.heightM)
      const zAussen = positionZ + widthM - 0.045
      components.push({ id: `dachrand-${field.id}`, type: 'railing', articleNumber: getRailingArticle(lengthM), name: `Dachrand-Geländer ${lengthM}m`, position: [positionX, basisY + 0.5, zAussen], rotation: [0, 0, 0], scale: [lengthM, 1.0, 0.04], color: colorRailing, fieldId: field.id, levelId: level.id })
      const pfostenH = basisY + 1.0 - yTop
      for (const [tag, sx] of [['l', -1], ['r', 1]] as const) {
        components.push({ id: `dachrand-${field.id}-pfosten-${tag}`, type: 'railing', articleNumber: 'SG-001', name: 'Dachrand-Pfosten', position: [positionX + sx * (lengthM / 2 - 0.02), yTop + pfostenH / 2, zAussen], rotation: [0, 0, 0], scale: [0.04, pfostenH, 0.04], color: colorRailing, fieldId: field.id, levelId: level.id })
      }
    }

    for (let ci = ersterIdx; ci < components.length; ci++) bauteilInWelt(components[ci], rahmen)
  })

  // === ECKFELDER (geschlossener Umlauf) ===
  // Wo zwei benachbarte Seiten (vorne/hinten + links/rechts) beide gerüstet sind,
  // bleibt zwischen den Seiten eine Lücke. Pro Lage wird sie mit einem Eckbelag,
  // einem Eckpfosten außen und zwei Geländern an den Außenkanten geschlossen.
  {
    const aktiveSeiten = new Set(fields.map((f) => f.side))
    const sw = fields[0]?.widthM ?? 0.73
    for (const fb of ['front', 'back'] as const) {
      for (const lr of ['left', 'right'] as const) {
        if (!aktiveSeiten.has(fb) || !aktiveSeiten.has(lr)) continue
        const lageIdxs = [...new Set(fields.filter((f) => f.side === fb).map((f) => f.levelIndex))]
        for (const idx of lageIdxs) {
          const level = lage(fb, idx)
          const fbF = fields.filter((f) => f.side === fb && f.levelIndex === idx)
          const lrF = fields.filter((f) => f.side === lr && f.levelIndex === idx)
          if (!level || fbF.length === 0 || lrF.length === 0) continue
          // Außenkante der Querseite (links: -x, rechts: +x) und Ende der Längsseite
          const xEnde = lr === 'left' ? Math.min(...fbF.map((f) => f.positionX - f.lengthM / 2)) : Math.max(...fbF.map((f) => f.positionX + f.lengthM / 2))
          const xAussen = lr === 'left' ? lrF[0].positionX - sw : lrF[0].positionX + sw
          const zEnde = fb === 'front' ? Math.max(...lrF.map((f) => f.positionZ + f.lengthM / 2)) : Math.min(...lrF.map((f) => f.positionZ - f.lengthM / 2))
          const zAussen = fb === 'front' ? fbF[0].positionZ + sw : fbF[0].positionZ - sw
          const dx = Math.abs(xAussen - xEnde)
          const dz = Math.abs(zAussen - zEnde)
          if (dx < 0.05 || dz < 0.05 || dx > 3 || dz > 3) continue
          const cx = (xEnde + xAussen) / 2
          const cz = (zEnde + zAussen) / 2
          const yTop = level.topY
          const idBase = `corner-${fb}-${lr}-${idx}`
          components.push({ id: `${idBase}-deck`, type: 'deck', articleNumber: 'AB-001', name: 'Eckbelag', position: [cx, yTop, cz], rotation: [-Math.PI / 2, 0, 0], scale: [dx - 0.04, dz - 0.04, 0.02], color: colorDeck, levelId: level.id })
          components.push({ id: `${idBase}-post`, type: 'frame', articleNumber: 'RA-001', name: 'Eckpfosten', position: [xAussen + (lr === 'left' ? 0.04 : -0.04), level.bottomY + level.heightM / 2, zAussen + (fb === 'front' ? -0.04 : 0.04)], rotation: [0, 0, 0], scale: [0.073, level.heightM, 0.04], color: colorFrame, levelId: level.id })
          // Geländer an den zwei Außenkanten
          components.push({ id: `${idBase}-rail-x`, type: 'railing', articleNumber: 'GE-001', name: 'Eckgeländer', position: [cx, yTop + 0.5, zAussen + (fb === 'front' ? 0.02 : -0.02)], rotation: [0, 0, 0], scale: [dx, 1.0, 0.04], color: colorRailing, levelId: level.id })
          components.push({ id: `${idBase}-rail-z`, type: 'railing', articleNumber: 'GE-001', name: 'Eckgeländer', position: [xAussen + (lr === 'left' ? -0.02 : 0.02), yTop + 0.5, cz], rotation: [0, Math.PI / 2, 0], scale: [dz, 1.0, 0.04], color: colorRailing, levelId: level.id })
          if (idx === 0) {
            components.push({ id: `${idBase}-foot`, type: 'footplate', articleNumber: 'FP-001', name: 'Fußplatte', position: [xAussen + (lr === 'left' ? 0.04 : -0.04), level.bottomY - 0.02, zAussen + (fb === 'front' ? -0.04 : 0.04)], rotation: [0, 0, 0], scale: [0.15, 0.04, 0.15], color: colorFoot, levelId: level.id })
          }
        }
      }
    }
  }

  // === ECKFELDER IM UMRISS-MODUS ===
  // An jeder Außenecke bleibt zwischen den Feldern der zwei Kanten ein Quadrat
  // (Gerüstbreite × Gerüstbreite) offen. Pro Lage wird es mit Eckbelag, Eckpfosten
  // und zwei Geländern geschlossen (exakt bei 90°, sonst eine Näherung).
  // Innenecken: die Felder überlappen sich dort leicht (siehe Warnung).
  if (model.umrissEcken && model.umrissEcken.length > 0) {
    const sw = fields[0]?.widthM ?? 0.73
    for (const ecke of model.umrissEcken) {
      if (!ecke.konvex) {
        // Rechtwinklige Innenecke: Eckstück im Quadrat zwischen den gekürzten Kantensträngen (lokal: x entlang der Kante, z nach außen; Quadrat bei x −sw…0, z 0…sw)
        if (Math.abs(ecke.innenwinkelGrad - 270) > 1) continue
        const nInnen = building.umriss?.length || 1
        const naechsteInnen = (ecke.kante + 1) % nInnen
        const rfInnen = rahmenAnPunkt(ecke.x, ecke.z, ecke.yaw)
        for (const level of levels) {
          const hatA = fields.some((f) => f.kante === ecke.kante && f.levelIndex === level.index)
          const hatB = fields.some((f) => f.kante === naechsteInnen && f.levelIndex === level.index)
          if (!hatA || !hatB) continue
          const idBase = `corner-innen-${ecke.kante}-${level.index}`
          const erster = components.length
          components.push({ id: `${idBase}-deck`, type: 'deck', articleNumber: 'AB-001', name: 'Eckbelag (Innenecke)', position: [-sw / 2, level.topY, sw / 2], rotation: [-Math.PI / 2, 0, 0], scale: [sw - 0.04, sw - 0.04, 0.02], color: colorDeck, levelId: level.id })
          components.push({ id: `${idBase}-post`, type: 'frame', articleNumber: 'RA-001', name: 'Eckpfosten (Innenecke)', position: [-(sw - 0.04), level.bottomY + level.heightM / 2, sw - 0.04], rotation: [0, 0, 0], scale: [0.073, level.heightM, 0.04], color: colorFrame, levelId: level.id })
          for (let ci = erster; ci < components.length; ci++) bauteilInWelt(components[ci], rfInnen)
        }
        continue
      }
      const naechste = (ecke.kante + 1) % (building.umriss?.length || 1)
      const rf = rahmenAnPunkt(ecke.x, ecke.z, ecke.yaw)
      for (const level of levels) {
        const feldA = fields.filter((f) => f.kante === ecke.kante && f.levelIndex === level.index).sort((a, b) => b.index - a.index)[0]
        const feldB = fields.filter((f) => f.kante === naechste && f.levelIndex === level.index).sort((a, b) => a.index - b.index)[0]
        if (!feldA || !feldB) continue
        // Ragt das letzte Feld der einen oder das erste Feld der anderen Kante (Passfeld-Überstand) in das Eckquadrat, wird der Eckbelag um diesen Überstand kürzer
        // (lokal: x entlang Kante A, z nach außen = gegen die Richtung von Kante B).
        const [lxA] = rf.toLocal(feldA.positionX, feldA.positionZ)
        const [, lzB] = rf.toLocal(feldB.positionX, feldB.positionZ)
        const ueberA = Math.min(sw, Math.max(0, lxA + feldA.lengthM / 2))
        const ueberB = Math.min(sw, Math.max(0, lzB + feldB.lengthM / 2))
        const idBase = `corner-umriss-${ecke.kante}-${level.index}`
        const yTop = level.topY
        const erster = components.length
        const eckBreiteX = sw - 0.04 - ueberA, eckBreiteZ = sw - 0.04 - ueberB
        if (eckBreiteX > 0.05 && eckBreiteZ > 0.05) components.push({ id: `${idBase}-deck`, type: 'deck', articleNumber: 'AB-001', name: 'Eckbelag', position: [(sw + ueberA) / 2, yTop, (sw + ueberB) / 2], rotation: [-Math.PI / 2, 0, 0], scale: [eckBreiteX, eckBreiteZ, 0.02], color: colorDeck, levelId: level.id })
        components.push({ id: `${idBase}-post`, type: 'frame', articleNumber: 'RA-001', name: 'Eckpfosten', position: [sw - 0.04, level.bottomY + level.heightM / 2, sw - 0.04], rotation: [0, 0, 0], scale: [0.073, level.heightM, 0.04], color: colorFrame, levelId: level.id })
        components.push({ id: `${idBase}-rail-x`, type: 'railing', articleNumber: 'GE-001', name: 'Eckgeländer', position: [sw / 2, yTop + 0.5, sw + 0.02], rotation: [0, 0, 0], scale: [sw, 1.0, 0.04], color: colorRailing, levelId: level.id })
        components.push({ id: `${idBase}-rail-z`, type: 'railing', articleNumber: 'GE-001', name: 'Eckgeländer', position: [sw + 0.02, yTop + 0.5, sw / 2], rotation: [0, Math.PI / 2, 0], scale: [sw, 1.0, 0.04], color: colorRailing, levelId: level.id })
        if (level.index === 0) {
          components.push({ id: `${idBase}-foot`, type: 'footplate', articleNumber: 'FP-001', name: 'Fußplatte', position: [sw - 0.04, level.bottomY - 0.02, sw - 0.04], rotation: [0, 0, 0], scale: [0.15, 0.04, 0.15], color: colorFoot, levelId: level.id })
        }
        for (let ci = erster; ci < components.length; ci++) bauteilInWelt(components[ci], rf)
      }
    }
  }

  // === ECKVERBINDUNGEN ===
  // Finde Eck-Felder (erstes/letztes Feld jeder Seite)
  const sideGroups = new Map<string, ScaffoldField[]>()
  fields.forEach(f => {
    if (f.kante !== undefined) return // Umriss-Modus: Ecken werden eigens erzeugt
    if (!sideGroups.has(f.side)) sideGroups.set(f.side, [])
    sideGroups.get(f.side)!.push(f)
  })

  sideGroups.forEach((sideFields, side) => {
    const uniqueLevels = [...new Set(sideFields.map(f => f.levelIndex))]
    uniqueLevels.forEach(levelIdx => {
      const levelFields = sideFields.filter(f => f.levelIndex === levelIdx)
      if (levelFields.length === 0) return
      const level = lage(side, levelIdx)
      if (!level) return

      // Erstes und letztes Feld jeder Seite bekommen Eckdiagonale
      const firstField = levelFields[0]
      const lastField = levelFields[levelFields.length - 1]

      if (firstField && lastField && firstField.id !== lastField.id) {
        // Eck-Diagonale zwischen den Seiten
        const cornerX = side === 'front' || side === 'back' ? firstField.positionX - firstField.lengthM / 2 : firstField.positionX
        const cornerZ = side === 'left' || side === 'right' ? firstField.positionZ - firstField.widthM / 2 : firstField.positionZ

        components.push({
          id: `corner-${side}-${levelIdx}`,
          type: 'corner_brace',
          articleNumber: 'EW-001',
          name: 'Eckverbindung',
          position: [cornerX, level.bottomY + level.heightM / 2, cornerZ],
          rotation: [0, side === 'front' || side === 'back' ? Math.PI / 4 : -Math.PI / 4, 0],
          scale: [0.03, level.heightM, 0.03],
          color: colorCorner,
          levelId: level.id
        })
      }
    })
  })

  // === VERANKERUNGEN ===
  model.anchors.forEach((anchor) => {
    components.push({ id: `anchor-${anchor.id}`, type: 'anchor', articleNumber: 'AN-001', name: 'Fassadenanker', position: [anchor.positionX, anchor.positionY, anchor.positionZ], rotation: eulerMitYaw([0, 0, 0], anchor.yaw ?? 0), scale: [0.08, 0.08, anchor.laengeM ?? 0.3], color: colorAnchor })
  })

  // === KONSOLEN ===
  if (building.overhangM > 0.3) {
    const topLevel = levels[levels.length - 1]
    if (topLevel) {
      const consoleCount = Math.ceil(model.fieldCount * (building.overhangM / 0.73))
      for (let i = 0; i < consoleCount; i++) {
        const field = fields[i % fields.length]
        if (!fields.some((g) => g.side === field.side && g.levelIndex === topLevel.index && Math.abs(g.positionX - field.positionX) < 0.01 && Math.abs(g.positionZ - field.positionZ) < 0.01)) continue
        const rf = feldRahmen(field, building)
        const [lx, lz] = rf.toLocal(field.positionX, field.positionZ)
        const [wx, wz] = rf.toWorld(lx, lz + field.widthM / 2 + 0.3)
        components.push({ id: `console-${i}`, type: 'console', articleNumber: 'KO-001', name: 'Konsole 0,73m', position: [wx, topLevel.topY, wz], rotation: eulerMitYaw([0, 0, 0], rf.yaw), scale: [0.73, 0.04, 0.3], color: colorConsole, levelId: topLevel.id })
      }
    }
  }

  // === BALKON-KONSOLEN (durchlaufende Balkone) ===
  // Je Lage, in der der Balkon liegt: an jeder Stütz-Stelle vor dem Balkon
  // (Felder + 1) aufgerundet(Auskragung / 0,73) Konsolen auf der Wandseite.
  {
    const gk = geschossUnterkanten(building)
    for (const b of building.balconies ?? []) {
      if (b.modus !== 'durchlaufend' || !(b.depthM > 0)) continue
      const von = b.offsetAlongM - b.widthM / 2
      const bis = b.offsetAlongM + b.widthM / 2
      const f0 = Math.min(Math.max(b.floorIndex, 0), gk.floors - 1)
      const yVon = gk.bottom(f0)
      const yBis = yVon + 1.1
      const je = Math.ceil(b.depthM / KONSOLE_BREITE_M - 1e-9) // Konsolen je Stelle
      const rf = seitenRahmen(b.side, building)
      for (const level of levels.filter((l) => l.id.startsWith(`level-${b.side}-`))) {
        if (!b.alleLagen && !(level.topY > yVon && level.bottomY < yBis)) continue
        const betroffen = level.fields
          .filter((f) => ueberdeckt(von, bis, feldEntlangFassade(f.side, f.positionX, f.positionZ, building), f.lengthM))
          .sort((a, c) => feldEntlangFassade(a.side, a.positionX, a.positionZ, building) - feldEntlangFassade(c.side, c.positionX, c.positionZ, building))
        if (betroffen.length === 0) continue
        const stellen: { lx: number; lz: number; breite: number }[] = []
        const erstes = betroffen[0]
        const [lx0, lz0] = rf.toLocal(erstes.positionX, erstes.positionZ)
        stellen.push({ lx: lx0 - erstes.lengthM / 2, lz: lz0, breite: erstes.widthM })
        for (const f of betroffen) {
          const [lx, lz] = rf.toLocal(f.positionX, f.positionZ)
          stellen.push({ lx: lx + f.lengthM / 2, lz, breite: f.widthM })
        }
        stellen.forEach((st, p) => {
          for (let j = 0; j < je; j++) {
            const [wx, wz] = rf.toWorld(st.lx, st.lz - st.breite / 2 - 0.15 - j * 0.3)
            components.push({ id: `console-balkon-${b.id}-${level.index}-${p}-${j}`, type: 'console', articleNumber: 'KO-001', name: 'Konsole 0,73m (Balkon)', position: [wx, level.topY, wz], rotation: eulerMitYaw([0, 0, 0], rf.yaw), scale: [KONSOLE_BREITE_M, 0.04, 0.3], color: colorConsole, levelId: level.id })
          }
        })
      }
    }
  }

  // === TREPPEN (Außentreppe vor dem Gerüst) ===
  if (stairSpan) {
    const { a: fa, b: fb, lagen } = stairSpan
    const rf = feldRahmen(fa, building)
    const [ax, az] = rf.toLocal(fa.positionX, fa.positionZ)
    const [bx] = rf.toLocal(fb.positionX, fb.positionZ)
    const xL = ax - fa.lengthM / 2, xR = bx + fb.lengthM / 2
    const L = xR - xL, cx = (xL + xR) / 2
    const W = treppeIm ? Math.min(TREPPEN_BREITE_M, fa.widthM - 0.08) : TREPPEN_BREITE_M
    const zS = treppeIm ? az + fa.widthM / 2 - 0.02 : az + fa.widthM - 0.045 + TREPPEN_ABSTAND_M + W / 2 // Mitte der Treppe: im Feld in der Feldmitte, sonst vor der Belag-Außenkante
    const lv = (j: number) => lage(fa.side, treppeUnten + j)!
    // Am Hang steht der Gerüstfuß unter der untersten Lage (Ausgleichsstiel + Spindel): die Treppe beginnt auf dem Gelände, nicht auf dem Belag
    const tiefe = (t?: { stielM: number; spindelM: number; rahmenM?: number }) => ausgleichHoeheM(t)
    const fussUnter = (f: ScaffoldField) => (f.fuss ? Math.max(tiefe(f.fuss), tiefe(f.fuss.von), tiefe(f.fuss.bis)) : 0)
    // Die Treppe ist ein starres Teil mit waagerechten Podesten: Sie steht am bergseitigen (höheren) Ende auf dem Gelände.
    // Die Pfosten am tieferen Ende werden bis zu ihrem Geländepunkt verlängert (Ausgleich), damit nichts im Boden steckt oder schwebt.
    const vonIstLinks = (f: ScaffoldField): boolean => {
      if (f.kante !== undefined) return true // Umriss: das lokale Feldsystem läuft von Kantenanfang (von) zu Kantenende (bis)
      const r = feldRahmen(f, building)
      const [lx, lz] = r.toWorld(-1, 0), [rx, rz] = r.toWorld(1, 0)
      return feldEntlangFassade(f.side, lx, lz, building) < feldEntlangFassade(f.side, rx, rz, building)
    }
    const tiefeEnde = (f: ScaffoldField, links: boolean, aussen = false): number => {
      if (!f.fuss) return 0
      const istVon = links === vonIstLinks(f)
      const t = (aussen ? (istVon ? f.fuss.vonAussen : f.fuss.bisAussen) : undefined) ?? (istVon ? f.fuss.von : f.fuss.bis) ?? f.fuss
      return tiefe(t)
    }
    const fussTiefe = { l: tiefeEnde(fa, true), r: tiefeEnde(fb, false) }
    // Die Treppe steht vor dem Gerüst: Ihre äußeren Pfosten stehen auf dem Gelände der Außenreihe (Umriss am Hang: außen liegt es anders als innen)
    const fussTiefeAussen = { l: tiefeEnde(fa, true, true), r: tiefeEnde(fb, false, true) }
    const dBerg = treppeIm ? 0 : Math.max(0, Math.min(fussTiefe.l, fussTiefe.r, fussTiefeAussen.l, fussTiefeAussen.r))
    const y0 = lv(0).bottomY - dBerg
    if (Math.abs(fussTiefe.l - fussTiefe.r) > 0.55 + 1e-6) warnEinmal('TREPPE_FUSS_AUSGLEICH', 'info', `Das Gelände fällt unter der Treppe um ${Math.abs(fussTiefe.l - fussTiefe.r).toFixed(2).replace('.', ',')} m: die Pfosten am tieferen Ende brauchen mehr Ausgleich als eine Fußspindel (Stiel ergänzen).`)
    const hGes = lv(lagen - 1).topY - y0
    // Steighöhe je Lauf aus den tatsächlichen Lagenhöhen (Lauf f endet auf dem Belag der Lage f)
    const rises = Array.from({ length: lagen }, (_, j) => lv(j).topY - (j === 0 ? y0 : lv(j - 1).topY))
    const gleicheHoehe = rises.every((r) => Math.abs(r - rises[0]) < 0.005)
    const erster = components.length
    components.push({ id: 'stair-frame-0', type: 'stair', articleNumber: 'SP-001', name: 'Außentreppe', position: [cx, y0 + hGes / 2, zS], rotation: [0, 0, 0], scale: [L, hGes, W], color: colorStair, levelId: lv(0).id, flights: lagen, flightStartDir: 1, podestM: TREPPEN_PODEST_M, gleichlauf: false, ...(gleicheHoehe ? {} : { lagenHoehenM: rises }) })
    const run = L - 2 * TREPPEN_PODEST_M
    let stepNo = 0
    const podest = (id: string, xp: number, yTop: number, xEnde: number, ende: 1 | -1, levelId: string) => {
      components.push({ id: `stair-podest-${id}`, type: 'deck', articleNumber: 'ST-002', name: 'Treppenpodest', position: [xp, yTop - 0.01, zS], rotation: [0, 0, 0], scale: [TREPPEN_PODEST_M, 0.04, W], color: '#a0a0a0', levelId })
      if (!treppeIm) components.push({ id: `stair-podest-${id}-gel-aussen`, type: 'railing', articleNumber: 'SG-001', name: 'Podestgeländer', position: [xp, yTop + 0.5, zS + W / 2 - 0.02], rotation: [0, 0, 0], scale: [TREPPEN_PODEST_M, 1.0, 0.04], color: colorRailing, levelId })
      components.push({ id: `stair-podest-${id}-gel-ende`, type: 'railing', articleNumber: 'SG-001', name: 'Podestgeländer', position: [xEnde - ende * 0.02, yTop + 0.5, zS], rotation: [0, Math.PI / 2, 0], scale: [W, 1.0, 0.04], color: colorRailing, levelId })
    }
    // Zickzack-Läufe (Treppenturm): jeder Lauf steigt eine Lage hoch. Lauf 0 geht von links nach rechts, Lauf 1 zurück
    // von rechts nach links usw. Das Podest am Ende von Lauf f ist zugleich der Anfang von Lauf f+1 und schließt an den Gerüstbelag der Lage f an.
    for (let fl = 0; fl < lagen; fl++) {
      const x0 = xL + TREPPEN_PODEST_M
      const yBasis = fl === 0 ? y0 : lv(fl - 1).topY
      const perFlight = Math.max(1, Math.round(rises[fl] / 0.25))
      const tread = run / perFlight
      const rs = rises[fl] / perFlight
      const nachRechts = fl % 2 === 0
      for (let k = 0; k < perFlight; k++) {
        const oberkante = yBasis + (k + 1) * rs + 0.01
        const xs = nachRechts ? x0 + (k + 0.5) * tread : xR - TREPPEN_PODEST_M - (k + 0.5) * tread
        components.push({ id: `stair-step-0-${stepNo++}`, type: 'deck', articleNumber: 'ST-001', name: 'Treppenstufe', position: [xs, oberkante - 0.02, zS], rotation: [0, 0, 0], scale: [tread * 0.92, 0.04, W - 0.08], color: '#a0a0a0', levelId: lv(fl).id })
      }
      const yTop = lv(fl).topY
      if (nachRechts) podest(`r${fl}`, xR - TREPPEN_PODEST_M / 2, yTop, xR, 1, lv(fl).id)       // Ende von Lauf fl rechts
      else podest(`l${fl}`, xL + TREPPEN_PODEST_M / 2, yTop, xL, -1, lv(fl).id)                // Ende von Lauf fl links
    }
    // Pfosten und Fußplatten an den vier Ecken des Turms
    const hPfosten = hGes + 1.0
    // Im Feld tragen die Ständer des Gerüsts die Treppe: keine eigenen Pfosten und Fußplatten
    for (const x of treppeIm ? [] : [xL + 0.03, xR - 0.03]) {
      for (const dz of [-1, 1]) {
        const z = zS + dz * (W / 2 - 0.03)
        const tag = `${x < cx ? 'l' : 'r'}${dz < 0 ? 'i' : 'a'}`
        components.push({ id: `stair-pfosten-${tag}`, type: 'railing', articleNumber: 'SG-001', name: 'Treppenpfosten', position: [x, y0 + hPfosten / 2, z], rotation: [0, 0, 0], scale: [0.04, hPfosten, 0.04], color: colorRailing, levelId: lv(0).id })
        const fussT = dz > 0 ? fussTiefeAussen : fussTiefe
        const extra = Math.max(0, (x < cx ? fussT.l : fussT.r) - dBerg) // Pfosten verlängert bis zum Gelände dieses Fußes
        if (extra > 0.01) components.push({ id: `stair-ausgleich-${tag}`, type: 'ausgleich', articleNumber: 'FS-060', name: 'Fußspindel (Treppe)', extern: true, position: [x, y0 - extra / 2, z], rotation: [0, 0, 0], scale: [0.04, extra, 0.04], color: colorFoot, levelId: lv(0).id })
        components.push({ id: `stair-fuss-${tag}`, type: 'footplate', articleNumber: 'FP-001', name: 'Fußplatte', position: [x, y0 - extra - 0.02, z], rotation: [0, 0, 0], scale: [0.15, 0.04, 0.15], color: colorFoot, levelId: lv(0).id })
      }
    }
    for (let ci = erster; ci < components.length; ci++) { components[ci].assemblyId = 'treppe-auto'; bauteilInWelt(components[ci], rf) }
  }

  // === FANGNETZE ===
  if (building.heightM > 12) {
    const netArea = building.lengthM * building.heightM * 0.3
    const netCount = Math.ceil(netArea / 25)
    for (let i = 0; i < Math.min(netCount, 5); i++) {
      const level = levels[Math.min(i + 2, levels.length - 1)]
      const field = fields[i % fields.length]
      if (level && field && fields.some((g) => g.side === field.side && g.levelIndex === level.index && Math.abs(g.positionX - field.positionX) < 0.01)) {
        const rf = feldRahmen(field, building)
        const [lx, lz] = rf.toLocal(field.positionX, field.positionZ)
        const [wx, wz] = rf.toWorld(lx, lz + field.widthM / 2 + 0.05)
        components.push({ id: `net-${i}`, type: 'net', articleNumber: 'FN-001', name: 'Fangnetz', position: [wx, level.topY - 0.5, wz], rotation: eulerMitYaw([0, 0, 0], rf.yaw), scale: [field.lengthM, 1.5, 0.01], color: colorNet, levelId: level.id })
      }
    }
  }

  // === KEDERPLANE (vertikale Bekleidung der Außenachse) ===
  const kp = building.geruestOptionen?.kederplane
  if (kp && Number.isFinite(kp.vonM) && Number.isFinite(kp.bisM) && kp.bisM > kp.vonM) {
    // Jedes Feld nur einmal bekleiden: die Lagenliste enthält denselben Lagenindex mehrfach
    // (je Seite), sonst würde die Plane pro Feld mehrfach gezählt und gezeichnet.
    const bekleidet = new Set<string>()
    for (const level of levels) {
      // nur Lagen, die ganz im gewählten Höhenbereich liegen (Planen werden lagenweise gehängt)
      if (level.bottomY < kp.vonM - 0.01 || level.topY > kp.bisM + 0.01) continue
      for (const field of fields) {
        if (field.levelIndex !== level.index) continue
        if (bekleidet.has(field.id)) continue
        bekleidet.add(field.id)
        const rf = feldRahmen(field, building)
        const [lx, lz] = rf.toLocal(field.positionX, field.positionZ)
        const [wx, wz] = rf.toWorld(lx, lz + field.widthM / 2 + 0.08)
        components.push({ id: `kederplane-${field.id}`, type: 'sheeting', articleNumber: 'KP-001', name: 'Kederplane (Feld)', position: [wx, level.bottomY + level.heightM / 2, wz], rotation: eulerMitYaw([0, 0, 0], rf.yaw), scale: [field.lengthM, level.heightM, 0.01], color: '#e5e7eb', fieldId: field.id, levelId: level.id })
      }
    }
  }

  if (kp && Number.isFinite(kp.vonM) && Number.isFinite(kp.bisM) && kp.bisM > kp.vonM && components.some((c) => c.type === 'sheeting')) {
    warnEinmal('PLANE_WIND', 'info', 'Planen bzw. Vollverkleidung: Das Gerüst wird zur geschlossenen Fläche, Windlast und Ankerkräfte steigen dadurch deutlich gegenüber dem offenen Gerüst. Das CAD rechnet keine Windlast – Verankerung, Ankerraster und Standsicherheit sind durch die Statik (Windlast nach Eurocode 1) nachzuweisen.')
  }

  // === DACHFANG (Schutzwand auf dem obersten Belag an den Traufseiten) ===
  const df = building.geruestOptionen?.dachfang
  if (df && Number.isFinite(df.hoeheM) && df.hoeheM > 0 && levels.length > 0) {
    const geneigt = building.roofForm === 'satteldach' || building.roofForm === 'walmdach' || building.roofForm === 'mansardendach'
    const schwelle = Number.isFinite(df.abTraufeM) ? (df.abTraufeM as number) : 0
    const traufe = building.eavesHeightM > 0 ? building.eavesHeightM : building.heightM
    if (!geneigt) {
      model.warnings.push({ type: 'info', code: 'DACHFANG_DACHFORM', message: 'Dachfang: Nur bei Sattel-, Walm- und Mansardendach wird die Dachfangwand automatisch gesetzt. Bei anderen Dachformen bitte von Hand planen.' })
    } else if (traufe >= schwelle) {
      // Satteldach: Traufe liegt an den Seiten parallel zum First (First läuft entlang der längeren Gebäudeseite)
      const firstEntlangLaenge = building.lengthM >= (building.widthM || 0)
      const seiten: string[] = building.roofForm === 'satteldach'
        ? (firstEntlangLaenge ? ['front', 'back'] : ['left', 'right'])
        : ['front', 'back', 'left', 'right']
      // Je Seite die oberste Lage dieser Seite (beim Satteldach reichen die Giebelseiten höher als die Traufseiten)
      const obenJeSeite = new Map<string, number>()
      for (const f of fields) if (seiten.includes(f.side)) obenJeSeite.set(f.side, Math.max(obenJeSeite.get(f.side) ?? -1, f.levelIndex))
      const gesetzt = new Set<string>()
      for (const field of fields) {
        if (!seiten.includes(field.side) || field.levelIndex !== obenJeSeite.get(field.side) || gesetzt.has(field.id)) continue
        const oben = lage(field.side, field.levelIndex)
        if (!oben) continue
        gesetzt.add(field.id)
        const rf = feldRahmen(field, building)
        const [lx, lz] = rf.toLocal(field.positionX, field.positionZ)
        const [wx, wz] = rf.toWorld(lx, lz + field.widthM / 2 + 0.08)
        components.push({ id: `dachfang-${field.id}`, type: 'net', articleNumber: 'DF-001', name: 'Dachfangwand', position: [wx, oben.topY + df.hoeheM / 2, wz], rotation: eulerMitYaw([0, 0, 0], rf.yaw), scale: [field.lengthM, df.hoeheM, 0.01], color: colorNet, fieldId: field.id, levelId: oben.id })
      }
      if (gesetzt.size > 0) model.warnings.push({ type: 'info', code: 'DACHFANG', message: `Dachfangwand ${df.hoeheM} m hoch an ${gesetzt.size} Feldern der obersten Lage (Traufseiten). Die Bemessung und Zulässigkeit ist mit dem Statiker/der Vorschrift zu prüfen.` })
    }
  }

  // === AUFZUG (eine Seite, außen vor dem Gerüst) ===
  const az = building.geruestOptionen?.aufzug
  if (az) {
    let seitenFelder = fields.filter((f) => f.side === az.seite && f.levelIndex === 0)
    if (!seitenFelder.length) {
      // Umriss-Modus (Felder gehören Gebäudekanten, nicht Seiten) oder Seite ohne Gerüst: erstes Feld unten
      seitenFelder = fields.filter((f) => f.levelIndex === 0)
      if (seitenFelder.length) model.warnings.push({ type: 'info', code: 'AUFZUG_SEITE', message: 'Für die gewählte Aufzug-Seite gibt es kein Gerüstfeld (Umriss-Modus oder Seite ohne Gerüst): Der Aufzug steht am ersten Feld.' })
    }
    const feld = seitenFelder[Math.floor(seitenFelder.length / 2)]
    if (feld) {
      const obenY = levels.length ? levels[levels.length - 1].topY : building.heightM
      const bis = az.bisM && az.bisM > 0 ? Math.min(az.bisM, obenY) : obenY
      const rf = feldRahmen(feld, building)
      const [lx, lz] = rf.toLocal(feld.positionX, feld.positionZ)
      const tiefe = 1.6
      const [wx, wz] = rf.toWorld(lx, lz + feld.widthM / 2 + tiefe / 2 + 0.1)
      components.push({ id: 'aufzug-0', type: 'elevator', articleNumber: 'AZ-001', name: az.gemietet ? 'Personen- und Lastenaufzug (gemietet)' : 'Personen- und Lastenaufzug', extern: !!az.gemietet, position: [wx, bis / 2, wz], rotation: eulerMitYaw([0, 0, 0], rf.yaw), scale: [1.6, bis, tiefe], color: '#f59e0b', fieldId: feld.id })
    }
  }

  // === SCHUTZDÄCHER ===
  // Höhe des Gebäudes an der Stelle x (bei Höhenstufen die des jeweiligen Abschnitts)
  const hoeheBeiX = (x: number): number => {
    if (!hatGeradeAbschnitte(building)) return building.heightM
    let cur = -building.lengthM / 2
    for (const sec of building.sections!) {
      if (x < cur + sec.laengeM) return sec.hoeheM
      cur += sec.laengeM
    }
    return building.sections![building.sections!.length - 1].hoeheM
  }
  // Vorderwand-Verschiebung gegenüber der Gebäudefront (nur bei Abschnitten mit eigener Tiefe/Lage)
  const frontVersatzBeiX = (x: number): number => {
    if (!hatGeradeAbschnitte(building)) return 0
    const w0 = building.widthM || 0
    let cur = -building.lengthM / 2
    for (const sec of building.sections!) {
      if (x < cur + sec.laengeM) return (sec.versatzM ?? 0) + ((sec.tiefeM ?? w0) - w0) / 2
      cur += sec.laengeM
    }
    const l = building.sections![building.sections!.length - 1]
    return (l.versatzM ?? 0) + ((l.tiefeM ?? w0) - w0) / 2
  }
  // Schutzdach unten an der Vorderseite (Schutz von Zugang/Gehweg), nicht oben auf dem Dach.
  // ANNAHME: Unterkante ca. 4 m über Boden – Eingang und tatsächliche Höhe kennt das Modell nicht; die Person verschiebt es bei Bedarf.
  const SCHUTZDACH_HOEHE_M = 4
  const manuelleDaecher = building.geruestOptionen?.schutzdaecher
  if (manuelleDaecher) {
    // Von Hand festgelegt (Lageplan/Dachaufsicht): Seite, Anfang, Länge, Höhe je Schutzdach. Nichts wird automatisch ergänzt.
    manuelleDaecher.forEach((d, i) => {
      if (!(Number.isFinite(d.vonM) && Number.isFinite(d.laengeM) && d.laengeM > 0)) return
      const unten = fields.filter((f) => f.side === (d.seite ?? 'front') && f.levelIndex === 0)
      if (unten.length === 0) return
      const rf = feldRahmen(unten[0], building)
      const lokal = unten.map((f) => { const [lx, lz] = rf.toLocal(f.positionX, f.positionZ); return { lx, lz, l: f.lengthM } })
      const start = Math.min(...lokal.map((q) => q.lx - q.l / 2))
      const ende = Math.max(...lokal.map((q) => q.lx + q.l / 2))
      const von = Math.max(0, d.vonM)
      const bis = Math.min(ende - start, d.vonM + d.laengeM)
      if (bis - von < 0.1) return
      const [wx, wz] = rf.toWorld(start + (von + bis) / 2, lokal[0].lz + 0.2)
      const hoehe = typeof d.hoeheM === 'number' && Number.isFinite(d.hoeheM) && d.hoeheM > 0 ? d.hoeheM : SCHUTZDACH_HOEHE_M
      components.push({ id: `roof-${i}`, type: 'protection_roof', articleNumber: 'SD-001', name: 'Schutzdach', position: [wx, hoehe + 0.5, wz], rotation: eulerMitYaw([-0.3, 0, 0], rf.yaw), scale: [bis - von, 0.1, 2], color: colorRoof })
    })
  } else if (!building.umriss && (building.heightM > 15 || building.overhangM > 0.5)) {
    // Schutzdach 0,2 m außerhalb der inneren Gerüstlinie der Vorderseite (bisher fest 0,5 bei Innenlinie 0,3)
    const schutzdachZ = (fields.find((f) => f.side === 'front')?.positionZ ?? 0.3) + 0.2
    // Lage: über jedem Eingang an der Vorderseite (Türen aus dem CAD bzw. erkannte Portale), je Tür 2 m Überstand
    // links und rechts, 3–6 m lang; überlappende Dächer werden zusammengefasst.
    // Ohne bekannte Tür an der Vorderseite: Notlösung im 6-m-Raster (Eingang unbekannt, Person verschiebt es).
    const tuerenVorn = generateBuildingFeatures(building).filter((f) => f.type === 'door' && f.side === 'front')
    const spannen: Array<[number, number]> = []
    for (const t of tuerenVorn.sort((a, b) => a.offsetAlongM - b.offsetAlongM)) {
      const laenge = Math.min(6, Math.max(3, t.widthM + 4))
      const von = t.offsetAlongM - laenge / 2, bis = t.offsetAlongM + laenge / 2
      const letzte = spannen[spannen.length - 1]
      if (letzte && von < letzte[1] + 1e-9) letzte[1] = Math.max(letzte[1], bis)
      else spannen.push([von, bis])
    }
    const rasterVon = -building.lengthM / 2
    const dachSpannen: Array<[number, number]> = spannen.length > 0
      ? spannen.flatMap(([von, bis]) => {
          // lange (zusammengefasste) Spannen in Dächer à höchstens 6 m teilen
          const n = Math.max(1, Math.ceil((bis - von) / 6 - 1e-9))
          const l = (bis - von) / n
          return Array.from({ length: n }, (_, k): [number, number] => [von + k * l, von + (k + 1) * l])
        })
      : Array.from({ length: Math.max(1, Math.ceil(building.lengthM / 6)) }, (_, i): [number, number] => [rasterVon + i * 6, Math.min(rasterVon + (i + 1) * 6, rasterVon + building.lengthM)])
    dachSpannen.forEach(([von, bis], i) => {
      const xPos = (von + bis) / 2
      if (abschnittOhneGeruestBeiX(building, xPos)) return
      components.push({ id: `roof-${i}`, type: 'protection_roof', articleNumber: 'SD-001', name: 'Schutzdach', position: [xPos, Math.min(SCHUTZDACH_HOEHE_M, hoeheBeiX(xPos)) + 0.5, schutzdachZ + frontVersatzBeiX(xPos)], rotation: [-0.3, 0, 0], scale: [bis - von, 0.1, 2], color: colorRoof })
    })
  }

  // === LASTVERTEILPLATTEN ===
  const loadPlateCount = Math.ceil(fields.filter(f => f.levelIndex === 0).length * 2 * 0.5)
  for (let i = 0; i < loadPlateCount; i++) {
    const field = fields[i % fields.length]
    if (field.levelIndex === 0) {
      const rf = feldRahmen(field, building)
      const [lx, lz] = rf.toLocal(field.positionX, field.positionZ)
      const [wx, wz] = rf.toWorld(lx - field.lengthM / 2 + 0.02, lz)
      components.push({ id: `loadplate-${i}`, type: 'load_plate', articleNumber: 'LV-001', name: 'Lastverteilplatte', position: [wx, -0.04, wz], rotation: [0, 0, 0], scale: [0.3, 0.04, 0.3], color: colorLoadPlate, fieldId: field.id })
    }
  }

  // Durchgang vor nach außen aufgehender Tür: Belag, Geländer und Bordbrett der untersten Lage entfallen (Freiraum für den Türflügel)
  // In der Türöffnung dürfen keine Stangen, Netze oder Planen stehen: in allen freigehaltenen Lagen entfallen Netze, Planen
  // und Leitern, unterhalb des Binders zusätzlich Belag, Geländer und Bordbrett.
  const durchgangsFelder = new Set(fields.filter((f) => f.durchgang).map((f) => f.id))
  const offeneFelder = new Set(fields.filter((f) => f.durchgangOffen).map((f) => f.id))
  if (durchgangsFelder.size > 0) {
    return components.filter((c) => {
      if (!c.fieldId) return true
      if (durchgangsFelder.has(c.fieldId) && (c.type === 'net' || c.type === 'safety_net' || c.type === 'sheeting' || c.type === 'ladder')) return false
      if (offeneFelder.has(c.fieldId) && (c.type === 'deck' || c.type === 'railing' || c.type === 'board')) return false
      return true
    })
  }

  return components
}

function getFrameArticle(fieldLengthM: number): string {
  if (fieldLengthM >= 3.0) return 'RA-003'
  if (fieldLengthM >= 2.5) return 'RA-002'
  return 'RA-001'
}

function getDeckArticle(fieldLengthM: number): string {
  if (fieldLengthM >= 3.0) return 'AB-003'
  if (fieldLengthM >= 2.5) return 'AB-002'
  return 'AB-001'
}

function getRailingArticle(fieldLengthM: number): string {
  if (fieldLengthM >= 3.0) return 'GE-003'
  if (fieldLengthM >= 2.5) return 'GE-002'
  return 'GE-001'
}

function getDiagonalArticle(fieldLengthM: number): string {
  if (fieldLengthM >= 3.0) return 'DI-003'
  if (fieldLengthM >= 2.5) return 'DI-002'
  return 'DI-001'
}

// ------------------------------------------------------------
// Balkone: Lücken im Gerüst (ausgespart) und Hilfen
// ------------------------------------------------------------

/** Koordinate "entlang der Fassade" (0 = Fassadenmitte) für eine Gerüstposition. */
export function feldEntlangFassade(side: SeitenId, positionX: number, positionZ: number, building: { widthM?: number }): number {
  return side === 'front' || side === 'back' ? positionX : positionZ + (building.widthM || 0) / 2 + 0.5
}

/** Wie weit liegt ein Stück [a - len/2, a + len/2] im Bereich [von, bis]? (> 0,02 m = überdeckt) */
function ueberdeckt(von: number, bis: number, a: number, len: number): boolean {
  return Math.min(a + len / 2, bis) - Math.max(a - len / 2, von) > 0.02
}

/** Bereiche je Seite, in denen wegen ausgesparter Balkone KEIN Gerüstfeld steht. */
export function balkonLuecken(balconies: CadBalkon[] | undefined): Record<SeitenId, { von: number; bis: number }[]> {
  const out: Record<SeitenId, { von: number; bis: number }[]> = { front: [], back: [], left: [], right: [] }
  for (const b of balconies ?? []) {
    if (b.modus === 'ausgespart' && b.widthM > 0) out[b.side].push({ von: b.offsetAlongM - b.widthM / 2, bis: b.offsetAlongM + b.widthM / 2 })
  }
  return out
}

/** Unterkante jedes Geschosses (m über Boden) – dieselbe Aufteilung wie bei den Gebäudemerkmalen. */
function geschossUnterkanten(building: BuildingParams): { floors: number; floorHeights: number[]; bottom: (i: number) => number } {
  const floors = Math.max(1, building.floors || 1)
  const floorHeights = building.floorHeightsM?.length === floors ? building.floorHeightsM : Array(floors).fill(building.heightM / floors)
  return { floors, floorHeights, bottom: (i: number) => floorHeights.slice(0, i).reduce((sum, h) => sum + h, 0) }
}

/** Ein Seitenstück des Gerüsts an der Flanke eines Vorbaus: verbindet die Gerüstlinie der Wand mit der Linie vor dem Vorbau. */
export interface VorbauBein {
  /** Seite des Feldes im Modell: Westflanke = 'left', Ostflanke = 'right' (bei Blick auf die Vorderseite) */
  seite: 'left' | 'right'
  /** An welcher Gebäudeseite der Vorbau sitzt */
  vorbauSeite: 'front' | 'back'
  /** Lage der Gerüstlinie (x in Szenen-Koordinaten, Gebäudemitte = 0) */
  xM: number
  /** Beginn entlang z und Länge (m) */
  vonZ: number
  laengeM: number
}

/**
 * Vorbauten an der Vorder- oder Rückseite (WC-Erker, Windfang) in Gebäudeabschnitte übersetzen, damit das Gerüst dort
 * nach außen springt: je Abschnitt eigene Tiefe und Verschiebung. Dazu kommen die Seitenstücke (Beine) an den Flanken.
 * `abstandWest`/`abstandOst` = Abstand Wand → Mitte der inneren Gerüstlinie links/rechts (Beine stehen so weit neben dem Vorbau).
 * null, wenn nichts zu tun ist (kein Vorbau vorne/hinten, Umriss oder bereits Abschnitte).
 */
export function vorbautenAlsAbschnitte(b: BuildingParams, abstandWest: number, abstandOst: number): { sections: BuildingSection[]; beine: VorbauBein[]; seiten: ('front' | 'back')[] } | null {
  if ((b.umriss && b.umriss.length >= 3) || (b.sections && b.sections.length > 0)) return null
  const L = b.lengthM, w = b.widthM || 0
  if (!(L > 0) || !(w > 0)) return null
  type V = { seite: 'front' | 'back'; a: number; c: number; t: number }
  const roh: V[] = []
  for (const v of b.vorbauten ?? []) {
    if (v.side !== 'front' && v.side !== 'back') continue
    if (!(v.breiteM >= 0.5) || !(v.tiefeM > 0.1)) continue
    // Das Gerüst springt schon vor dem Vorbau nach außen: die Strecke reicht bis zum Bein neben dem Vorbau
    const a = Math.max(-L / 2, v.offsetAlongM - v.breiteM / 2 - abstandWest)
    const c = Math.min(L / 2, v.offsetAlongM + v.breiteM / 2 + abstandOst)
    if (c - a >= 0.5) roh.push({ seite: v.side, a, c, t: v.tiefeM })
  }
  // je Seite überlappende Vorbauten nicht doppelt zählen (der erste gilt)
  const vorbauten: V[] = []
  for (const seite of ['front', 'back'] as const) {
    let ende = -Infinity
    for (const v of roh.filter((q) => q.seite === seite).sort((x, y) => x.a - y.a)) {
      if (v.a < ende - 1e-6) continue
      vorbauten.push(v); ende = v.c
    }
  }
  if (!vorbauten.length) return null

  const schnitte = Array.from(new Set([-L / 2, L / 2, ...vorbauten.flatMap((v) => [v.a, v.c])].map((x) => Math.round(x * 1000) / 1000))).sort((x, y) => x - y)
  // Streifen unter 0,5 m (zu kurz für ein Feld) verschwinden: den inneren Schnittpunkt weglassen
  const sauber = [schnitte[0]]
  for (let i = 1; i < schnitte.length; i++) {
    const letzter = i === schnitte.length - 1
    if (schnitte[i] - sauber[sauber.length - 1] >= 0.5 || letzter) {
      if (letzter && schnitte[i] - sauber[sauber.length - 1] < 0.5 && sauber.length > 1) sauber.pop()
      sauber.push(schnitte[i])
    }
  }
  // Wandhöhe, bis zu der eingerüstet wird: bei geneigtem Dach mit Traufe bis zur Traufe, sonst Gebäudehöhe
  const geneigt = (b.roofForm === 'satteldach' || b.roofForm === 'walmdach' || b.roofForm === 'mansardendach') && b.eavesHeightM > 0 && b.eavesHeightM < b.heightM - 0.3
  // Pultdach: wie ohne Vorbau gilt die Rinnen-Regel (oberster Belag höchstens BELAG_UEBER_RINNE_M über der Traufe; Seite der niedrigen Traufe
  // unbekannt → Traufe für alle Seiten). Rasterhöhe 2,0 m (Allround), mindestens eine Lage.
  const pultTraufe = b.roofForm === 'pultdach' && b.eavesHeightM > 0 && b.eavesHeightM < b.heightM - 0.3
  const hoehe = pultTraufe ? Math.max(1, Math.floor((b.eavesHeightM + BELAG_UEBER_RINNE_M) / 2 + 1e-6)) * 2 : geneigt ? b.eavesHeightM : b.heightM
  const sections: BuildingSection[] = []
  for (let i = 0; i < sauber.length - 1; i++) {
    const von = sauber[i], bis = sauber[i + 1], mitte = (von + bis) / 2
    const tf = Math.max(0, ...vorbauten.filter((v) => v.seite === 'front' && mitte >= v.a && mitte <= v.c).map((v) => v.t))
    const tb = Math.max(0, ...vorbauten.filter((v) => v.seite === 'back' && mitte >= v.a && mitte <= v.c).map((v) => v.t))
    const sec: BuildingSection = { bezeichnung: tf || tb ? 'Vorbau' : `Wand ${sections.length + 1}`, laengeM: Math.round((bis - von) * 1000) / 1000, hoeheM: hoehe, winkelGrad: 0 }
    if (tf || tb) { sec.tiefeM = Math.round((w + tf + tb) * 1000) / 1000; sec.versatzM = Math.round(((tf - tb) / 2) * 1000) / 1000 }
    sections.push(sec)
  }
  // Rundungsrest in den letzten Abschnitt, damit die Summe genau die Gebäudelänge ist
  const summe = sections.reduce((t, x) => t + x.laengeM, 0)
  sections[sections.length - 1].laengeM = Math.round((sections[sections.length - 1].laengeM + (L - summe)) * 1000) / 1000

  // Seitenstücke an beiden Flanken jedes Vorbaus (nur wo der Vorbau nicht bis zur Gebäudeecke reicht)
  const beine: VorbauBein[] = []
  for (const v of vorbauten) {
    const vonZ = v.seite === 'back' ? -w - 0.5 - v.t : -0.5
    if (v.a > -L / 2 + 1e-6) beine.push({ seite: 'left', vorbauSeite: v.seite, xM: Math.round(v.a * 1000) / 1000, vonZ, laengeM: v.t })
    if (v.c < L / 2 - 1e-6) beine.push({ seite: 'right', vorbauSeite: v.seite, xM: Math.round(v.c * 1000) / 1000, vonZ, laengeM: v.t })
  }
  return { sections, beine, seiten: Array.from(new Set(vorbauten.map((v) => v.seite))) }
}

export function generateCADModel(
  building: BuildingParams,
  systemId: string,
  scaffoldWidthM: number = 0.73,
  distanceToBuildingM: number = 0.3
): CADModel {
  building = bereinigeAbschnitte(building)
  const system = findeSystem(systemId)
  const warnings: CADWarning[] = []

  // Gerüst-Einstellungen (Parameter-Panel) prüfen; ungültige Werte → Hinweis + Standard
  let teilungSystem: GeruestSystem | null = system
  const opt = building.geruestOptionen
  if (opt) {
    if (opt.breiteM !== undefined) {
      if (system && system.rahmenBreitenM.includes(opt.breiteM)) scaffoldWidthM = opt.breiteM
      else warnings.push({ type: 'warning', code: 'OPT_BREITE_UNGUELTIG', message: `Gerüstbreite ${opt.breiteM} m gibt es bei diesem System nicht – es gilt ${scaffoldWidthM} m.` })
    }
    if (opt.wandabstandM !== undefined) {
      if (Number.isFinite(opt.wandabstandM) && opt.wandabstandM >= WANDABSTAND_MIN_M && opt.wandabstandM <= WANDABSTAND_MAX_M) {
        distanceToBuildingM = opt.wandabstandM
        if (opt.wandabstandM > WANDABSTAND_HINWEIS_AB_M) warnings.push({ type: 'warning', code: 'WANDABSTAND_GROSS', message: `Wandabstand ${opt.wandabstandM.toFixed(2)} m ist größer als ${WANDABSTAND_HINWEIS_AB_M.toFixed(2)} m – Annahme: dann sind meist Zusatzmaßnahmen (z. B. Lückenschluss/Konsolbelag) nötig. Bitte mit der Aufbau- und Verwendungsanleitung des Systems prüfen.` })
      } else warnings.push({ type: 'warning', code: 'OPT_WANDABSTAND_UNGUELTIG', message: `Wandabstand muss zwischen ${WANDABSTAND_MIN_M} und ${WANDABSTAND_MAX_M} m liegen – es gilt ${distanceToBuildingM} m.` })
    }
    if (opt.feldlaengeM !== undefined) {
      if (system && system.feldlangenM.includes(opt.feldlaengeM)) teilungSystem = { ...system, feldlangenM: [opt.feldlaengeM], standardFeldlangeM: opt.feldlaengeM }
      else warnings.push({ type: 'warning', code: 'OPT_FELDLAENGE_UNGUELTIG', message: `Feldlänge ${opt.feldlaengeM} m gibt es bei diesem System nicht – die Feldlänge wird automatisch gewählt.` })
    }
  }
  const passfeldHinweise = new Set<string>()
  const teile = (laengeM: number, exakt = false) => {
    if (!teilungSystem) return { fields: 1, fieldLengthM: 2.07, remainderM: 0, distribution: [2.07] }
    const d = calculateFieldDivision(laengeM, teilungSystem, undefined, exakt)
    if (d.passfeld) {
      const text = `Passfeld: Wand ${laengeM.toFixed(2).replace('.', ',')} m geht nicht auf Standardfelder auf – die letzten zwei Felder sind ${d.passfeld.laengenM.map((l) => l.toFixed(2).replace('.', ',')).join(' m und ')} m (Katalogmaße), das Gerüst steht ${d.passfeld.ueberstandM.toFixed(2).replace('.', ',')} m über. Bitte prüfen.`
      if (!passfeldHinweise.has(text)) { passfeldHinweise.add(text); warnings.push({ type: 'info', code: 'PASSFELD', message: text }) }
    }
    if (d.luecke) {
      const text = `Lücke an der Ecke: Wand ${laengeM.toFixed(2).replace('.', ',')} m – das letzte Feld ist ${d.luecke.feldM.toFixed(2).replace('.', ',')} m lang, es bleiben ${d.luecke.lueckeM.toFixed(2).replace('.', ',')} m bis zur Ecke. Diese Lücke mit Konsolen und Rohren schließen (Annahme, nicht in der Stückliste); Ausführung nach Aufbau- und Verwendungsanleitung des Systems prüfen, bei Bedarf Statik.`
      if (!passfeldHinweise.has(text)) { passfeldHinweise.add(text); warnings.push({ type: 'warning', code: 'PASSFELD_LUECKE', message: text }) }
    }
    return d
  }

  // Umriss-Modus: Gerüst folgt dem Vieleck. Ungültiger Umriss → Fehlermeldung, dann normale Rechteck-Logik.
  if (building.umriss && building.umriss.length > 0) {
    const fehler = pruefeUmriss(building.umriss)
    if (fehler.length === 0) {
      if (opt?.wandabstandSeiteM && Object.values(opt.wandabstandSeiteM).some((v) => v !== undefined)) warnings.push({ type: 'warning', code: 'WANDABSTAND_SEITE_UMRISS', message: 'Der Wandabstand je Seite gilt nur bei Rechteck und abgestuftem Gebäude. Im Umriss-Modus gilt der eine Wandabstand für alle Kanten.' })
      const umrissModell = generiereUmrissModell(building, system, scaffoldWidthM, distanceToBuildingM, warnings, teile)
      // Passfeld-Hinweise entstehen erst beim Teilen der Kanten, also nach dem Kopieren der Warnungen
      for (const w of warnings) if ((w.code === 'PASSFELD' || w.code === 'PASSFELD_LUECKE') && !umrissModell.warnings.includes(w)) umrissModell.warnings.push(w)
      return umrissModell
    }
    fehler.forEach((m) => warnings.push({ type: 'error', code: 'UMRISS_UNGUELTIG', message: `Umriss ungültig: ${m} Es wird ersatzweise das Rechteck verwendet.` }))
    building = { ...building, umriss: undefined }
  }

  // Rechteck-Modus: Die Gerüstlinien sind in einem Koordinatensystem gerechnet, in dem das Gebäude
  // um GEBAEUDE_SZENEN_VERSATZ_M größer ist (Lv = L + 1, Wv = W + 1, Vorderkante bei z = -0,5 gezeichnet).
  // Damit der eingestellte Wandabstand der tatsächliche Abstand Wand → Innenlinie ist (wie im Umriss-Modus),
  // wird der Versatz hier einmal abgezogen. Vorher stand das Gerüst 0,5 m weiter von der Wand weg als eingestellt.
  distanceToBuildingM -= GEBAEUDE_SZENEN_VERSATZ_M
  // Wandabstand je Seite (gleiche Umrechnung wie oben). Ohne Eintrag gilt der gemeinsame Wert – dann ist das Ergebnis exakt wie bisher.
  const seitenAbstandM: Partial<Record<'front' | 'back' | 'left' | 'right', number>> = {}
  for (const sd of ['front', 'back', 'left', 'right'] as const) {
    const v = opt?.wandabstandSeiteM?.[sd]
    if (v === undefined) continue
    const seitenName = { front: 'vorne', back: 'hinten', left: 'links', right: 'rechts' }[sd]
    if (Number.isFinite(v) && v >= WANDABSTAND_MIN_M && v <= WANDABSTAND_MAX_M) {
      seitenAbstandM[sd] = v - GEBAEUDE_SZENEN_VERSATZ_M
      if (v > WANDABSTAND_HINWEIS_AB_M) warnings.push({ type: 'warning', code: 'WANDABSTAND_GROSS', message: `Wandabstand ${seitenName} ${v.toFixed(2)} m ist größer als ${WANDABSTAND_HINWEIS_AB_M.toFixed(2)} m – Annahme: dann sind meist Zusatzmaßnahmen (z. B. Lückenschluss/Konsolbelag) nötig. Bitte mit der Aufbau- und Verwendungsanleitung des Systems prüfen.` })
    } else warnings.push({ type: 'warning', code: 'OPT_WANDABSTAND_UNGUELTIG', message: `Wandabstand ${seitenName} muss zwischen ${WANDABSTAND_MIN_M} und ${WANDABSTAND_MAX_M} m liegen – es gilt der gemeinsame Wert.` })
  }
  const dSeite = (sd: 'front' | 'back' | 'left' | 'right'): number => seitenAbstandM[sd] ?? distanceToBuildingM

  if (building.lengthM <= 0) warnings.push({ type: 'error', code: 'BUILDING_LENGTH_ZERO', message: 'Gebäudelänge muss größer als 0 sein.' })
  // Mehrteiliges Gebäude: bei geraden Abschnitten (Höhenstufen) folgt das
  // Gerüst den Abschnitten. Länge/Höhe des Modells werden dann aus den
  // Abschnitten abgeleitet (Summe / höchster Abschnitt).
  // Vorbauten vorne/hinten: das Gerüst springt dort nach außen und läuft seitlich um den Vorbau herum
  const ursprungGebaeude = building
  const vorbauPlan = vorbautenAlsAbschnitte(building, dSeite('left') + GEBAEUDE_SZENEN_VERSATZ_M, dSeite('right') + GEBAEUDE_SZENEN_VERSATZ_M)
  if (vorbauPlan) building = { ...building, sections: vorbauPlan.sections }
  const abschnitte: BuildingSection[] | null = hatGeradeAbschnitte(building) ? building.sections! : null
  if (abschnitte) {
    building = {
      ...building,
      lengthM: Math.round(abschnitte.reduce((sum, a) => sum + a.laengeM, 0) * 100) / 100,
      // Höhe = höchster EINGERÜSTETER Abschnitt (nicht eingerüstete zählen nur für die Gebäudeform)
      heightM: Math.max(...(abschnitte.some((a) => a.geruest !== false) ? abschnitte.filter((a) => a.geruest !== false) : abschnitte).map((a) => a.hoeheM + (helmAktiv(a, building) ? (a.roofHoeheM ?? 0) : 0))),
    }
    if (abschnitte.every((a) => a.geruest === false)) warnings.push({ type: 'error', code: 'SECTIONS_KEIN_GERUEST', message: 'Alle Abschnitte sind als „nicht einrüsten“ markiert – es entsteht kein Gerüst.' })
    else if (abschnitte.some((a) => a.geruest === false)) warnings.push({ type: 'info', code: 'SECTIONS_TEIL_GERUEST', message: `Eingerüstet werden nur ${abschnitte.filter((a) => a.geruest !== false).map((a, i) => a.bezeichnung || `Abschnitt ${i + 1}`).join(', ')}. Die übrigen Abschnitte sind nur zur Darstellung da; die Stirnseiten zum Nachbarabschnitt werden nicht gesondert eingerüstet.` })
    if (vorbauPlan) warnings.push({ type: 'info', code: 'VORBAU_GERUEST', message: `Vorbau: Das Gerüst springt vor dem Vorbau nach außen und führt seitlich um ihn herum (${vorbauPlan.beine.length} Seitenstück${vorbauPlan.beine.length === 1 ? '' : 'e'}). Die Höhe folgt ${building.heightM.toFixed(2).replace('.', ',')} m; der Anschluss am Vorbaudach und die Verankerung sind nach Aufbauanleitung zu prüfen.` })
    else warnings.push({ type: 'info', code: 'SECTIONS_SCAFFOLD_STEPPED', message: 'Das Gerüst folgt den Höhenstufen der Abschnitte (je Abschnitt eigene Lagenzahl). Die senkrechten Stirnseiten der Stufen und die Seitenflächen sind nicht gesondert eingerüstet.' })
  } else if (building.sections && building.sections.length >= 2) {
    warnings.push({ type: 'info', code: 'SECTIONS_SCAFFOLD_NOT_YET', message: 'Die Gebäudeform zeigt alle Abschnitte. Das Gerüst folgt aber nur geraden Abschnitten (Höhensprünge ohne Winkel). Bei Ecken (Winkel ≠ 0) wird das Gerüst noch anhand der einzelnen Länge/Höhe-Felder erzeugt.' })
  }
  if (building.heightM <= 0) warnings.push({ type: 'error', code: 'BUILDING_HEIGHT_ZERO', message: 'Gebäudehöhe muss größer als 0 sein.' })
  if (building.heightM > 40) warnings.push({ type: 'warning', code: 'HEIGHT_VERY_HIGH', message: 'Gebäudehöhe > 40m – Statik prüfen lassen!' })

  const fieldDiv = teile(building.lengthM)
  const fieldDivWidth = teile(building.widthM)
  const levelCalc = system ? calculateLevels(building.heightM, system, 0, abschnitte ? 0 : flachdachBelagUnterKante(building.roofForm)) : { levels: 1, levelHeightM: 2.0, levelsData: [{ index: 0, bottomY: 0, topY: 2.0 }] }

  // Satteldach (einfaches Gebäude): Traufseiten enden an der Traufe, Giebelseiten folgen dem Dach-Dreieck.
  // heightM = höchster Punkt (First), eavesHeightM = Traufe. Der First läuft entlang der längeren Gebäudeseite.
  const giebel = !abschnitte && building.roofForm === 'satteldach' && building.eavesHeightM > 0 && building.eavesHeightM < building.heightM - 0.3
    ? { traufe: building.eavesHeightM, first: building.heightM, firstEntlangLaenge: building.lengthM >= (building.widthM || 0) }
    : null
  const rasterLagenH = levelCalc.levelHeightM
  // Hang: Gelände je Seite (nur einfaches Gebäude mit bekanntem System)
  const hangSeiteM: Partial<Record<SeitenId, number>> = {}
  if (system && !abschnitte && !(building.umriss && building.umriss.length >= 3)) {
    for (const sd of ['front', 'back', 'left', 'right'] as const) {
      const prof = opt?.seitenProfil?.[sd]?.map((q) => q.gelaendeM).filter((g): g is number => typeof g === 'number' && Number.isFinite(g))
      const v = opt?.gelaendeSeiteM?.[sd] ?? (prof && prof.length ? Math.min(...prof) : undefined)
      if (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) >= 0.01) {
        if (Math.abs(v) > 15) warnings.push({ type: 'warning', code: 'HANG_UNGUELTIG', message: `Gelände ${v} m an einer Seite ist unrealistisch (mehr als 15 m) – wird ignoriert.` })
        else hangSeiteM[sd] = Math.round(v * 100) / 100
      }
    }
  }
  // Vorbau (Gerüst in Abschnitten): Das Gelände folgt derselben Fläche wie die 3D-Darstellung (gelaendeHoeheFn über das ursprüngliche Gebäude).
  // Sie ist über das Rechteck des Hauses definiert und läuft außerhalb mit den Randwerten weiter; Gerüstfüße und Fläche teilen damit eine Quelle.
  const hangA: { boden: (x: number, z: number) => number; off: number; levelCalc: ReturnType<typeof calculateLevels> } | null = (() => {
    if (!system || !abschnitte || !vorbauPlan || abschnitte.some((a) => helmAktiv(a, building))) return null
    const gf = gelaendeHoeheFn(ursprungGebaeude)
    const Lu = ursprungGebaeude.lengthM, Wu = ursprungGebaeude.widthM || 0
    if (!(Lu > 0) || !(Wu > 0)) return null
    let mn = Infinity, mx = -Infinity
    const sd = building.sides && building.sides.length > 0 ? building.sides : ['front']
    const n = 120
    for (const seite of sd) for (let i = 0; i <= n; i++) {
      const t = i / n
      const h = seite === 'front' ? gf(-Lu / 2 + t * Lu, Wu / 2) : seite === 'back' ? gf(-Lu / 2 + t * Lu, -Wu / 2) : seite === 'left' ? gf(-Lu / 2, -Wu / 2 + t * Wu) : gf(Lu / 2, -Wu / 2 + t * Wu)
      if (Number.isFinite(h)) { mn = Math.min(mn, h); mx = Math.max(mx, h) }
    }
    if (!Number.isFinite(mn) || (mx - mn < 0.01 && Math.abs(mn) < 0.01)) return null
    const off = Math.ceil(Math.max(-15, Math.min(15, mn)) * 100 - 1e-9) / 100 // nicht unter dem tiefsten Gelände beginnen: die unterste Lage liegt sonst im Boden und entfällt
    return { boden: (x, z) => gf(x, z + Wu / 2 + GEBAEUDE_SZENEN_VERSATZ_M), off, levelCalc: calculateLevels(building.heightM - off, system, off, abschnitte ? 0 : flachdachBelagUnterKante(building.roofForm)) }
  })()
  if (system && !hangA && (abschnitte || (building.umriss && building.umriss.length >= 3))) { const h = hangIgnoriert(opt); if (h) warnings.push(h) }
  // Schräger Hang je Seite (vonM/bisM): der Fuß treppt je Feld ab. Die 3D-Geländefläche nutzt dieselben Ecken.
  const gLinieSeite: Partial<Record<SeitenId, { vonM: number; bisM: number }>> = {}
  if (system && !abschnitte && !(building.umriss && building.umriss.length >= 3)) {
    if (opt?.gelaendeEckenM) {
      // Vier Eckhöhen: jede Seite bekommt ihre Linie aus den beiden Eckwerten (Richtung wie tAlong in der Feldschleife).
      const E = eckenGelaendeM(building)
      const r = (x: number) => Math.round(Math.max(-15, Math.min(15, x)) * 100) / 100
      const linieOf: Record<SeitenId, { vonM: number; bisM: number }> = {
        front: { vonM: r(E.fl), bisM: r(E.fr) }, back: { vonM: r(E.bl), bisM: r(E.br) },
        left: { vonM: r(E.bl), bisM: r(E.fl) }, right: { vonM: r(E.br), bisM: r(E.fr) },
      }
      for (const sd of ['front', 'back', 'left', 'right'] as const) {
        const { vonM, bisM } = linieOf[sd]
        const min = Math.min(vonM, bisM)
        if (Math.abs(min) >= 0.01 || Math.abs(vonM - bisM) >= 0.01) hangSeiteM[sd] = min
        if (Math.abs(vonM - bisM) >= 0.01) gLinieSeite[sd] = { vonM, bisM }
      }
    } else {
      for (const sd of ['front', 'back', 'left', 'right'] as const) {
        const l = opt?.gelaendeLinieSeiteM?.[sd]
        if (l && Number.isFinite(l.vonM) && Number.isFinite(l.bisM) && Math.abs(l.vonM) <= 15 && Math.abs(l.bisM) <= 15 && Math.abs(l.vonM - l.bisM) >= 0.01) {
          gLinieSeite[sd] = { vonM: Math.round(l.vonM * 100) / 100, bisM: Math.round(l.bisM * 100) / 100 }
          hangSeiteM[sd] = Math.min(gLinieSeite[sd]!.vonM, gLinieSeite[sd]!.bisM)
        }
      }
    }
  }
  // Geländeprofil je Seite (Stützpunkte): hat Vorrang; die Fußhöhe je Feld folgt der Linie
  const terrain = new Terrain(system && !abschnitte && !(building.umriss && building.umriss.length >= 3) ? opt?.gelaendeProfilM : undefined)
  const seitenLaengeProfil = (sd: SeitenId) => (sd === 'front' || sd === 'back' ? building.lengthM : building.widthM || 0)
  for (const sd of ['front', 'back', 'left', 'right'] as const) {
    const l = terrain.linie(sd)
    if (!l) continue
    const min = terrain.tiefsteM(sd)!
    hangSeiteM[sd] = min
    gLinieSeite[sd] = { vonM: l[0].hoeheM, bisM: l[l.length - 1].hoeheM }
  }
  // Hat nur ein Teil der Seiten ein Geländeprofil (z. B. Nord/Süd aus den Ansichten), folgen die übrigen Seiten der Fläche durch die Eckhöhen –
  // dieselbe Quelle wie die 3D-Geländefläche (gelaendeHoeheFn). Sonst stünde dort das Gerüst auf ±0,00, obwohl das Gelände schräg verläuft.
  if (system && !abschnitte && !(building.umriss && building.umriss.length >= 3) && !opt?.gelaendeEckenM && (['front', 'back', 'left', 'right'] as const).some((sd) => terrain.hatLinie(sd))) {
    const E = eckenGelaendeM(building)
    const r = (x: number) => Math.round(Math.max(-15, Math.min(15, x)) * 100) / 100
    const linieOf: Record<SeitenId, { vonM: number; bisM: number }> = {
      front: { vonM: r(E.fl), bisM: r(E.fr) }, back: { vonM: r(E.bl), bisM: r(E.br) },
      left: { vonM: r(E.bl), bisM: r(E.fl) }, right: { vonM: r(E.br), bisM: r(E.fr) },
    }
    for (const sd of ['front', 'back', 'left', 'right'] as const) {
      if (terrain.hatLinie(sd) || gLinieSeite[sd]) continue
      const { vonM, bisM } = linieOf[sd]
      const min = Math.min(vonM, bisM)
      if (Math.abs(min) >= 0.01 || Math.abs(vonM - bisM) >= 0.01) hangSeiteM[sd] = min
      if (Math.abs(vonM - bisM) >= 0.01) gLinieSeite[sd] = { vonM, bisM }
    }
  }
  const gSeite = (sd: SeitenId): number => hangSeiteM[sd] ?? 0
  /** Geländekote in der Feldmitte (tAlong 0..1 ab Seitenanfang). Schräger Hang: interpoliert; sonst der Seitenwert. */
  const gFussFeld = (sd: SeitenId, tAlong: number): number => {
    const pl = terrain.hatLinie(sd) ? terrain.heightAt(sd, Math.min(1, Math.max(0, tAlong)) * seitenLaengeProfil(sd)) : undefined
    if (pl !== undefined) return pl
    const l = gLinieSeite[sd]
    return l ? l.vonM + (l.bisM - l.vonM) * Math.min(1, Math.max(0, tAlong)) : gSeite(sd)
  }
  // Geneigtes Dach mit Hang: alle Beläge liegen auf denselben waagerechten Ebenen, verankert an Traufe + BELAG_UEBER_RINNE_M (die Dachkante führt,
  // nicht das Gelände). Der Ausgleich zum Gelände läuft je Feld nach unten über Ständer und Spindeln (siehe Fußausgleich).
  const traufeAnker = (): number | null => (giebel ? giebel.traufe : pult ? pult.traufe : traufeAllseitig ? building.eavesHeightM : null)
  const hangVorhanden = (): boolean => Object.keys(hangSeiteM).length > 0 || Object.keys(gLinieSeite).length > 0
  const ankerAktiv = (): boolean => !!system && traufeAnker() !== null && hangVorhanden()
  const levelCalcSeite = (sd: SeitenId) => {
    if (system && ankerAktiv()) {
      const ok = traufeAnker()! + BELAG_UEBER_RINNE_M
      const r = system.rasterHoeheM
      const n0 = Math.max(1, Math.ceil((ok - gSeite(sd)) / r - 1e-6))
      const offset = Math.round((ok - n0 * r) * 100) / 100
      return calculateLevels(building.heightM + BELAG_UEBER_RINNE_M - offset, system, offset)
    }
    return system && gSeite(sd) !== 0 ? calculateLevels(building.heightM - gSeite(sd), system, gSeite(sd), abschnitte ? 0 : flachdachBelagUnterKante(building.roofForm)) : levelCalc
  }
  // Geneigtes Dach ohne Satteldach-Sonderfall (Walm-, Mansardendach/Zelt): alle Seiten sind Traufseiten und enden an der Traufe.
  // Pultdach: gespeichert ist nicht, welche Seite die niedrige Traufe hat – vorsichtig gilt die Traufe für alle Seiten, damit nie ein Belag über das Dach ragt.
  const pult = !abschnitte && !giebel && building.roofForm === 'pultdach' && building.eavesHeightM > 0 && building.eavesHeightM < building.heightM - 0.3 && opt?.pultNiedrigeSeite
    ? { traufe: building.eavesHeightM, first: building.heightM, niedrig: opt.pultNiedrigeSeite }
    : null
  const traufeAllseitig = !abschnitte && !giebel && !pult && (building.roofForm === 'walmdach' || building.roofForm === 'mansardendach' || building.roofForm === 'pultdach') && building.eavesHeightM > 0 && building.eavesHeightM < building.heightM - 0.3
  const profilAn = (sd: SeitenId): SeitenProfilPunkt[] | null => {
    const q = opt?.seitenProfil?.[sd]?.filter((x) => Number.isFinite(x.posM) && Number.isFinite(x.dachkanteM)).sort((a, b) => a.posM - b.posM)
    return !abschnitte && q && q.length ? q : null
  }
  const profilKanteM = (q: SeitenProfilPunkt[], p: number): number => {
    if (p <= q[0].posM) return q[0].dachkanteM
    for (let i = 1; i < q.length; i++) if (p <= q[i].posM) { const a = q[i - 1], b = q[i]; const d = b.posM - a.posM; return d > 0 ? a.dachkanteM + (b.dachkanteM - a.dachkanteM) * (p - a.posM) / d : b.dachkanteM }
    return q[q.length - 1].dachkanteM
  }
  const hatProfil = (['front', 'back', 'left', 'right'] as const).some((sd) => !!profilAn(sd))
  const dachRegel = !!giebel || !!pult || traufeAllseitig || hatProfil
  /** Regel: Der oberste Belag liegt höchstens BELAG_UEBER_RINNE_M über der Rinne bzw. Dachkante. Mindestens eine Lage. */
  const lagenBisRinne = (rinneM: number, sd: SeitenId): number => { const lc = levelCalcSeite(sd); const basis = lc.levelsData[0]?.bottomY ?? gSeite(sd); return Math.min(lc.levels, Math.max(1, Math.floor((rinneM + BELAG_UEBER_RINNE_M - basis) / rasterLagenH + 1e-6))) }
  /** Pultdach: Wandhöhe an einer Stelle der Seite `sd` (p = Lage entlang der Wand ab Wandmitte; links/rechts: + = Richtung Vorderseite, vorne/hinten: + = nach rechts). */
  const pultWandHoeheM = (sd: SeitenId, p: number): number => {
    if (!pult) return building.heightM
    const gegenueber: Record<SeitenId, SeitenId> = { front: 'back', back: 'front', left: 'right', right: 'left' }
    if (sd === pult.niedrig) return pult.traufe
    if (sd === gegenueber[pult.niedrig]) return pult.first
    // Seitenwand: Dach steigt gleichmäßig von der niedrigen zur hohen Seite
    const tiefe = (pult.niedrig === 'front' || pult.niedrig === 'back' ? building.widthM : building.lengthM) || 0
    if (!(tiefe > 0)) return pult.first
    const vorzeichen = pult.niedrig === 'back' || pult.niedrig === 'left' ? 1 : -1
    const t = Math.min(1, Math.max(0, 0.5 + vorzeichen * p / tiefe))
    return pult.traufe + (pult.first - pult.traufe) * t
  }
  /** Anzahl Lagen an einer Wandstelle (Spanne [vonM, bisM], von der Wandmitte aus gemessen; Giebelseite: Dachhöhe in der Feldmitte). */
  const lagenAn = (sd: 'front' | 'back' | 'left' | 'right', vonM: number, bisM: number): number => {
    const prof = profilAn(sd)
    if (prof) return lagenBisRinne(profilKanteM(prof, (vonM + bisM) / 2), sd)
    if (pult) return lagenBisRinne(pultWandHoeheM(sd, (vonM + bisM) / 2), sd)
    if (!giebel) return traufeAllseitig ? lagenBisRinne(building.eavesHeightM, sd) : levelCalcSeite(sd).levels
    const istGiebelSeite = giebel.firstEntlangLaenge ? (sd === 'left' || sd === 'right') : (sd === 'front' || sd === 'back')
    let h = giebel.traufe
    if (istGiebelSeite) {
      const halb = (sd === 'front' || sd === 'back' ? building.lengthM : building.widthM || 0) / 2
      // Höhe in der Feldmitte: so stufen sich die Lagen wie das Dach-Dreieck ab (Randfelder eine Lage niedriger als die Mitte)
      const naechster = Math.abs((vonM + bisM) / 2)
      h = halb > 0 ? giebel.traufe + (giebel.first - giebel.traufe) * Math.max(0, 1 - naechster / halb) : giebel.first
    }
    return lagenBisRinne(h, sd)
  }
  /** Wandfläche einer Seite (m²): Traufseite = Länge × Traufe, Giebelseite = Rechteck + Dreieck. */
  const seitenWandFlaecheM2 = (sd: 'front' | 'back' | 'left' | 'right', laenge: number): number => {
    const prof = profilAn(sd)
    if (prof) { const n = 20; let sum = 0; for (let i = 0; i < n; i++) sum += profilKanteM(prof, -laenge / 2 + laenge * (i + 0.5) / n); return laenge * sum / n }
    if (pult) return laenge * (pultWandHoeheM(sd, 0))
    if (!giebel) return laenge * (traufeAllseitig ? building.eavesHeightM : building.heightM)
    const istGiebelSeite = giebel.firstEntlangLaenge ? (sd === 'left' || sd === 'right') : (sd === 'front' || sd === 'back')
    return laenge * giebel.traufe + (istGiebelSeite ? 0.5 * laenge * (giebel.first - giebel.traufe) : 0)
  }

  const fields: ScaffoldField[] = []
  const levels: ScaffoldLevel[] = []
  // Fußausgleich je Feld bei schrägem Hang (Ausgleichsstiel + Spindel), für Hinweis und Stückliste
  const abtreppFuesse: { side: SeitenId; feldIndex: number; ausgleichM: number; stielM: number; spindelM: number; spindel80: boolean }[] = []

  // Bestimme zu bebauende Seiten
  const activeSides: ('front' | 'back' | 'left' | 'right')[] = building.sides && building.sides.length > 0 ? building.sides : ['front']

  // Ausgesparte Balkone: in diesen Bereichen steht kein Gerüstfeld (alle Lagen).
  const luecken = balkonLuecken(building.balconies)
  const istInLuecke = (side: SeitenId, a: number, len: number) => luecken[side].some((l) => ueberdeckt(l.von, l.bis, a, len))
  let lueckeFelder = 0, lueckeLaengeM = 0, lueckeFlaecheM2 = 0
  const merkeLuecke = (side: SeitenId, levelIndex: number, fieldLength: number, hoeheM: number) => {
    if (levelIndex === 0) { lueckeFelder += 1; lueckeLaengeM += fieldLength; lueckeFlaecheM2 += fieldLength * hoeheM }
  }

  const abschnittsAnker: ScaffoldAnchor[] = []
  let helmFlaecheM2 = 0
  let verdecktFlaecheM2 = 0
  // Seiten mit eingerüsteter Wand: ganz oder erst ab einer Höhe (Wand verdeckt, z. B. durch einen Anbau) – für den LV-Text
  let vollSeitenAnzahl = 0
  const teilSeitenListe: { seite: 'front' | 'back' | 'left' | 'right'; abM: number }[] = []
  let innenFlaecheM2 = 0
  let innenFelder = 0
  // Einfaches Gebäude (ohne Abschnitte): Länge, Felder und Fläche zählen ALLE gewählten Seiten
  // (vorne/hinten = Gebäudelänge, links/rechts = Gebäudebreite), so wie auch die Felder im Modell.
  const seitenLaengeM = (sd: 'front' | 'back' | 'left' | 'right') => (sd === 'front' || sd === 'back' ? building.lengthM : building.widthM || 0)
  const einfachSeitenDivs = activeSides.map((sd) => teile(seitenLaengeM(sd)))
  const abschnittDivs = abschnitte
    ? abschnitte.map((sec, si) => teile(sec.laengeM, si < abschnitte.length - 1))
    : null

  for (const side of activeSides) {
    if (abschnitte && abschnittDivs) {
      // --- Gestuftes Gebäude: je Abschnitt eigene Felder/Lagen ---
      const w = building.widthM || 0
      // Eigene Tiefe und Mittellinie je Abschnitt (Standard: Gebäudetiefe, mittig)
      const tiefe = (sec: BuildingSection) => sec.tiefeM && sec.tiefeM > 0 ? sec.tiefeM : w
      const mitteZ = (sec: BuildingSection) => -w / 2 - 0.5 + (sec.versatzM ?? 0)
      const rueckZ = (sec: BuildingSection) => mitteZ(sec) - tiefe(sec) / 2
      const wandAbst = (sd: 'front' | 'back' | 'left' | 'right') => dSeite(sd) + GEBAEUDE_SZENEN_VERSATZ_M // Wand → Mitte der inneren Gerüstlinie (= eingestellter Wandabstand)
      const fzVorne = (sec: BuildingSection) => mitteZ(sec) + tiefe(sec) / 2 + wandAbst('front')
      const fzHinten = (sec: BuildingSection) => rueckZ(sec) - wandAbst('back')
      const tiefeDivs = new Map<number, typeof fieldDiv>()
      const divTiefe = (t: number) => { if (!tiefeDivs.has(t)) tiefeDivs.set(t, t === w ? fieldDivWidth : teile(t)); return tiefeDivs.get(t)! }
      type HelmInfo = { roofH: number; laengeM: number }
      const runs: { div: typeof fieldDiv; hoeheM: number; along: number; aktiv: boolean; helm?: HelmInfo; abHoehe: number; dachAb?: (along: number) => number; fixedO?: number; innen?: boolean; fz?: number; tiefeM: number; bein?: 'left' | 'right' }[] = []
      const helmVon = (sec: BuildingSection): HelmInfo | undefined => (helmAktiv(sec, building) ? { roofH: sec.roofHoeheM!, laengeM: sec.laengeM } : undefined)
      if (side === 'front' || side === 'back') {
        let cursor = -building.lengthM / 2
        abschnitte.forEach((sec, si) => { runs.push({ div: abschnittDivs[si], hoeheM: sec.hoeheM, along: cursor, aktiv: sec.geruest !== false, helm: helmVon(sec), abHoehe: sec.geruestAbHoeheM?.[side] ?? 0, fz: side === 'front' ? fzVorne(sec) : fzHinten(sec), tiefeM: tiefe(sec) }); cursor += sec.laengeM })
        // Seitenstücke an den Flanken der Vorbauten dieser Seite
        for (const bein of vorbauPlan?.beine ?? []) {
          if (bein.vorbauSeite !== side) continue
          runs.push({ div: divTiefe(bein.laengeM), hoeheM: abschnitte[0].hoeheM, along: bein.vonZ, aktiv: true, abHoehe: 0, innen: true, tiefeM: bein.laengeM, fixedO: bein.xM, bein: bein.seite })
        }
      } else {
        const sec = side === 'left' ? abschnitte[0] : abschnitte[abschnitte.length - 1]
        runs.push({ div: divTiefe(tiefe(sec)), hoeheM: sec.hoeheM, along: rueckZ(sec), aktiv: sec.geruest !== false, helm: helmVon(sec), abHoehe: sec.geruestAbHoeheM?.[side] ?? 0, tiefeM: tiefe(sec) })
        // Innenwände: Wo ein eingerüsteter Abschnitt an einen nicht eingerüsteten, niedrigeren Nachbarn
        // (z. B. Turm am Kirchenschiff) grenzt, wird seine Wand zum Nachbarn erst über dessen
        // höchstem Punkt (Traufe + Dach) eingerüstet.
        const gesamtL = abschnitte.reduce((t, a) => t + a.laengeM, 0)
        let xGrenze = -gesamtL / 2
        abschnitte.forEach((a, i) => {
          xGrenze += a.laengeM
          const nb = side === 'right' ? abschnitte[i + 1] : undefined
          const nbL = side === 'left' ? abschnitte[i - 1] : undefined
          const nachbar = nb ?? nbL
          if (!nachbar || a.geruest === false || nachbar.geruest !== false) return
          const nbTop = nachbar.hoeheM + (nachbar.roofHoeheM ?? 0)
          if (a.hoeheM <= nbTop + 0.5) return
          const xIf = side === 'right' ? xGrenze : xGrenze - a.laengeM
          // Das Gerüst steht auf dem Dach des Nachbarn: Satteldach = Firstlinie in Gebäudemitte, Traufe an den Rändern.
          const nbForm = nachbar.roofForm ?? building.roofForm
          const nbMitte = mitteZ(nachbar), nbHalb = tiefe(nachbar) / 2
          const dachAb = (along: number): number => {
            // Außerhalb der Tiefe des Nachbarn steht keine Wand davor: dort ist die Turmwand ab Boden frei.
            if (Math.abs(along - nbMitte) > nbHalb + 0.01) return 0
            if (nbForm === 'satteldach' && (nachbar.roofHoeheM ?? 0) > 0) {
              const rel = Math.min(1, Math.abs(along - nbMitte) / nbHalb)
              return nachbar.hoeheM + (nachbar.roofHoeheM ?? 0) * (1 - rel)
            }
            return nbTop
          }
          const abBoden = !!building.seitenAbBoden?.includes(side)
          runs.push({ div: divTiefe(tiefe(a)), hoeheM: a.hoeheM, along: rueckZ(a), aktiv: true, helm: helmVon(a), abHoehe: abBoden ? 0 : nbTop, dachAb: abBoden ? undefined : dachAb, innen: true, tiefeM: tiefe(a),
            fixedO: side === 'right' ? xIf + 0.5 + dSeite('right') : xIf - 0.5 - dSeite('left') })
        })
      }
      // Lage der inneren Gerüstlinie je Seite (Gebäude ist 0,5 m nach hinten versetzt)
      const fixed = side === 'front' ? dSeite('front')
        : side === 'back' ? -dSeite('back') - w - 1
        : side === 'left' ? -building.lengthM / 2 - 0.5 - dSeite('left')
        : building.lengthM / 2 + 0.5 + dSeite('right')
      // Tiefste Höhe, ab der die Wand eingerüstet wird (an den Kanten); 0 = ganze Wand
      let seiteVoll = false
      for (const run of runs) {
        if (!run.aktiv) continue
        let cumL = 0, abMin = Infinity
        const probe = (x: number) => { const ab = run.dachAb ? run.dachAb(x) : run.abHoehe; if (ab > 0) abMin = Math.min(abMin, ab) }
        probe(run.along) // Kante am Anfang der Wand
        for (const fl of run.div.distribution) { probe(run.along + cumL + fl / 2); cumL += fl }
        probe(run.along + cumL) // Kante am Ende der Wand
        if (Number.isFinite(abMin)) teilSeitenListe.push({ seite: side, abM: Math.round(abMin * 100) / 100 })
        else if (!run.innen) seiteVoll = true
      }
      if (seiteVoll) vollSeitenAnzahl++
      const proLage = new Map<number, ScaffoldField[]>()
      const hauptRuns = runs.filter((r) => !r.bein).length
      runs.forEach((run, ri) => {
        if (!run.aktiv) return
        const fixedRun = run.fz ?? fixed
        const fx = run.fixedO ?? fixedRun
        if (run.innen) { innenFlaecheM2 += run.tiefeM * run.hoeheM; innenFelder += run.div.fields }
        const rl = system ? (hangA ? calculateLevels(run.hoeheM - hangA.off, system, hangA.off) : calculateLevels(run.hoeheM, system)) : levelCalc
        rl.levelsData.forEach((levelData) => {
          let cum = 0
          run.div.distribution.forEach((fieldLength, fi) => {
            const list = proLage.get(levelData.index) || []
            const along = run.along + cum + fieldLength / 2
            cum += fieldLength
            const abFeld = run.dachAb ? run.dachAb(along) : run.abHoehe
            if (abFeld > 0 && levelData.topY <= abFeld + 0.01) { verdecktFlaecheM2 += fieldLength * (levelData.topY - levelData.bottomY); return }
            const fs = run.bein ?? side
            const isFB = fs === 'front' || fs === 'back'
            if (istInLuecke(fs, isFB ? along : along + w / 2 + 0.5, fieldLength)) { merkeLuecke(fs, levelData.index, fieldLength, run.hoeheM); return }
            // Gelände (Vorbau + Hang): unterhalb der Geländelinie kein Belag; am untersten Belag Ausgleichsstiel + Fußspindel je Ständer
            let fussA: (AusgleichTeil & { von?: AusgleichTeil; bis?: AusgleichTeil; vonAussen?: AusgleichTeil; bisAussen?: AusgleichTeil }) | null = null
            if (hangA && system) {
              const px = isFB ? along : fx, pz = isFB ? fixedRun : along
              const pA = isFB ? [px - fieldLength / 2, pz] : [px, pz - fieldLength / 2], pB = isFB ? [px + fieldLength / 2, pz] : [px, pz + fieldLength / 2]
              const gA = hangA.boden(pA[0], pA[1]), gB = hangA.boden(pB[0], pB[1]), gM = hangA.boden(px, pz)
              // Äußere Ständerreihe: eine Gerüstbreite weiter außen (anderes Gelände, z. B. an den Flanken eines Vorbaus)
              const nrm = fs === 'front' ? [0, 1] : fs === 'back' ? [0, -1] : fs === 'left' ? [-1, 0] : [1, 0]
              const bAussen = scaffoldWidthM - 0.075
              const gAo = hangA.boden(pA[0] + nrm[0] * bAussen, pA[1] + nrm[1] * bAussen), gBo = hangA.boden(pB[0] + nrm[0] * bAussen, pB[1] + nrm[1] * bAussen)
              const fussHoch = Math.max(gA, gB, gM, gAo, gBo)
              if (levelData.bottomY < fussHoch - 1e-6) return
              if (levelData.bottomY - rasterLagenH < fussHoch - 1e-6) {
                const t = ausgleichTeile(levelData.bottomY - gM, system)
                if (t) {
                  fussA = { ...t }
                  const aA = feldEntlangFassade(fs as SeitenId, pA[0], pA[1], ursprungGebaeude), aB = feldEntlangFassade(fs as SeitenId, pB[0], pB[1], ursprungGebaeude)
                  const [gVon, gBis] = aA <= aB ? [gA, gB] : [gB, gA]
                  const tv = ausgleichTeile(Math.max(0, levelData.bottomY - gVon), system), tb = ausgleichTeile(Math.max(0, levelData.bottomY - gBis), system)
                  if (tv) fussA.von = tv
                  if (tb) fussA.bis = tb
                  const [goVon, goBis] = aA <= aB ? [gAo, gBo] : [gBo, gAo]
                  const tvo = ausgleichTeile(Math.max(0, levelData.bottomY - goVon), system), tbo = ausgleichTeile(Math.max(0, levelData.bottomY - goBis), system)
                  if (tvo) fussA.vonAussen = tvo
                  if (tbo) fussA.bisAussen = tbo
                  abtreppFuesse.push({ side: fs as SeitenId, feldIndex: list.length, ausgleichM: Math.round((levelData.bottomY - gM) * 100) / 100, ...t })
                }
              }
            }
            const field: ScaffoldField = {
              id: `field-${side}-${run.bein ? 'bein' + run.bein + '-' : ''}${levelData.index}-${list.length}`,
              index: list.length,
              lengthM: fieldLength,
              widthM: scaffoldWidthM,
              positionX: parseFloat((isFB ? along : fx).toFixed(3)),
              positionY: levelData.bottomY,
              positionZ: parseFloat((isFB ? fixedRun : along).toFixed(3)),
              side: fs as 'front' | 'back' | 'left' | 'right',
              levelIndex: levelData.index,
              isCorner: !run.bein && ((ri === 0 && fi === 0) || (ri === hauptRuns - 1 && fi === run.div.distribution.length - 1)),
              ...(fussA ? { fuss: fussA } : {}),
            }
            list.push(field)
            proLage.set(levelData.index, list)
            fields.push(field)
          })
        })
        // Verankerungen je Abschnitt
        if (run.hoeheM > 6) {
          const anchorLevels = Math.floor(rl.levels / 2)
          for (let al = 0; al < anchorLevels; al++) {
            const yAnchor = (al * 2 + 2) * levelCalc.levelHeightM + (hangA?.off ?? 0)
            for (let f = 0; f < run.div.fields; f += 2) {
              const along = run.along + f * run.div.fieldLengthM + run.div.fieldLengthM / 2
              const abA = run.dachAb ? run.dachAb(along) : run.abHoehe
              if (abA > 0 && yAnchor < abA) continue
              const fs = run.bein ?? side
              if (istInLuecke(fs, fs === 'front' || fs === 'back' ? along : along + w / 2 + 0.5, 0)) continue
              let xPos = 0, zPos = 0
              if (fs === 'front') { xPos = along; zPos = fixedRun + scaffoldWidthM / 2 }
              else if (fs === 'back') { xPos = along; zPos = fixedRun - scaffoldWidthM / 2 }
              else { xPos = fs === 'left' ? fx - scaffoldWidthM / 2 : fx + scaffoldWidthM / 2; zPos = along }
              abschnittsAnker.push({ id: `anchor-${side}-${ri}-${al}-${f}`, positionX: xPos, positionY: yAnchor, positionZ: zPos, side: fs as 'front' | 'back' | 'left' | 'right', type: 'fassadenanker' })
            }
          }
        }
        // Dachhelm: Lagen über dem Schaft, je Lage nach innen versetzt und kürzer
        if (run.helm) {
          const rasterH = levelCalc.levelHeightM
          const isFB = side === 'front' || side === 'back'
          const halbMin = Math.min(run.helm.laengeM, run.tiefeM) / 2
          const ersteLage = rl.levels
          for (let idx = ersteLage; ; idx++) {
            const bottom = parseFloat((idx * rasterH).toFixed(2))
            if (bottom >= run.hoeheM + run.helm.roofH - 0.01) break
            const d = halbMin * Math.max(0, bottom - run.hoeheM) / run.helm.roofH
            const laenge = (isFB ? run.helm.laengeM : run.tiefeM) - 2 * d
            if (laenge < 1.5) break
            const hdiv = teile(laenge)
            const fixedH = side === 'front' || side === 'right' ? fx - d : fx + d
            let cumH = 0
            hdiv.distribution.forEach((fl, fi) => {
              const list = proLage.get(idx) || []
              const alongH = run.along + d + cumH + fl / 2
              cumH += fl
              const field: ScaffoldField = {
                id: `field-${side}-${idx}-${list.length}`,
                index: list.length,
                lengthM: fl,
                widthM: scaffoldWidthM,
                positionX: parseFloat((isFB ? alongH : fixedH).toFixed(3)),
                positionY: bottom,
                positionZ: parseFloat((isFB ? fixedH : alongH).toFixed(3)),
                side: side as 'front' | 'back' | 'left' | 'right',
                levelIndex: idx,
                isCorner: fi === 0 || fi === hdiv.distribution.length - 1,
              }
              list.push(field)
              proLage.set(idx, list)
              fields.push(field)
              helmFlaecheM2 += fl * rasterH
              // Anker am Helm: in jeder zweiten Lage an jedem zweiten Feld, an der Außenkante der Lage
              if (idx % 2 === 1 && fi % 2 === 0) {
                const wandX = isFB ? alongH : (side === 'left' ? fixedH - scaffoldWidthM / 2 : fixedH + scaffoldWidthM / 2)
                const wandZ = isFB ? (side === 'front' ? fixedH + scaffoldWidthM / 2 : fixedH - scaffoldWidthM / 2) : alongH
                abschnittsAnker.push({ id: `anchor-helm-${side}-${idx}-${fi}-${abschnittsAnker.length}`, positionX: wandX, positionY: (idx + 1) * rasterH, positionZ: wandZ, side: side as 'front' | 'back' | 'left' | 'right', type: 'fassadenanker' })
              }
            })
          }
        }
      })
      ;(hangA ? hangA.levelCalc : levelCalc).levelsData.forEach((levelData) => {
        levels.push({ id: `level-${side}-${levelData.index}`, index: levelData.index, heightM: levelCalc.levelHeightM, bottomY: levelData.bottomY, topY: levelData.topY, fields: proLage.get(levelData.index) || [] })
      })
      continue
    }
    // Positionierung je Seite
    let zOffset = 0
    let xOffset = 0
    let useLengthDiv = fieldDiv
    let rotation = 0

    switch (side) {
      case 'front':
        zOffset = dSeite('front')
        useLengthDiv = fieldDiv
        break
      case 'back':
        zOffset = -dSeite('back') - (building.widthM || 0) - 1
        useLengthDiv = fieldDiv
        break
      case 'left':
        xOffset = -building.lengthM / 2 - 0.5 - dSeite('left')
        useLengthDiv = fieldDivWidth
        rotation = Math.PI / 2
        break
      case 'right':
        xOffset = building.lengthM / 2 + 0.5 + dSeite('right')
        useLengthDiv = fieldDivWidth
        rotation = Math.PI / 2
        break
    }

    levelCalcSeite(side as SeitenId).levelsData.forEach((levelData) => {
      const levelId = `level-${side}-${levelData.index}`
      const levelFields: ScaffoldField[] = []

      useLengthDiv.distribution.forEach((fieldLength, fieldIndex) => {
        const fieldId = `field-${side}-${levelData.index}-${fieldIndex}`
        const totalLength = useLengthDiv.distribution.reduce((a, b) => a + b, 0)

        let xPos = 0
        let zPos = 0
        // Feldmitte aus der Summe der vorherigen Feldlängen (das Restfeld ist kürzer als die übrigen; mit fieldIndex × Feldlänge
        // lag das letzte Feld versetzt und überlappte das vorletzte)
        const vorherLaenge = useLengthDiv.distribution.slice(0, fieldIndex).reduce((x, y) => x + y, 0)

        if (side === 'front' || side === 'back') {
          xPos = vorherLaenge - totalLength / 2 + fieldLength / 2
          zPos = zOffset
        } else {
          xPos = xOffset
          zPos = vorherLaenge - totalLength / 2 + fieldLength / 2 - (building.widthM || 0) / 2 - 0.5
        }

        if (dachRegel) {
          const mitteAlong = side === 'front' || side === 'back' ? xPos : zPos + (building.widthM || 0) / 2 + 0.5
          if (levelData.index >= lagenAn(side, mitteAlong - fieldLength / 2, mitteAlong + fieldLength / 2)) return
        }
        // Schräger Hang: unterhalb der Geländelinie dieses Feldes steht kein Belag (Abtreppung). Am untersten Belag entsteht ein Fußausgleich.
        let fussT: (AusgleichTeil & { von?: AusgleichTeil; bis?: AusgleichTeil }) | null = null
        if (gLinieSeite[side as SeitenId] || ankerAktiv()) {
          const tAlong = totalLength > 0 ? (vorherLaenge + fieldLength / 2) / totalLength : 0.5
          const fussM = gFussFeld(side as SeitenId, tAlong)
          // Maßgeblich ist das höchste Gelände unter dem Feld (bergseitiges Ende), nicht die Feldmitte: sonst steckt dort der Ständer im Boden
          const tvF = totalLength > 0 ? vorherLaenge / totalLength : 0, tbF = totalLength > 0 ? (vorherLaenge + fieldLength) / totalLength : 1
          const fussHoch = Math.max(fussM, gFussFeld(side as SeitenId, tvF), gFussFeld(side as SeitenId, tbF))
          if (levelData.bottomY < fussHoch - 1e-6) return // Belag läge unter dem Gelände → weglassen
          if (levelData.bottomY - rasterLagenH < fussHoch - 1e-6) { // unterster Belag dieses Feldes: Ausgleich bis zum Gelände
            const t = system ? ausgleichTeile(levelData.bottomY - fussM, system) : null
            if (t) {
              fussT = { ...t }
              // Jeder Ständer steht auf seinem eigenen Geländepunkt (Feldanfang / Feldende), nicht nur auf dem der Feldmitte
              const gEnde = (tt: number) => levelData.bottomY - gFussFeld(side as SeitenId, tt)
              const tv = totalLength > 0 ? vorherLaenge / totalLength : 0, tb = totalLength > 0 ? (vorherLaenge + fieldLength) / totalLength : 1
              const tvT = system ? ausgleichTeile(Math.max(0, gEnde(tv)), system) : null, tbT = system ? ausgleichTeile(Math.max(0, gEnde(tb)), system) : null
              if (tvT) fussT.von = tvT
              if (tbT) fussT.bis = tbT
            }
            if (t) { abtreppFuesse.push({ side: side as SeitenId, feldIndex: fieldIndex, ausgleichM: Math.round((levelData.bottomY - fussM) * 100) / 100, ...t }) }
          }
        }
        if (istInLuecke(side, side === 'front' || side === 'back' ? xPos : zPos + (building.widthM || 0) / 2 + 0.5, fieldLength)) { merkeLuecke(side, levelData.index, fieldLength, building.heightM); return }
        const isCorner = fieldIndex === 0 || fieldIndex === useLengthDiv.distribution.length - 1

        const field: ScaffoldField = {
          id: fieldId,
          index: fieldIndex,
          lengthM: fieldLength,
          widthM: scaffoldWidthM,
          positionX: parseFloat(xPos.toFixed(3)),
          positionY: levelData.bottomY,
          positionZ: parseFloat(zPos.toFixed(3)),
          side: side as 'front' | 'back' | 'left' | 'right',
          levelIndex: levelData.index,
          isCorner,
          ...(fussT ? { fuss: fussT } : {}),
        }
        fields.push(field)
        levelFields.push(field)
      })

      levels.push({ id: levelId, index: levelData.index, heightM: levelCalc.levelHeightM, bottomY: levelData.bottomY, topY: levelData.topY, fields: levelFields })
    })
  }

  // Mit Vorbauten wurde nur für die Gerüstberechnung in Abschnitte zerlegt: das Gebäude selbst bleibt das einfache Gebäude
  if (vorbauPlan) building = ursprungGebaeude
  // Verankerungen (alle Seiten)
  const anchors: ScaffoldAnchor[] = []
  if (abschnitte) anchors.push(...abschnittsAnker)
  else if (building.heightM > 6) {
    for (const side of activeSides) {
      const anchorLevels = Math.floor(levelCalcSeite(side as SeitenId).levelsData.length / 2)
      for (let al = 0; al < anchorLevels; al++) {
        const yAnchor = gSeite(side as SeitenId) + (al * 2 + 2) * levelCalc.levelHeightM
        const div = side === 'front' || side === 'back' ? fieldDiv : fieldDivWidth
        for (let f = 0; f < div.fields; f += 2) {
          const totalLength = div.distribution.reduce((a, b) => a + b, 0)
          const pos = f * div.fieldLengthM - totalLength / 2 + div.fieldLengthM / 2
          if (istInLuecke(side, pos, 0)) continue
          if (dachRegel && yAnchor > gSeite(side as SeitenId) + lagenAn(side, pos - div.fieldLengthM / 2, pos + div.fieldLengthM / 2) * rasterLagenH) continue

          let xPos = 0
          let zPos = 0
          if (side === 'front') { xPos = pos; zPos = dSeite('front') + scaffoldWidthM / 2 }
          else if (side === 'back') { xPos = pos; zPos = -dSeite('back') - scaffoldWidthM / 2 - (building.widthM || 0) - 1 }
          else if (side === 'left') { xPos = -building.lengthM / 2 - 0.5 - dSeite('left') - scaffoldWidthM / 2; zPos = pos - (building.widthM || 0) / 2 - 0.5 }
          else if (side === 'right') { xPos = building.lengthM / 2 + 0.5 + dSeite('right') + scaffoldWidthM / 2; zPos = pos - (building.widthM || 0) / 2 - 0.5 }

          anchors.push({ id: `anchor-${side}-${al}-${f}`, positionX: xPos, positionY: yAnchor, positionZ: zPos, side: side as 'front' | 'back' | 'left' | 'right', type: 'fassadenanker' })
        }
      }
    }
  }

  // Türen freihalten: In der Türöffnung darf keine Stange stehen. Alle Felder vor der Tür (bei Aufschlag nach außen
  // inklusive Flügelweite) werden über so viele Lagen freigehalten, dass der Durchgangsrahmen-Binder oberhalb der Tür liegt;
  // die Randfelder links und rechts der Öffnung werden verstärkt (zweiter Rahmen am Rand, zusätzliche Diagonale).
  if (opt?.tuerenFreihalten === true && !(building.umriss && building.umriss.length >= 3)) {
    const tueren = generateBuildingFeatures(building).filter((f) => f.type === 'door')
    const betroffeneTueren = new Set<string>()
    const aussenTueren = new Set<string>()
    const lagenTop = (i: number, sd?: string): number | undefined => (sd ? (levels.find((l) => l.index === i && l.id === `level-${sd}-${i}`) ?? levels.find((l) => l.index === i)) : levels.find((l) => l.index === i))?.topY
    const lagenAnzahl = levels.reduce((m, l) => Math.max(m, l.index + 1), 0)
    let maxK = 0
    const ueberbaut: string[] = []
    for (const t of tueren) {
      if (building.tueren?.find((x) => `door-${x.id}` === t.id)?.ueberbauen) { ueberbaut.push(t.id); continue }
      // Aufschlag nach außen: der Flügel schlägt ins Gerüst; Freiraum = Türbreite + Flügelweite dort, wohin der Flügel zurückklappt (Annahme: bis 180°)
      const spec = building.tueren?.find((x) => `door-${x.id}` === t.id)
      const aussen = spec?.aufschlag === 'aussen'
      const flWeite = aussen ? t.widthM / (spec?.fluegel === 2 ? 2 : 1) : 0
      const extraMinus = aussen ? (spec?.fluegel === 2 || (spec?.anschlag ?? 'minus') === 'minus' ? flWeite : 0) : 0
      const extraPlus = aussen ? (spec?.fluegel === 2 || spec?.anschlag === 'plus' ? flWeite : 0) : 0
      // Anzahl freizuhaltender Lagen: erste Lage, deren Oberkante minus Binder über der Türoberkante liegt
      let K = 1
      while (K < lagenAnzahl && (lagenTop(K - 1, t.side) ?? Infinity) - BINDER_UNTERKANTE_M < t.heightM) K++
      maxK = Math.max(maxK, K)
      for (const f of fields) {
        if (f.side !== t.side || f.levelIndex >= K) continue
        const a = feldEntlangFassade(f.side, f.positionX, f.positionZ, building)
        if (ueberdeckt(t.offsetAlongM - t.widthM / 2 - extraMinus, t.offsetAlongM + t.widthM / 2 + extraPlus, a, f.lengthM)) {
          f.durchgang = true
          if (f.levelIndex === K - 1) f.durchgangOben = true
          else f.durchgangOffen = true
          if (aussen) aussenTueren.add(t.id)
          betroffeneTueren.add(t.id)
        }
      }
    }
    const durchfahrten = tueren.filter((t) => building.tueren?.find((x) => `door-${x.id}` === t.id)?.durchfahrt && betroffeneTueren.has(t.id))
    if (durchfahrten.length > 0) warnings.push({ type: 'warning', code: 'DURCHFAHRT_BRUECKE', message: `${durchfahrten.length} Durchfahrt(en): Die Felder darunter sind frei, darüber überbrückt der Binder in ${(lagenTop(maxK - 1) ?? 0).toFixed(1).replace('.', ',')} m Höhe. Die Überbrückung (Träger, Auflager, Lastabtrag) wird NICHT bemessen – nach Herstellerunterlage bzw. Statik ergänzen. Die Stückliste enthält nur die Regelteile der Felder.` })
    if (ueberbaut.length > 0) warnings.push({ type: 'warning', code: 'TUER_ZUGEBAUT', message: `${ueberbaut.length} Tür(en) werden vom Gerüst überbaut (so gewählt): Belag, Rahmen und Geländer laufen durch die Türöffnung, die Tür ist nicht benutzbar. Der Zugang muss an anderer Stelle liegen.` })
    // Randfelder verstärken
    const along = (f: ScaffoldField) => feldEntlangFassade(f.side, f.positionX, f.positionZ, building)
    let nVerstaerkt = 0
    for (const n of fields) {
      if (n.durchgang) continue
      for (const d of fields) {
        if (!d.durchgang || d.side !== n.side || d.levelIndex !== n.levelIndex) continue
        const plusAnOeffnung = Math.abs(along(n) + n.lengthM / 2 - (along(d) - d.lengthM / 2)) < 0.05
        const minusAnOeffnung = Math.abs(along(n) - n.lengthM / 2 - (along(d) + d.lengthM / 2)) < 0.05
        if (!plusAnOeffnung && !minusAnOeffnung) continue
        n.verstaerkt = { ...(n.verstaerkt ?? {}), ...(plusAnOeffnung ? { plus: true } : {}), ...(minusAnOeffnung ? { minus: true } : {}) }
      }
      if (n.verstaerkt) nVerstaerkt++
    }
    if (betroffeneTueren.size > 0) {
      const nFelder = fields.filter((f) => f.durchgang).length
      warnings.push({ type: 'info', code: 'TUER_DURCHGANG', message: `${betroffeneTueren.size} Tür(en) freigehalten: ${nFelder} Feld(er) über ${maxK} Lage(n) sind Durchgang – in der Türöffnung stehen keine Rahmen, Diagonalen, Querriegel, Netze oder Planen, und unterhalb des Binders entfallen Belag, Geländer und Bordbrett. Der Durchgangsrahmen-Binder (Artikel ${DURCHGANG_ARTIKELNUMMER}, je Feld ein Stück) liegt oberhalb der Tür; Preis und Gewicht kommen aus dem Lager. Die ${nVerstaerkt} Randfelder links und rechts sind verstärkt (zweiter Rahmen am Rand, zusätzliche Diagonale). Welche Teile ein Durchgang bei Ihrem System braucht, Lastabtragung, Verankerung und Statik bitte nach Zulassung/Aufbauanleitung prüfen.` })
      if (maxK > 2) warnings.push({ type: 'warning', code: 'TUER_LAGEN', message: `Die Tür ist so hoch, dass ${maxK} Lagen freigehalten werden: der Binder überbrückt die Öffnung in ${(lagenTop(maxK - 1) ?? 0).toFixed(1).replace('.', ',')} m Höhe. Bitte Türhöhe prüfen; eine so große Überbrückung braucht eine statische Nachweisführung.` })
    }
    if (aussenTueren.size > 0) {
      warnings.push({ type: 'info', code: 'TUER_AUFSCHLAG', message: `${aussenTueren.size} Tür(en) öffnen nach außen: der Freiraum umfasst Türbreite plus Flügelweite auf der Anschlagseite (Annahme: der Flügel schlägt bis zur Wand zurück). Seitliche Absicherung an den Enden der Öffnung bitte prüfen.` })
    }
  }
  // Option „Türen freihalten“ aus: Das Gerüst wird durch die Türen gebaut. Das ist erlaubt (z. B. Tür wird nicht benutzt), aber sonst
  // ein Fehler mit Sicherheitsfolgen (Zugang versperrt, bei Aufschlag nach außen sogar Tür nicht zu öffnen) – deshalb deutlich melden.
  else if (opt?.tuerenFreihalten === false && !(building.umriss && building.umriss.length >= 3)) {
    const zugebaut = generateBuildingFeatures(building).filter((f) => f.type === 'door').filter((t) => {
      const spec = building.tueren?.find((x) => `door-${x.id}` === t.id)
      const flWeite = spec?.aufschlag === 'aussen' ? t.widthM / (spec?.fluegel === 2 ? 2 : 1) : 0
      return fields.some((f) => f.side === t.side && f.levelIndex === 0 && ueberdeckt(t.offsetAlongM - t.widthM / 2 - flWeite, t.offsetAlongM + t.widthM / 2 + flWeite, feldEntlangFassade(f.side, f.positionX, f.positionZ, building), f.lengthM))
    })
    if (zugebaut.length > 0) warnings.push({ type: 'warning', code: 'TUER_ZUGEBAUT', message: `${zugebaut.length} Tür(en) werden vom Gerüst überbaut (Belag, Rahmen und Geländer laufen durch die Türöffnung), weil „Türen freihalten“ ausgeschaltet ist. Die Tür ist so nicht benutzbar${zugebaut.some((t) => building.tueren?.find((x) => `door-${x.id}` === t.id)?.aufschlag === 'aussen') ? '; bei Aufschlag nach außen lässt sie sich auch nicht öffnen' : ''}. Bitte „Türen freihalten“ einschalten, wenn die Tür gebraucht wird.` })
  }


  if (lueckeFelder > 0 || luecken.front.length + luecken.back.length + luecken.left.length + luecken.right.length > 0) {
    const nAus = (building.balconies ?? []).filter((b) => b.modus === 'ausgespart').length
    warnings.push({ type: 'info', code: 'BALKON_AUSGESPART', message: `${nAus} Balkon(e) ausgespart: vor jedem Balkon entfällt die ganze Feldspalte (alle Lagen). Fläche, Felder und Stückliste sind entsprechend gekürzt.` })
  }
  if ((building.balconies ?? []).some((b) => b.modus === 'durchlaufend' && b.depthM > 0)) {
    warnings.push({ type: 'info', code: 'BALKON_KONSOLEN', message: 'Durchlaufende Balkone: Konsolen sind eingeplant (Näherung wie im Aufmaß: (Felder + 1) × aufgerundet(Auskragung ÷ 0,73 m) je Lage). Die Gerüstlinie wird nicht um die Auskragung verschoben – bitte mit der Aufbau- und Verwendungsanleitung des Systems prüfen.' })
  }

  if (dachRegel) {
    const seite0 = (activeSides[0] ?? 'front') as SeitenId
    const prof0 = profilAn(seite0)
    const rinneM = prof0 ? profilKanteM(prof0, 0) : giebel ? giebel.traufe : pult ? pultWandHoeheM(seite0, 0) : building.eavesHeightM
    const obersterBelagM = (levelCalcSeite(seite0).levelsData[0]?.bottomY ?? gSeite(seite0)) + lagenBisRinne(rinneM, seite0) * rasterLagenH
    warnings.push({ type: 'info', code: 'OBERSTER_BELAG_RINNE', message: `Geneigtes Dach: Das Gerüst endet an der Rinne (Traufe ${rinneM.toFixed(2)} m) mit dem obersten Belag bei ${obersterBelagM.toFixed(2)} m – das sind ${Math.abs(obersterBelagM - rinneM).toFixed(2)} m ${obersterBelagM >= rinneM ? 'über' : 'unter'} der Rinne (Regel: höchstens ${BELAG_UEBER_RINNE_M.toFixed(1)} m darüber, alle Beläge waagerecht). Für Dacharbeiten ist ein höheres Gerüst bzw. Fanggerüst gesondert zu planen.` })
  }
  // Bei geneigtem Dach (Rinnen-Regel): nur die tatsächlich gebauten Lagen führen und zählen, nicht die Lagen bis zum First
  const maxLagenDach = dachRegel && fields.length ? Math.max(...fields.map((f) => f.levelIndex + 1)) : levelCalc.levels
  // Mit Vorbau: Kennzahlen wie beim einfachen Gebäude über alle gewählten Seiten (Abschnittsrechnung zählt nur eine Seite)
  const vorbauKennzahlen = vorbauPlan && abschnitte ? (() => {
    const hoehe = abschnitte[0].hoeheM
    const beine = vorbauPlan.beine.filter((b) => activeSides.includes(b.vorbauSeite))
    // Am Hang beginnt das Gerüst nicht in Lage 0: gezählt wird die Lage mit den meisten Feldern (Grundlinie des Gerüsts)
    const jeLage = new Map<number, ScaffoldField[]>()
    fields.forEach((f) => jeLage.set(f.levelIndex, [...(jeLage.get(f.levelIndex) ?? []), f]))
    const ebene0 = [...jeLage.entries()].sort((a, b) => b[1].length - a[1].length || a[0] - b[0])[0]?.[1] ?? []
    return {
      laenge: ebene0.reduce((t, f) => t + f.lengthM, 0),
      felder: ebene0.length,
      flaeche: activeSides.reduce((t, sd) => t + seitenLaengeM(sd) * hoehe, 0) + beine.reduce((t, b) => t + b.laengeM * hoehe, 0),
    }
  })() : null
  if (Object.keys(hangSeiteM).length > 0) {
    const nameSeite: Record<string, string> = { front: 'vorne', back: 'hinten', left: 'links', right: 'rechts' }
    const teile = (Object.entries(hangSeiteM) as [SeitenId, number][]).filter(([sd]) => activeSides.includes(sd)).map(([sd, g]) => `${nameSeite[sd]} ${g > 0 ? '+' : ''}${String(g).replace('.', ',')} m`)
    if (teile.length) warnings.push({ type: 'info', code: 'HANG_GERUEST', message: `Gelände je Seite (bezogen auf ±0,00): ${teile.join(', ')}. Fußpunkt, Lagen, Anker und Fläche folgen dem Gelände; die Lagen liegen dadurch nicht mehr auf den Geschosshöhen. Spindelauszug, Untergrund und Zugang (Treppe) am tiefsten Punkt bitte vor Ort prüfen.` })
    // Schräger Hang: Fuß-Abtreppung je Feld mit Ausgleichsstiel + Spindel
    const fuesseAktiv = abtreppFuesse.filter((f) => activeSides.includes(f.side))
    if (fuesseAktiv.length) {
      const stielZahl = new Map<number, number>()
      let mitSpindel = 0, mitS80 = 0
      for (const f of fuesseAktiv) {
        if (f.stielM > 0) stielZahl.set(f.stielM, (stielZahl.get(f.stielM) ?? 0) + 1)
        if (f.spindelM > 0.01) mitSpindel++
        if (f.spindel80) mitS80++
      }
      const stielTxt = [...stielZahl.entries()].sort((a, b) => b[0] - a[0]).map(([m, n]) => `${n}× Ausgleichsstiel ${String(m).replace('.', ',')} m`).join(', ')
      const s80 = mitS80 > 0 ? ` ${mitS80} Fuß(e) brauchen die verstärkte Fußspindel 80 (bis 0,55 m), da die Standardspindel (0,41 m) nicht reicht.` : ''
      warnings.push({ type: 'info', code: 'HANG_ABTREPPUNG', message: `Schräger Hang: Der Gerüstfuß treppt je Feld ab. Ausgleich am Fuß: ${stielTxt || 'nur Fußspindel'}, dazu ${mitSpindel} Fußspindel-Auszüge.${s80} Werte nach Layher-Standardlängen; vor Ort und mit der Zulassung prüfen.` })
    }
    // Prüfung: Fuß schwebt über dem Gelände, wenn Ausgleichsstiel + Fußspindel (max. 0,55 m mit Spindel 80) die Lücke nicht schließen
    const schwebend = fuesseAktiv.filter((f) => f.spindelM > 0.55 + 1e-6)
    if (schwebend.length) warnings.push({ type: 'error', code: 'HANG_FUSS_SCHWEBT', message: `${schwebend.length} Ständer stehen nicht auf dem Gelände: Die Lücke ist größer als Ausgleichsstiel plus Fußspindel (größte Lücke ${Math.max(...schwebend.map((f) => f.stielM + f.spindelM)).toFixed(2)} m). Längeren Ausgleichsstiel oder eine Lage tiefer ansetzen.` })
    const tuerAmHang = (building.tueren ?? []).filter((t) => (hangSeiteM[t.side] ?? 0) <= -rasterLagenH)
    if (tuerAmHang.length) warnings.push({ type: 'warning', code: 'HANG_TUER', message: `${tuerAmHang.length} Tür(en) an Seiten, deren Gelände mehr als eine Lage tiefer liegt: Die Freihaltung rechnet ab ±0,00, die unteren Lagen davor sind geschlossen. Zugang bitte prüfen.` })
  }
  const preliminaryModel: CADModel = {
    building,
    system,
    fields,
    levels: dachRegel ? levels.filter((l) => l.index < maxLagenDach) : levels,
    anchors,
    components3D: [],
    totalLengthM: vorbauKennzahlen ? vorbauKennzahlen.laenge : (abschnitte ? abschnitte.filter((a) => a.geruest !== false).reduce((sum, a) => sum + a.laengeM, 0) : einfachSeitenDivs.reduce((sum, d) => sum + d.fields * d.fieldLengthM, 0)) - lueckeLaengeM,
    totalHeightM: building.heightM,
    totalAreaM2: vorbauKennzahlen ? vorbauKennzahlen.flaeche - lueckeFlaecheM2 : (abschnitte ? stufenFlaecheM2(abschnitte, activeSides, building.widthM || 0) + helmFlaecheM2 + innenFlaecheM2 - verdecktFlaecheM2 : activeSides.reduce((sum, sd) => sum + seitenWandFlaecheM2(sd, seitenLaengeM(sd)) - gSeite(sd as SeitenId) * seitenLaengeM(sd), 0)) - lueckeFlaecheM2,
    fieldCount: vorbauKennzahlen ? vorbauKennzahlen.felder : (abschnittDivs ? abschnittDivs.reduce((sum, d, i) => sum + (abschnitte![i].geruest === false ? 0 : d.fields), 0) + innenFelder : einfachSeitenDivs.reduce((sum, d) => sum + d.fields, 0)) - lueckeFelder,
    levelCount: hangA ? new Set(fields.map((f) => f.levelIndex)).size : system && ankerAktiv() ? Math.max(...activeSides.map((sd) => levelCalcSeite(sd as SeitenId).levels)) : dachRegel ? maxLagenDach : (Object.keys(hangSeiteM).length ? Math.max(...activeSides.map((sd) => levelCalcSeite(sd as SeitenId).levels)) : levelCalc.levels),
    warnings
  }

  // Gebaute Fläche: nur der Höhenanteil über der Gebäudehöhe kommt dazu (Lücken, verdeckte Wände usw. bleiben abgezogen)
  const rasterM = levelCalc.levelHeightM
  const obersteLageM = levelCalc.levels * rasterM
  if (abschnitte) preliminaryModel.seitenAufbau = { vollSeiten: vollSeitenAnzahl, teilSeiten: teilSeitenListe }
  preliminaryModel.gebauteFlaecheM2 = abschnitte
    ? preliminaryModel.totalAreaM2 + stufenFlaecheM2(abschnitte, activeSides, building.widthM || 0, rasterM) - stufenFlaecheM2(abschnitte, activeSides, building.widthM || 0)
    : dachRegel || Object.keys(hangSeiteM).length > 0
      ? fields.reduce((sum, f) => sum + f.lengthM * rasterM, 0)
      : preliminaryModel.totalAreaM2 + activeSides.reduce((sum, sd) => sum + seitenLaengeM(sd), 0) * Math.max(0, obersteLageM - building.heightM)
  // Dieselbe Fassadenanalyse auch im normalen Rechteck-Modus ausführen.
  Object.assign(preliminaryModel, analysiereBestaetigteFassaden(building, warnings))
  const components3D = generateScaffoldComponents(preliminaryModel)
  return { ...preliminaryModel, components3D }
}

/** Größter Abstand der ersten Ankerlage über der Aufstandsfläche in m (Vorgabe für den Unterbau am Hang) */
export const ERSTE_ANKERLAGE_MAX_M = 4.0

/**
 * Felder, an denen die unterste Ankerlage mehr als `grenzeM` über der Aufstandsfläche des tiefsten Fußes liegt.
 * Aufstandsfläche = Unterkante der untersten Lage des Feldes minus Fußausgleich (Zusatzrahmen + Stiel + Spindel).
 * Ohne Anker im Modell: null (dafür gibt es eigene Hinweise).
 */
export function ersteAnkerlageZuHoch(fields: ScaffoldField[], levels: ScaffoldLevel[], anchors: Array<{ positionY: number }>, grenzeM = ERSTE_ANKERLAGE_MAX_M): { felder: number; maxM: number; ankerY: number; feldId: string } | null {
  if (!anchors.length) return null
  const ankerY = Math.min(...anchors.map((a) => a.positionY))
  const lageVon = new Map<string, ScaffoldLevel>()
  levels.forEach((l) => l.fields.forEach((f) => lageVon.set(f.id, l)))
  let felder = 0, maxM = 0, feldId = ''
  for (const f of untersteFelderJeStandflaeche(fields)) {
    const l = lageVon.get(f.id) ?? levels.find((x) => x.index === f.levelIndex)
    if (!l) continue
    const fu = f.fuss
    const tief = fu ? Math.max(fu.von || fu.bis ? 0 : ausgleichHoeheM(fu), ausgleichHoeheM(fu.von), ausgleichHoeheM(fu.bis), ausgleichHoeheM(fu.vonAussen), ausgleichHoeheM(fu.bisAussen)) : 0
    const abstand = ankerY - (l.bottomY - tief)
    if (abstand > grenzeM + 1e-6) { felder++; if (abstand > maxM) { maxM = abstand; feldId = f.id } }
  }
  return felder ? { felder, maxM, ankerY, feldId } : null
}

/** Größter Auszug der verstärkten Fußspindel 80 in m; darüber steht ein Fuß nicht mehr auf dem Gelände */
export const SPINDEL_80_WEG_M = 0.55

/**
 * Ständerfüße, deren Spindelauszug über dem Weg der Fußspindel 80 liegt – je Feld alle vier Füße (Feldanfang/-ende, innen/außen);
 * ohne Einzelangaben zählt der Fuß des Feldes. Liefert Anzahl, betroffene Felder (größter Auszug zuerst) und die größte Lücke (Stiel + Spindel).
 */
export function fuesseUeberSpindelweg(fields: ScaffoldField[], grenzeM = SPINDEL_80_WEG_M): { fuesse: number; maxLueckeM: number; felder: Array<{ id: string; kante?: number; index: number; maxSpindelM: number }> } {
  let fuesse = 0, maxLueckeM = 0
  const felder: Array<{ id: string; kante?: number; index: number; maxSpindelM: number }> = []
  for (const f of fields) {
    const fu = f.fuss
    if (!fu) continue
    const einzeln = [fu.von, fu.bis, fu.vonAussen, fu.bisAussen].filter((t): t is AusgleichTeil => !!t)
    const teile = einzeln.length ? einzeln : [fu]
    const drueber = teile.filter((t) => t.spindelM > grenzeM + 1e-6)
    if (!drueber.length) continue
    fuesse += drueber.length
    maxLueckeM = Math.max(maxLueckeM, ...drueber.map((t) => t.stielM + t.spindelM))
    felder.push({ id: f.id, kante: f.kante, index: f.index, maxSpindelM: Math.max(...drueber.map((t) => t.spindelM)) })
  }
  felder.sort((a, b) => b.maxSpindelM - a.maxSpindelM)
  return { fuesse, maxLueckeM, felder }
}

/** Übliche Werte für Rahmengerüste, NUR als gekennzeichnete Annahme, wenn ein System keine belegten Ausgleichsdaten hat (siehe HANG_AUSGLEICH_ANNAHME). */
const AUSGLEICH_ANNAHME = { fussspindelWegM: 0.4, anschlagRasterM: 0.5, stielLaengenM: [0.5, 1.0, 1.5], quelle: 'Annahme (nicht herstellerbelegt)' }
const hangIgnoriert = (o: GeruestOptionen | undefined): CADWarning | null => {
  const werte = (['front', 'back', 'left', 'right'] as const).filter((sd) => Math.abs(o?.gelaendeSeiteM?.[sd] ?? 0) >= 0.01)
  return werte.length ? { type: 'warning', code: 'HANG_NICHT_UNTERSTUETZT', message: 'Gelände je Seite (Hang) ist eingetragen, wird aber bei Gebäuden mit Umriss, Höhenabschnitten oder Vorbau noch nicht berücksichtigt: Das Gerüst steht hier auf einheitlichem Gelände (±0,00). Höhen, Lagen und Mengen bitte von Hand prüfen.' } : null
}

/**
 * Gerüst für ein Gebäude mit frei gezeichnetem Umriss (Vieleck).
 * Jede Kante bekommt einen eigenen Feldstrang auf der Innenlinie (Abstand
 * `abstandM` vor der Wand). Zwischen zwei Kanten endet der Strang am Schnittpunkt
 * der beiden Innenlinien. Außenecken werden mit einem Eckbelag geschlossen.
 */
/** Führt die eigenständige Fassadenanalyse unabhängig vom CAD-/Gerüstmodus aus. */
function analysiereBestaetigteFassaden(
  building: BuildingParams,
  warnings: CADWarning[]
): Pick<CADModel, 'fassadenFlaechen' | 'fassadenAbschnitte'> {
  if (!building.fassadenGeschosse?.length) return {}
  const analyse = fassadenFlaechenAusGeschossen(building.fassadenGeschosse)
  if (!analyse.ok) {
    warnings.push({ type: 'warning', code: 'FASSADEN_ANALYSE_FEHLER', message: `Fassadenanalyse nicht möglich: ${analyse.fehler}` })
    return {}
  }
  const abschnitte = erzeugeFassadenAbschnitte(analyse.flaechen)
  if (!abschnitte.ok) {
    warnings.push({ type: 'warning', code: 'FASSADEN_ABSCHNITTE_FEHLER', message: `Fassadenabschnitte nicht möglich: ${abschnitte.fehler}` })
    return { fassadenFlaechen: analyse.flaechen }
  }
  warnings.push({
    type: 'info',
    code: 'FASSADEN_ANALYSE',
    message: `${analyse.flaechen.length} sichtbare Fassadenflächen (${abschnitte.abschnitte.length} gerichtete Abschnitte, ${analyse.gesamtFlaecheM2.toFixed(1)} m²) aus bestätigten Geschosskonturen berechnet. Die Gerüstfelder folgen derzeit weiterhin dem bestehenden Gebäudeumriss bzw. Rechteck; Fassaden-Rücksprünge sind noch nicht automatisch eingerüstet.`
  })
  return { fassadenFlaechen: analyse.flaechen, fassadenAbschnitte: abschnitte.abschnitte }
}

/** Feldfolge einer Kante prüfen: Anfang (in Zählrichtung) und Ende (am Kantenende). Passt die Summe genau (±2 cm), gilt sie. Ist sie kürzer, teilt die Berechnung den Rest zwischen Anfang und Ende
 *  selbst auf (Hinweis); ist sie länger oder unbrauchbar, gilt die automatische Teilung (Warnung mit der echten Gerüstlänge). Felder, die keine Katalogmaße des Systems sind, werden gemeldet.
 *  Es wird nichts stillschweigend geändert. */
function feldFolgeTeilung(anfang: number[], ende: number[], laengeM: number, kante: number, warnings: CADWarning[], system: GeruestSystem | null, auto: () => { distribution: number[]; fields: number; fieldLengthM: number }): { distribution: number[]; fields: number; fieldLengthM: number } {
  const m2 = (v: number) => v.toFixed(2).replace('.', ',')
  const k = `Kante ${kante + 1}`
  const alle = [...anfang, ...ende]
  if (alle.some((l) => !(l > 0.3 && l <= 6))) {
    warnings.push({ type: 'warning', code: 'FELDFOLGE_UNGUELTIG', message: `${k}: Die Feldfolge enthält eine Länge außerhalb von 0,3 bis 6 m – es gilt die automatische Teilung.` })
    return auto()
  }
  const summe = Math.round(alle.reduce((a, b) => a + b, 0) * 100) / 100
  const rest = Math.round((laengeM - summe) * 100) / 100
  let distribution: number[] | null = null
  let fieldLengthM = alle[0]
  if (Math.abs(rest) <= 0.02) distribution = [...anfang, ...ende]
  else if (rest >= 0.5) {
    const a = auto()
    const l = a.fieldLengthM
    const teile: number[] = []
    let r = rest
    while (r > l + 0.005) { teile.push(l); r = Math.round((r - l) * 100) / 100 }
    if (r > 0.02) { if (r >= 0.3 || teile.length === 0) teile.push(r); else teile[teile.length - 1] = Math.round((teile[teile.length - 1] + r) * 100) / 100 }
    distribution = [...anfang, ...teile, ...ende]
    fieldLengthM = anfang[0] ?? ende[0] ?? l
    warnings.push({ type: 'info', code: 'FELDFOLGE_REST', message: `${k}: Gerüstlänge ${m2(laengeM)} m, die Feldfolge ergibt ${m2(summe)} m – die restlichen ${m2(rest)} m wurden ${ende.length > 0 && anfang.length > 0 ? 'zwischen Anfang und Ende ' : ''}automatisch aufgeteilt.` })
  }
  if (!distribution) {
    warnings.push({ type: 'warning', code: 'FELDFOLGE_PASST_NICHT', message: `${k}: Gerüstlänge ${m2(laengeM)} m, die Feldfolge ergibt ${m2(summe)} m – sie passt nicht, es gilt die automatische Teilung.` })
    return auto()
  }
  if (system) {
    const sonder = [...new Set(distribution.filter((l) => !system.feldlangenM.some((c) => Math.abs(c - l) < 0.005)))]
    if (sonder.length > 0) warnings.push({ type: 'info', code: 'FELDFOLGE_SONDERFELD', message: `${k}: ${sonder.map(m2).join(' m, ')} m ${sonder.length === 1 ? 'ist' : 'sind'} kein Katalogmaß von ${system.hersteller} ${system.systemName} (${system.feldlangenM.map(m2).join(' / ')} m) – Sonderfeld, Bauteile vor dem Bestellen prüfen.` })
  }
  return { distribution, fields: distribution.length, fieldLengthM }
}

function generiereUmrissModell(
  gebaeude: BuildingParams,
  system: GeruestSystem | null,
  scaffoldWidthM: number,
  abstandM: number,
  vorWarnungen: CADWarning[],
  teile: (laengeM: number) => { distribution: number[]; fields: number; fieldLengthM: number }
): CADModel {
  const warnings: CADWarning[] = [...vorWarnungen]
  // Fassadenanalyse bleibt unabhängig von der bestehenden Gerüst-Feldberechnung.
  const { fassadenFlaechen, fassadenAbschnitte } = analysiereBestaetigteFassaden(gebaeude, warnings)
  // Hang im Umriss-Modus: Gelände folgt derselben Fläche wie die 3D-Darstellung (gelaendeHoeheFn über das umschließende Rechteck);
  // der Gerüstfuß treppt je Feld ab. hangU (tiefster Punkt unter dem Gerüst) wird nach der Eckenberechnung gesetzt.
  let hangU = 0
  // Ursprung des Lagenrasters: ohne geneigtes Dach der tiefste Geländepunkt (hangU); mit geneigtem Dach (Rinnen-Regel) so verschoben, dass der oberste Belag
  // genau auf Traufe + BELAG_UEBER_RINNE_M liegt – wie im Rechteck-Modus führt die Dachkante, nicht das Gelände. Ohne Hang bleibt es 0.
  let rasterU = 0
  const umriss = zentriereUmriss(normalisiereUmriss(gebaeude.umriss!))
  const box = umrissBox(umriss)
  // Bestätigte Geschosse liegen in der Plan-Basis des Hauptumrisses: um dieselbe Verschiebung in die Szene legen wie der Hauptumriss
  const rohUmriss = normalisiereUmriss(gebaeude.umriss!)
  const versatz = { x: umriss[0].x - rohUmriss[0].x, z: umriss[0].z - rohUmriss[0].z }
  const geschossKoerper = (gebaeude.fassadenGeschosse ?? []).length >= 2
    ? gebaeude.fassadenGeschosse!.filter((g) => g.umriss.length >= 3 && g.obenM > 0).map((g) => ({ name: g.name, obenM: g.obenM, umriss: g.umriss.map((q) => ({ x: Math.round((q.x + versatz.x) * 100) / 100, z: Math.round((q.z + versatz.z) * 100) / 100 })) }))
    : []
  const building: BuildingParams = {
    ...gebaeude,
    umriss,
    ...(geschossKoerper.length >= 2 ? { geschossKoerper } : { geschossKoerper: undefined }),
    oberbau: gebaeude.oberbau && gebaeude.oberbau.length > 0
      ? gebaeude.oberbau.map((f) => ({ art: f.art, p: f.p.map(([x, y, z]) => [Math.round((x + versatz.x) * 100) / 100, y, Math.round((z + versatz.z) * 100) / 100] as [number, number, number]) }))
      : undefined,
    untergeschossKoerper: gebaeude.untergeschoss && gebaeude.untergeschoss.length >= 3
      ? gebaeude.untergeschoss.map((q) => ({ x: Math.round((q.x + versatz.x) * 100) / 100, z: Math.round((q.z + versatz.z) * 100) / 100 }))
      : undefined,
    grundgrenzeLinien: gebaeude.planGrundgrenze && gebaeude.planGrundgrenze.length
      ? gebaeude.planGrundgrenze.map((q) => ({ x1: Math.round((q.x1 + versatz.x) * 100) / 100, z1: Math.round((q.z1 + versatz.z) * 100) / 100, x2: Math.round((q.x2 + versatz.x) * 100) / 100, z2: Math.round((q.z2 + versatz.z) * 100) / 100 }))
      : undefined,
    terrassen: (gebaeude.planTerrassen ?? []).map((t) => {
      const floors = Math.max(1, gebaeude.floors || 1)
      const hs = gebaeude.floorHeightsM?.length === floors ? gebaeude.floorHeightsM : Array(floors).fill(gebaeude.heightM / floors)
      const f = Math.min(Math.max(0, Math.round(t.ebene)), floors - 1)
      const cx = t.x + versatz.x, cz = t.z + versatz.z
      return { ebene: t.ebene, x0: cx - t.laengeM / 2, z0: cz - t.tiefeM / 2, x1: cx + t.laengeM / 2, z1: cz + t.tiefeM / 2, bottomY: hs.slice(0, f).reduce((a: number, h: number) => a + h, 0) }
    }),
    lengthM: Math.round(box.lengthM * 100) / 100,
    widthM: Math.round(box.widthM * 100) / 100,
    balconies: undefined,
    balconyCount: 0,
    sides: ['front', 'back', 'left', 'right'],
  }
  if (building.heightM <= 0) warnings.push({ type: 'error', code: 'BUILDING_HEIGHT_ZERO', message: 'Gebäudehöhe muss größer als 0 sein.' })
  if (building.heightM > 40) warnings.push({ type: 'warning', code: 'HEIGHT_VERY_HIGH', message: 'Gebäudehöhe > 40m – Statik prüfen lassen!' })
  warnings.push({ type: 'info', code: 'UMRISS_MODUS', message: `Gebäude mit Umriss (${umriss.length} Ecken): Das Gerüst läuft um alle Kanten. Balkone werden im Umriss-Modus noch nicht berücksichtigt (Fenster und Türen werden nach Kantenlänge verteilt); die Treppe steht an der längsten Kante.` })
  if ((gebaeude.sections?.length ?? 0) >= 2) warnings.push({ type: 'info', code: 'UMRISS_OHNE_ABSCHNITTE', message: 'Im Umriss-Modus gilt eine einheitliche Gebäudehöhe – die Abschnitte werden ignoriert.' })
  if ((gebaeude.balconies?.length ?? 0) > 0) warnings.push({ type: 'warning', code: 'UMRISS_OHNE_BALKONE', message: 'Balkone werden im Umriss-Modus noch nicht berücksichtigt (nicht ausgespart, keine Konsolen).' })

  const kanten = umrissKanten(umriss)
  const ecken = umrissEcken(kanten)
  const n = kanten.length
  // Eigene Höhe je Kante (z. B. niedrigerer Anbau): die Lagen enden dort an der jeweiligen Kantenhöhe
  const kHoeheNorm = kantenHoehenNormalisiert(gebaeude.umriss!, gebaeude.umrissKantenHoeheM)
  // Keine Eingabe je Kante: Rücksprünge aus den bestätigten Geschossen ableiten (Kante ohne höheres Geschoss darüber endet an ihrem Geschoss)
  const kHoeheAusGeschossen = !kHoeheNorm && geschossKoerper.length >= 2 ? kantenHoehenAusGeschossen(umriss, geschossKoerper, building.heightM) : null
  if (gebaeude.umrissKantenHoeheM && !kHoeheNorm) warnings.push({ type: 'warning', code: 'UMRISS_KANTENHOEHE_UNGUELTIG', message: 'Die Höhen je Kante passen nicht zum Umriss (Anzahl oder Wert) und werden ignoriert – es gilt die einheitliche Gebäudehöhe.' })
  // Satteldach mit bekannten Giebelkanten: Giebelkanten bis First, Traufseiten bis Rinne (nur Gerüsthöhe je Kante, die Wände werden dadurch nicht verändert)
  const giebelAktiv = !kHoeheNorm && !kHoeheAusGeschossen && building.roofForm === 'satteldach' && building.eavesHeightM > 0 && building.eavesHeightM < building.heightM - 0.3 && Array.isArray(gebaeude.giebelKanten)
  const kHoeheAusGiebel = giebelAktiv ? kantenHoehenNormalisiert(gebaeude.umriss!, gebaeude.umriss!.map((_, i) => (gebaeude.giebelKanten!.includes(i) ? building.heightM : building.eavesHeightM))) : null
  const kHoehe = kHoeheNorm ?? kHoeheAusGeschossen ?? kHoeheAusGiebel
  const giebelD = typeof gebaeude.giebelAbstandM === 'number' && gebaeude.giebelAbstandM >= 0.3 && gebaeude.giebelAbstandM <= 3 ? gebaeude.giebelAbstandM : BELAG_UNTER_FLACHDACHKANTE_M
  building.umriss && (building.umrissKantenHoeheM = kHoeheNorm ?? undefined) // ab hier in der Reihenfolge des normalisierten Umrisses
  // Geneigtes Dach (Pult-, Walm-, Mansardendach) mit bekannter Traufe: wie im Rechteck-Modus endet das Gerüst an der Rinne – der oberste Belag liegt
  // höchstens BELAG_UEBER_RINNE_M über der Traufe, nicht erst an der First-Höhe. Eigene Höhen je Kante (Eingabe) gelten unverändert.
  const rinneRegelUmriss = !kHoeheNorm && !!system && (building.roofForm === 'walmdach' || building.roofForm === 'mansardendach' || building.roofForm === 'pultdach') && building.eavesHeightM > 0 && building.eavesHeightM < building.heightM - 0.3
  // Pultdach (bekannte oder unbekannte niedrige Seite): Belag mindestens BELAG_UNTER_DACHKANTE_PULT_M unter der Dachkante; höchste Wand = First. Alle anderen geneigten Dächer: wie bisher.
  const pultNeu = rinneRegelUmriss && building.roofForm === 'pultdach'
  const obererBelagZielU = pultNeu ? building.heightM - BELAG_UNTER_DACHKANTE_PULT_M : building.eavesHeightM + BELAG_UEBER_RINNE_M
  const hoeheBisRinne = (h: number): number => {
    if (!rinneRegelUmriss || !system) return h
    const r = system.rasterHoeheM
    const n = Math.max(1, Math.floor((obererBelagZielU - rasterU) / r + 1e-6))
    return Math.min(h, rasterU + n * r)
  }
  // Kanten des obersten Geschosses (Höhe = Gebäudehöhe) enden bei geneigtem Dach an der Rinne, niedrigere Teile an ihrer eigenen Höhe
  const traufeBisRinne = (): number => {
    const r = system?.rasterHoeheM ?? 2
    return rasterU + Math.max(1, Math.floor((building.eavesHeightM + BELAG_UEBER_RINNE_M - rasterU) / r + 1e-6)) * r
  }
  // Pultdach mit bekannter niedriger Seite: Die Kanten der niedrigen Seite enden an der Rinne, die der hohen Seite an der First-Kante,
  // Seitenkanten steigen dazwischen (Mittelwert). Außennormale: front = +z, back = −z, right = +x, left = −x.
  const pultNiedrigU = pultNeu ? gebaeude.geruestOptionen?.pultNiedrigeSeite : undefined
  // Dachkante an der Wand: tiefster Punkt der Dachebene über der Kante (Dachmodell, lib/cad/dach-modell.ts); ohne bekannte Seite überall die Traufe (vorsichtig)
  const dachModellU = dachModellAus(building.roofForm, building.eavesHeightM, building.heightM, pultNiedrigU ?? null, umriss)
  const pultKanteZiel = (idx: number): number => dachkanteAnWand(dachModellU, kanten[idx].von, kanten[idx].bis).tiefsteM - BELAG_UNTER_DACHKANTE_PULT_M
  const pultKanteHoehe = (idx: number): number => {
    const r = system?.rasterHoeheM ?? 2
    const n = Math.max(1, Math.floor((pultKanteZiel(idx) - rasterU) / r + 1e-6))
    return Math.min(building.heightM, rasterU + n * r)
  }
  // Seitenwände eines Pultdachs, über denen die Dachkante steigt: das Gerüst steigt in Stufen mit (jedes Feld höchstens bis 1 m unter seine niedrigste Dachkante)
  const pultSteigt = (idx: number): boolean => {
    if (!pultNeu || !pultNiedrigU || (kHoehe && kHoehe[idx] < building.heightM - 1e-6)) return false
    const d = dachkanteAnWand(dachModellU, kanten[idx].von, kanten[idx].bis)
    return d.hoechsteM - d.tiefsteM > 0.3
  }
  const pultKanteHoeheMax = (idx: number): number => {
    const r = system?.rasterHoeheM ?? 2
    const d = dachkanteAnWand(dachModellU, kanten[idx].von, kanten[idx].bis)
    const n = Math.max(1, Math.floor((d.hoechsteM - BELAG_UNTER_DACHKANTE_PULT_M - rasterU) / r + 1e-6))
    return Math.min(building.heightM, rasterU + n * r)
  }
  /** Lagen eines Feldes auf einer steigenden Pultwand: oberster Belag höchstens bis 1 m unter die niedrigste Dachkante im Feld, nie unter die Lagen der niedrigen Dachkante */
  const pultFeldLagen = (k: (typeof kanten)[number], von: number, bis: number): number => {
    const r = system?.rasterHoeheM ?? 2
    let tiefste = Infinity
    for (let q = 0; q <= 6; q++) {
      const sm = Math.max(0, Math.min(k.laengeM, von + ((bis - von) * q) / 6))
      tiefste = Math.min(tiefste, dachHoeheAn(dachModellU, k.von.x + k.u[0] * sm, k.von.z + k.u[1] * sm))
    }
    const nDach = Math.floor((tiefste - BELAG_UNTER_DACHKANTE_PULT_M - rasterU) / r + 1e-6)
    const nBasis = Math.max(1, Math.floor((pultKanteZiel(k.index) - rasterU) / r + 1e-6))
    return Math.min(kanteLagen(k.index), Math.max(nBasis, nDach))
  }
  // Pultdach: Kanten ohne eigene Höhe – auch die, die nach den bestätigten Geschossen bis zur Gebäudehöhe reichen – folgen der Dachkante ihrer Seite; Rücksprünge (niedrigere Kanten) behalten ihre Geschosshöhe
  const kanteHoehe = (idx: number): number => pultNeu && (!kHoehe || kHoehe[idx] >= building.heightM - 1e-6) ? (pultSteigt(idx) ? pultKanteHoeheMax(idx) : pultKanteHoehe(idx)) : kHoehe
    ? (kHoeheAusGiebel
      ? (kHoehe[idx] >= building.heightM - 1e-6 ? building.heightM : Math.min(building.heightM, traufeBisRinne()))
      : (kHoehe[idx] >= building.heightM - 1e-6 ? hoeheBisRinne(kHoehe[idx]) : kHoehe[idx]))
    : hoeheBisRinne(building.heightM)
  // Giebelkante: oberster Belag mindestens BELAG_UNTER_FLACHDACHKANTE_M (1 m) unter dem First, nie darüber
  const giebelKanteIdx = (idx: number): boolean => !!kHoeheAusGiebel && kHoehe![idx] >= building.heightM - 1e-6
  const kanteLagen = (idx: number): number => system ? calculateLevels(kanteHoehe(idx) - rasterU, system, rasterU, giebelKanteIdx(idx) ? giebelD : 0).levels : 1
  // Dachlinie über einer Giebelkante: obere Kontur der Giebelwand-Flächen (aus dem amtlichen Modell); ohne passende Flächen ein symmetrisches Dreieck Traufe → First → Traufe
  const giebelProfil = new Map<number, (sm: number) => number>()
  const giebelProfilVon = (k: (typeof kanten)[number]): ((sm: number) => number) => {
    const L = k.laengeM, eaves = building.eavesHeightM, H = building.heightM
    const segs: { s0: number; y0: number; s1: number; y1: number }[] = []
    for (const f of building.oberbau ?? []) {
      if (f.art !== 'wand') continue
      const q = f.p.map(([x, y, z]) => ({ sm: (x - k.von.x) * k.u[0] + (z - k.von.z) * k.u[1], nm: (x - k.von.x) * k.n[0] + (z - k.von.z) * k.n[1], y }))
      if (!q.every((v) => Math.abs(v.nm) < 0.35 && v.sm > -0.35 && v.sm < L + 0.35)) continue
      for (let i = 0; i < q.length; i++) { const a2 = q[i], b2 = q[(i + 1) % q.length]; segs.push({ s0: Math.min(a2.sm, b2.sm), y0: a2.sm <= b2.sm ? a2.y : b2.y, s1: Math.max(a2.sm, b2.sm), y1: a2.sm <= b2.sm ? b2.y : a2.y }) }
    }
    return (sm: number): number => {
      const x = Math.max(0, Math.min(L, sm))
      if (segs.length === 0) return eaves + (H - eaves) * (1 - Math.abs((2 * x) / L - 1))
      let best = eaves
      for (const g of segs) {
        if (x < g.s0 - 1e-6 || x > g.s1 + 1e-6) continue
        const y = g.s1 - g.s0 < 1e-6 ? Math.max(g.y0, g.y1) : g.y0 + ((g.y1 - g.y0) * (x - g.s0)) / (g.s1 - g.s0)
        if (y > best) best = y
      }
      return Math.min(H, best)
    }
  }
  /** Anzahl Lagen eines Feldes an einer Giebelkante: oberster Belag mindestens giebelD unter der niedrigsten Dachlinie im Feld, nie unter den Traufseiten */
  const giebelProf = (k: (typeof kanten)[number]): ((sm: number) => number) => {
    if (!giebelProfil.has(k.index)) giebelProfil.set(k.index, giebelProfilVon(k))
    return giebelProfil.get(k.index)!
  }
  /** Mittlere Höhe der Giebelwand über der Kante (Wandfläche = Länge × Mittelwert) */
  const giebelMittelHoehe = (k: (typeof kanten)[number]): number => {
    const prof = giebelProf(k)
    let sum = 0
    for (let q = 0; q < 40; q++) sum += prof(((q + 0.5) / 40) * k.laengeM)
    return sum / 40
  }
  const giebelFeldLagen = (k: (typeof kanten)[number], von: number, bis: number): number => {
    if (!system) return 1
    const prof = giebelProf(k)
    const r = system.rasterHoeheM
    let tiefste = Infinity
    for (let q = 0; q <= 6; q++) tiefste = Math.min(tiefste, prof(von + ((bis - von) * q) / 6))
    const nDach = Math.floor((tiefste - giebelD - rasterU) / r + 1e-6)
    const nTraufe = calculateLevels(traufeBisRinne() - rasterU, system, rasterU).levels
    return Math.min(kanteLagen(k.index), Math.max(nTraufe, nDach))
  }
  if (kHoehe) {
    const hh = [...new Set(kHoehe.map((h) => String(h).replace('.', ',')))]
    if (hh.length > 1) warnings.push({ type: 'info', code: 'UMRISS_KANTENHOEHEN', message: `Gebäudeteile mit unterschiedlicher Höhe (${hh.join(' m, ')} m): Das Gerüst endet je Kante an deren Höhe. Übergänge, Aufstieg und Verankerung an den Höhensprüngen bitte vor Ort prüfen.` })
  }

  // Gerüst-Eckpunkte (Schnitt der Innenlinien); bei fast gegenläufigen Kanten einfach nach außen versetzt
  const eckPunkte = kanten.map((k, i) => {
    const m = kanten[(i + 1) % n]
    const p = geruestEckpunkt(k, m, abstandM)
    if (!p) warnings.push({ type: 'warning', code: 'UMRISS_SPITZE', message: `Ecke ${i + 1}: sehr spitzer Winkel – das Gerüst wird dort nur näherungsweise gezeichnet.` })
    return p ?? { x: k.bis.x + k.n[0] * abstandM, z: k.bis.z + k.n[1] * abstandM }
  })

  const bAussenU = scaffoldWidthM - 0.075
  // Der zentrierte Umriss liegt in Szenen-Koordinaten (Rückseite bei z = −0,5): die Geländefläche steht über der Boxmitte in Gebäude-Koordinaten
  const gfRoh = system ? (gebaeude.gelaendeUeberschreibung ?? gelaendeHoeheFn({ ...gebaeude, lengthM: building.lengthM, widthM: building.widthM, umriss: undefined, sections: undefined } as BuildingParams)) : null
  const gfVersatzZ = gebaeude.gelaendeUeberschreibung ? 0 : building.widthM / 2 + GEBAEUDE_SZENEN_VERSATZ_M
  // Ragt das Untergeschoss (Garage) über das Erdgeschoss hinaus, steht das Gerüst dort auf dessen Dach (±0,00), nicht auf dem Gelände darunter
  const ugFlaeche = building.untergeschossKoerper && building.untergeschossKoerper.length >= 3 ? building.untergeschossKoerper : null
  const imUg = (x: number, z: number): boolean => {
    if (!ugFlaeche) return false
    let drin = false
    for (let i = 0, j = ugFlaeche.length - 1; i < ugFlaeche.length; j = i++) {
      const a = ugFlaeche[i], b = ugFlaeche[j]
      if ((a.z > z) !== (b.z > z) && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) drin = !drin
    }
    return drin
  }
  const gfU: ((x: number, z: number) => number) | null = gfRoh ? (x, z) => { const h = gfRoh(x, z + gfVersatzZ); return imUg(x, z) ? Math.max(h, 0) : h } : null
  if (gfU) {
    let mn = Infinity
    kanten.forEach((k, ki) => {
      const st = eckPunkte[(ki - 1 + n) % n], en = eckPunkte[ki]
      const lg = (en.x - st.x) * k.u[0] + (en.z - st.z) * k.u[1]
      for (let q = 0; q <= 40; q++) {
        const px = st.x + k.u[0] * lg * q / 40, pz = st.z + k.u[1] * lg * q / 40
        for (const d of [0, bAussenU]) { const h = gfU(px + k.n[0] * d, pz + k.n[1] * d); if (Number.isFinite(h)) mn = Math.min(mn, h) }
      }
    })
    if (Number.isFinite(mn) && mn < -0.3) hangU = Math.ceil(Math.max(-15, mn) * 100 - 1e-9) / 100 // nicht unter dem tiefsten Gelände beginnen
  }
  if (!hangU) { const h = hangIgnoriert(gebaeude.geruestOptionen); if (h) warnings.push(h) }
  rasterU = hangU
  if (hangU && system && (rinneRegelUmriss || gebaeude.belagObergrenzeM !== undefined)) {
    // Pultdach: das Raster richtet sich nach der niedrigen Dachkante (Traufe): dort endet der oberste Belag genau 1 m darunter; die hohe Seite steigt nicht über dieses Raster hinaus
    const ok = gebaeude.belagObergrenzeM !== undefined ? gebaeude.belagObergrenzeM : pultNeu ? building.eavesHeightM - BELAG_UNTER_DACHKANTE_PULT_M : obererBelagZielU
    const n0 = Math.max(1, Math.ceil((ok - hangU) / system.rasterHoeheM - 1e-6))
    rasterU = Math.round((ok - n0 * system.rasterHoeheM) * 100) / 100
  }

  const levelCalc = system ? calculateLevels((giebelAktiv ? building.heightM : hoeheBisRinne(building.heightM)) - rasterU, system, rasterU, giebelAktiv ? giebelD : 0) : { levels: 1, levelHeightM: 2.0, levelsData: [{ index: 0, bottomY: 0, topY: 2.0 }] }
  if (giebelAktiv && system) warnings.push({ type: 'info', code: 'OBERSTER_BELAG_RINNE', message: `Satteldach: An den Traufseiten endet das Gerüst an der Rinne (Traufe ${building.eavesHeightM.toFixed(2).replace('.', ',')} m), an den Giebelseiten treppt das Gerüst Feld für Feld mit dem Dach ab: der oberste Belag bleibt je Feld mindestens ${giebelD.toFixed(2).replace('.', ',')} m unter der Dachlinie, höchstens bis unter den First (${building.heightM.toFixed(2).replace('.', ',')} m).` })
  if (rinneRegelUmriss && system && hoeheBisRinne(building.heightM) < building.heightM - 0.01) warnings.push({ type: 'info', code: 'OBERSTER_BELAG_RINNE', message: `Geneigtes Dach: Das Gerüst endet an der Rinne (Traufe ${building.eavesHeightM.toFixed(2).replace('.', ',')} m), der oberste Belag liegt ${building.roofForm === 'pultdach' ? `mindestens ${BELAG_UNTER_DACHKANTE_PULT_M.toFixed(2).replace('.', ',')} m unter der jeweiligen Dachkante (Traufe bzw. First)` : `höchstens ${BELAG_UEBER_RINNE_M.toFixed(2).replace('.', ',')} m über der Traufe`}.` })

  // Feldstränge je Kante (Länge = Abstand der beiden Gerüst-Eckpunkte entlang der Kante)
  // Rechtwinklige Innenecke: beide Kantenstränge enden um eine Gerüstbreite vor dem Schnittpunkt der Innenlinien, in das freie Quadrat kommt ein Eckstück
  // (Eckbelag + Eckpfosten, siehe „ECKFELDER IM UMRISS-MODUS“). Sonst würden sich die Felder dort überlappen. Andere Winkel: wie bisher (Hinweis UMRISS_INNENECKE).
  const innenRecht = (idx: number): boolean => !ecken[idx].konvex && Math.abs(ecken[idx].innenwinkelGrad - 270) <= 1
  const straenge = kanten.map((k, i) => {
    const start0 = eckPunkte[(i - 1 + n) % n]
    const ende = eckPunkte[i]
    const kurzAnf = innenRecht((i - 1 + n) % n) ? scaffoldWidthM : 0
    const kurzEnde = innenRecht(i) ? scaffoldWidthM : 0
    const start = kurzAnf > 0 ? { x: start0.x + k.u[0] * kurzAnf, z: start0.z + k.u[1] * kurzAnf } : start0
    const laenge = (ende.x - start0.x) * k.u[0] + (ende.z - start0.z) * k.u[1] - kurzAnf - kurzEnde
    return { k, start, laenge }
  })
  const uebersprungen = straenge.filter((s) => s.laenge < 0.5)
  uebersprungen.forEach((s) => warnings.push({ type: 'warning', code: 'UMRISS_KANTE_ZU_KURZ', message: `Kante ${s.k.index + 1}: zwischen den Nachbarkanten bleibt nur ${Math.max(0, s.laenge).toFixed(2)} m Platz – dort wird kein Gerüst erzeugt.` }))
  const aktive = straenge.filter((s) => s.laenge >= 0.5 && (!building.geruestNurKanten || building.geruestNurKanten.includes(s.k.index)))
  const divs = new Map<number, { distribution: number[]; fields: number; fieldLengthM: number }>()
  aktive.forEach((s) => {
    const anf = building.feldFolgeKanten?.[s.k.index] ?? []
    const end = building.feldFolgeEndeKanten?.[s.k.index] ?? []
    divs.set(s.k.index, anf.length + end.length > 0 ? feldFolgeTeilung(anf, end, s.laenge, s.k.index, warnings, system, () => teile(s.laenge)) : teile(s.laenge))
  })

  const abtreppFuesseU: { ausgleichM: number; stielM: number; spindelM: number; spindel80: boolean }[] = []
  const luecken = { n: 0, maxM: 0 }
  const ausgleichAnnahme = !!system && !system.hoehenausgleich
  const ausgleichSys = system && ausgleichAnnahme ? { ...system, hoehenausgleich: AUSGLEICH_ANNAHME } : system

  const fields: ScaffoldField[] = []
  const levels: ScaffoldLevel[] = []
  levelCalc.levelsData.forEach((ld) => {
    const lageFelder: ScaffoldField[] = []
    aktive.forEach((s) => {
      const div = divs.get(s.k.index)!
      // Passen die Systemfelder nicht genau (kürzeste Feldlänge > Kante), steht die Reihe über. Der Überstand gehört zur freien Seite
      // (Außenecke), nie in eine Innenecke: dort würde das Feld in die Nachbarreihe oder ins Gebäude ragen.
      const ueberstand = div.distribution.reduce((a, b) => a + b, 0) - s.laenge
      let cum = ueberstand > 0.01 && !ecken[s.k.index].konvex && ecken[(s.k.index - 1 + n) % n].konvex ? -ueberstand : 0
      if ((kHoehe || pultNeu) && ld.index >= kanteLagen(s.k.index)) return
      div.distribution.forEach((fl, fi) => {
        const t = cum + fl / 2
        cum += fl
        // Pultdach (steigende Seitenwand): Lagen je Feld folgen der Dachkante in Stufen; Lage 0 bleibt immer
        if (pultSteigt(s.k.index)) {
          const off = (s.start.x - s.k.von.x) * s.k.u[0] + (s.start.z - s.k.von.z) * s.k.u[1]
          if (ld.index >= pultFeldLagen(s.k, off + cum - fl, off + cum)) return
        }
        // Giebel: Lagen je Feld folgen der Dachlinie (Abtreppung); Lage 0 bleibt immer
        if (giebelAktiv && giebelKanteIdx(s.k.index)) {
          const off = (s.start.x - s.k.von.x) * s.k.u[0] + (s.start.z - s.k.von.z) * s.k.u[1] // Lage des Strangbeginns auf der Kante (negativ = vor der Wand)
          if (ld.index >= giebelFeldLagen(s.k, off + cum - fl, off + cum)) return
        }
        const px = parseFloat((s.start.x + s.k.u[0] * t).toFixed(3))
        const pz = parseFloat((s.start.z + s.k.u[1] * t).toFixed(3))
        let fussTU: (AusgleichTeil & { von?: AusgleichTeil; bis?: AusgleichTeil; vonAussen?: AusgleichTeil; bisAussen?: AusgleichTeil }) | null = null
        if (hangU && system && gfU) {
          // Abtreppung: unterhalb der Geländelinie dieses Feldes kein Belag; am untersten Belag Ausgleichsstiel + Spindel je Ständer
          // (innen und außen, Feldanfang = Kantenanfang). Maßgeblich ist das höchste Gelände unter dem Feld.
          const aX = px - s.k.u[0] * fl / 2, aZ = pz - s.k.u[1] * fl / 2, bX = px + s.k.u[0] * fl / 2, bZ = pz + s.k.u[1] * fl / 2
          const nx = s.k.n[0] * bAussenU, nz = s.k.n[1] * bAussenU
          const gM = gfU(px, pz), gA = gfU(aX, aZ), gB = gfU(bX, bZ), gAo = gfU(aX + nx, aZ + nz), gBo = gfU(bX + nx, bZ + nz)
          const fussHoch = Math.max(gM, gA, gB, gAo, gBo)
          if (ld.bottomY < fussHoch - 1e-6) return
          if (ld.bottomY - levelCalc.levelHeightM < fussHoch - 1e-6) {
            const te = ausgleichTeile(ld.bottomY - gM, ausgleichSys!)
            if (!te) { luecken.n++; luecken.maxM = Math.max(luecken.maxM, ld.bottomY - fussHoch) } // keine belegten Ausgleichsdaten: Fuß steht frei über dem Gelände
            if (te) {
              // je Ständerachse (Feldanfang, Feldende): innerer und äußerer Ständer gemeinsam – bei zu großer Lücke Zusatzrahmen nach unten
              const achseVon = ausgleichAchse(ld.bottomY - gA, ld.bottomY - gAo, ausgleichSys!)
              const achseBis = ausgleichAchse(ld.bottomY - gB, ld.bottomY - gBo, ausgleichSys!)
              fussTU = { ...te, von: achseVon?.innen, bis: achseBis?.innen, vonAussen: achseVon?.aussen, bisAussen: achseBis?.aussen }
              abtreppFuesseU.push({ ausgleichM: Math.round((ld.bottomY - gM) * 100) / 100, ...te })
            }
          }
        }
        const field: ScaffoldField = {
          id: `field-front-${ld.index}-${lageFelder.length}`,
          index: lageFelder.length,
          lengthM: fl,
          widthM: scaffoldWidthM,
          positionX: px,
          positionY: ld.bottomY,
          positionZ: pz,
          side: 'front',
          levelIndex: ld.index,
          isCorner: fi === 0 || fi === div.distribution.length - 1,
          kante: s.k.index,
          yaw: s.k.yaw,
          ...(fussTU ? { fuss: fussTU } : {}),
        }
        lageFelder.push(field)
        fields.push(field)
      })
    })
    levels.push({ id: `level-umriss-${ld.index}`, index: ld.index, heightM: levelCalc.levelHeightM, bottomY: ld.bottomY, topY: ld.topY, fields: lageFelder })
  })
  if (hangU && system && ausgleichAnnahme && abtreppFuesseU.length > 0) warnings.push({ type: 'warning', code: 'HANG_AUSGLEICH_ANNAHME', message: `Hang: Für ${system.hersteller} ${system.systemName} liegen keine belegten Daten zum Höhenausgleich vor. Der Fuß ist mit üblichen Rahmengerüst-Werten gerechnet (Fußspindel bis 0,40 m, Ausgleichsstiele 0,5 / 1,0 / 1,5 m) – das ist eine Annahme, keine Herstellerangabe. Vor dem Einsatz mit dem Hersteller prüfen.` })
  // Zusatzrahmen unter einzelnen Achsen: Hinweis mit den Herstellervorgaben zur Aussteifung und zum Einzelnachweis
  if (hangU) {
    const achsen = fields.flatMap((f) => [f.fuss?.von, f.fuss?.bis].filter((t) => (t?.rahmenM ?? 0) > 0).map(() => f))
    if (achsen.length) {
      const namen = [...new Map(achsen.map((f) => [f.id, f])).values()].slice(0, 6).map((f) => `Kante ${(f.kante ?? 0) + 1} Feld ${f.index + 1}`).join(', ')
      warnings.push({ type: 'warning', code: 'HANG_ZUSATZRAHMEN', fieldId: achsen[0].id, message: `Steiles Gelände: An ${achsen.length} Ständerachse(n) reicht Ausgleichsstiel plus Fußspindel nicht bis zum Boden. Dort steht ein zusätzlicher Stellrahmen unter der untersten Lage, der Rest ist mit Stiel und Spindel ausgeglichen (${namen}). Auflagen für den Unterbau: (1) Längsrichtung: Horizontalstrebe unmittelbar über den Fußspindeln; Geländerholme oder Rohre mit Kupplungen an der Außenseite des unterbauten Rahmens; den unterbauten Bereich in das Diagonalsystem einbinden, sonst Gerüstrohr mit Drehkupplungen diagonal bis unmittelbar über die Fußspindel. (2) Querrichtung: Ständerfuß mit Gerüstrohr und Normalkupplungen oder Querdiagonale an das Gerüst oder einen festen Punkt anschließen, wenn auf Höhe des Unterbaus keine Belagebene eingehängt ist. (3) Fußspindeln nicht schief belasten: Hartholzkeile unterlegen oder schwenkbare Fußspindeln (bis 10° Neigung) mit Aussteifung in Längs- und Querrichtung direkt über den Spindeln. Diese Teile sind nicht in der Stückliste. Abweichung von der Regelausführung: statischer Einzelnachweis erforderlich; Anzahl und Lage von Fußriegeln, Diagonalen und Ankern legt der Nachweis fest. Vorgaben vor dem Einsatz mit der Aufbau- und Verwendungsanleitung des Herstellers abgleichen.` })
    }
  }
  // Prüfung wie beim Rechteck-Gebäude (HANG_FUSS_SCHWEBT), hier je Ständer (innen/außen, Feldanfang/-ende): Bei stark fallendem Gelände
  // unter EINEM Feld richtet sich die unterste Lage nach dem höchsten Punkt – am tiefen Ende reicht Ausgleichsstiel plus Fußspindel dann nicht.
  if (hangU) {
    const schwebend = fuesseUeberSpindelweg(fields)
    if (schwebend.fuesse > 0) {
      const namen = schwebend.felder.slice(0, 6).map((f) => `Kante ${(f.kante ?? 0) + 1} Feld ${f.index + 1} (bis ${f.maxSpindelM.toFixed(2).replace('.', ',')} m)`).join(', ')
      warnings.push({ type: 'error', code: 'HANG_FUSS_SCHWEBT', fieldId: schwebend.felder[0].id, message: `${schwebend.fuesse} Ständer an ${schwebend.felder.length} Feld(ern) stehen nicht auf dem Gelände: Die Lücke ist größer als Ausgleichsstiel plus Fußspindel (zulässiger Spindelauszug ${SPINDEL_80_WEG_M.toFixed(2).replace('.', ',')} m, größte Lücke ${schwebend.maxLueckeM.toFixed(2).replace('.', ',')} m). Betroffen: ${namen}${schwebend.felder.length > 6 ? ' …' : ''}. Das Gelände fällt dort innerhalb eines Feldes zu stark; an diesen Ständern ist ein zusätzlicher Rahmen nach unten oder eine andere Gründung nötig. Stückliste und Zeichnung zeigen dort keinen tragfähigen Fuß.` })
    }
  }
  if (hangU && system && luecken.n > 0) warnings.push({ type: 'warning', code: 'HANG_AUSGLEICH_FEHLT', message: `Hang: Für ${system.hersteller} ${system.systemName} liegen keine belegten Daten zum Höhenausgleich am Fuß (Ausgleichsstiele, Fußspindeln) vor. An ${luecken.n} Feldern steht der Gerüstfuß bis zu ${luecken.maxM.toFixed(2).replace('.', ',')} m über dem Gelände – Fußausgleich bitte vor Ort festlegen (Unterbau/Stiele nach Herstellerangabe).` })
  if (hangU && abtreppFuesseU.length) {
    const stielZahl = new Map<number, number>()
    let s80 = 0
    for (const f of abtreppFuesseU) { if (f.stielM > 0) stielZahl.set(f.stielM, (stielZahl.get(f.stielM) ?? 0) + 1); if (f.spindel80) s80++ }
    const stielTxt = [...stielZahl.entries()].sort((a, b) => b[0] - a[0]).map(([mM, nn]) => `${nn}× Ausgleichsstiel ${String(mM).replace('.', ',')} m`).join(', ')
    warnings.push({ type: 'info', code: 'UMRISS_HANG_ABGETREPPT', message: `Hang im Umriss-Modus: Der Gerüstfuß treppt je Feld entlang der Kanten ab (tiefster Punkt ${hangU.toFixed(2).replace('.', ',')} m). Fußausgleich: ${stielTxt || 'nur Fußspindel'}.${s80 ? ` ${s80} Fuß(e) mit verstärkter Fußspindel 80.` : ''} Nach Layher-Standardlängen; vor Ort prüfen.` })
  }

  // Höhenübersicht je Kante (Pultdach mit bekannter Dachlinie): Dachkante, oberster Belag und Lagen – damit sich jede Wand ohne Nachmessen prüfen lässt
  if (system && pultNeu && levels.length > 0) {
    const zeilen: string[] = []
    for (const k of kanten) {
      const obenM = Math.max(...levels.filter((lv) => lv.fields.some((f) => f.kante === k.index)).map((lv) => lv.topY), -Infinity)
      if (!Number.isFinite(obenM)) continue
      const lagenN = levels.filter((lv) => lv.fields.some((f) => f.kante === k.index)).length
      const dk = dachkanteAnWand(dachModellU, k.von, k.bis)
      const f2 = (v: number) => v.toFixed(2).replace('.', ',')
      let belagTxt = `oberster Belag ${f2(obenM)} m (${f2(dk.tiefsteM - obenM)} m darunter)`
      if (pultSteigt(k.index)) {
        const jeFeld = new Map<string, number>()
        for (const lv of levels) for (const f of lv.fields) if (f.kante === k.index) { const key = `${f.positionX}:${f.positionZ}`; jeFeld.set(key, Math.max(jeFeld.get(key) ?? -Infinity, lv.topY)) }
        const tops = [...jeFeld.values()]
        const tMin = Math.min(...tops), tMax = Math.max(...tops)
        // Steigt das Dach über die Wand weniger als eine Lage, bleibt der Belag überall gleich hoch: kein Stufentext, sondern der Abstand am tiefen und am hohen Ende
        belagTxt = tMax - tMin < 0.01
          ? `oberster Belag ${f2(tMax)} m (${f2(dk.tiefsteM - tMax)} m unter dem tiefen, ${f2(dk.hoechsteM - tMax)} m unter dem hohen Ende der Dachkante)`
          : `oberster Belag in Stufen von ${f2(tMin)} bis ${f2(tMax)} m`
      }
      zeilen.push(`Kante ${k.index + 1} (${f2(k.laengeM)} m): Dachkante ${f2(dk.tiefsteM)}${dk.hoechsteM - dk.tiefsteM > 0.01 ? `–${f2(dk.hoechsteM)}` : ''} m, ${belagTxt}, ${lagenN} Lage${lagenN === 1 ? '' : 'n'}`)
    }
    if (zeilen.length) warnings.push({ type: 'info', code: 'HOEHEN_JE_KANTE', message: `Höhen je Kante (über ±0,00): ${zeilen.join('; ')}.` })
  }

  // Eckpunkte für den Eckbelag (nur wenn beide Nachbarkanten ein Gerüst haben)
  const aktiveIdx = new Set(aktive.map((s) => s.k.index))
  const umrissEckenModell: UmrissGeruestEcke[] = ecken
    .filter((e) => aktiveIdx.has(e.index) && aktiveIdx.has((e.index + 1) % n))
    .map((e) => ({ kante: e.index, x: eckPunkte[e.index].x, z: eckPunkte[e.index].z, yaw: kanten[e.index].yaw, konvex: e.konvex, innenwinkelGrad: e.innenwinkelGrad }))
  const schraege = umrissEckenModell.filter((e) => e.konvex && Math.abs(e.innenwinkelGrad - 90) > 1)
  if (schraege.length > 0) warnings.push({ type: 'info', code: 'UMRISS_ECKE_NAEHERUNG', message: `${schraege.length} Außenecke(n) sind nicht 90°: der Eckbelag ist dort nur eine Näherung – Ecken bitte vor Ort/in der Aufbauanleitung prüfen.` })
  const innenEckstueck = umrissEckenModell.filter((e) => !e.konvex && Math.abs(e.innenwinkelGrad - 270) <= 1).length
  if (innenEckstueck > 0) warnings.push({ type: 'info', code: 'UMRISS_INNENECKE_ECKSTUECK', message: `${innenEckstueck} rechtwinklige Innenecke(n): Die beiden Endfelder sind dort um eine Gerüstbreite gekürzt, in die Ecke kommt ein Eckstück (Eckbelag und Eckpfosten je Lage). Bitte prüfen, ob die Ausführung zu deinem System passt.` })
  const innen = umrissEckenModell.filter((e) => !e.konvex && Math.abs(e.innenwinkelGrad - 270) > 1).length
  if (innen > 0) warnings.push({ type: 'info', code: 'UMRISS_INNENECKE', message: `${innen} Innenecke(n): die Felder der beiden Kanten überlappen sich dort leicht (Belag/Geländer). Bitte prüfen, ob dort ein Feld entfallen oder verkürzt werden muss.` })

  // Verankerungen: ab 6 m Gebäudehöhe, jedes zweite Feld, jede zweite Lage
  const anchors: ScaffoldAnchor[] = []
  if (building.heightM > 6) {
    const anchorLevels = Math.floor(levelCalc.levelsData.length / 2)
    for (let al = 0; al < anchorLevels; al++) {
      const yAnchor = (al * 2 + 2) * levelCalc.levelHeightM + rasterU
      aktive.forEach((s) => {
        const div = divs.get(s.k.index)!
        let cum = 0
        if (kHoehe && (kanteHoehe(s.k.index) <= 6 || yAnchor > kanteHoehe(s.k.index))) return
        div.distribution.forEach((fl, f) => {
          const t = cum + fl / 2
          cum += fl
          if (f % 2 !== 0) return
          if (pultSteigt(s.k.index)) {
            const off = (s.start.x - s.k.von.x) * s.k.u[0] + (s.start.z - s.k.von.z) * s.k.u[1]
            if (yAnchor > rasterU + pultFeldLagen(s.k, off + cum - fl, off + cum) * levelCalc.levelHeightM + 1e-6) return
          }
          if (giebelAktiv && giebelKanteIdx(s.k.index)) {
            const off = (s.start.x - s.k.von.x) * s.k.u[0] + (s.start.z - s.k.von.z) * s.k.u[1]
            if (yAnchor > rasterU + giebelFeldLagen(s.k, off + cum - fl, off + cum) * levelCalc.levelHeightM + 1e-6) return
          }
          anchors.push({
            id: `anchor-k${s.k.index}-${al}-${f}`,
            // Ankerrohr von 10 cm in der Wand bis zur Innenstütze (Innenlinie = Wand + Wandabstand)
            positionX: s.start.x + s.k.u[0] * t - s.k.n[0] * (abstandM + 0.1) / 2,
            positionY: yAnchor,
            positionZ: s.start.z + s.k.u[1] * t - s.k.n[1] * (abstandM + 0.1) / 2,
            side: 'front', type: 'fassadenanker', yaw: s.k.yaw, laengeM: abstandM + 0.1,
          })
        })
      })
    }
  }

  // Eckanker (nur auf Wunsch): ein Anker pro Ecke am Endfeld jeder Kante, in jeder 2. Lage; Anker, die dort schon stehen, werden nicht doppelt gesetzt
  if (building.eckAnker) {
    const anchorLevelsE = Math.floor(levelCalc.levelsData.length / 2)
    for (let al = 0; al < anchorLevelsE; al++) {
      const yAnchor = (al * 2 + 2) * levelCalc.levelHeightM + rasterU
      aktive.forEach((s) => {
        const div = divs.get(s.k.index)!
        if (div.distribution.length === 0) return
        if (kHoehe && yAnchor > kanteHoehe(s.k.index)) return
        const gesamt = div.distribution.reduce((a, b) => a + b, 0)
        const fl = div.distribution[div.distribution.length - 1]
        const t = gesamt - fl / 2
        if (pultSteigt(s.k.index)) {
          const off = (s.start.x - s.k.von.x) * s.k.u[0] + (s.start.z - s.k.von.z) * s.k.u[1]
          if (yAnchor > rasterU + pultFeldLagen(s.k, off + gesamt - fl, off + gesamt) * levelCalc.levelHeightM + 1e-6) return
        }
        if (giebelAktiv && giebelKanteIdx(s.k.index)) {
          const off = (s.start.x - s.k.von.x) * s.k.u[0] + (s.start.z - s.k.von.z) * s.k.u[1]
          if (yAnchor > rasterU + giebelFeldLagen(s.k, off + gesamt - fl, off + gesamt) * levelCalc.levelHeightM + 1e-6) return
        }
        const px = s.start.x + s.k.u[0] * t - s.k.n[0] * (abstandM + 0.1) / 2
        const pz = s.start.z + s.k.u[1] * t - s.k.n[1] * (abstandM + 0.1) / 2
        if (anchors.some((a) => Math.abs(a.positionY - yAnchor) < 0.01 && Math.hypot(a.positionX - px, a.positionZ - pz) < 0.3)) return
        anchors.push({ id: `eckanker-k${s.k.index}-${al}`, positionX: px, positionY: yAnchor, positionZ: pz, side: 'front', type: 'fassadenanker', yaw: s.k.yaw, laengeM: abstandM + 0.1 })
      })
    }
  }

  // Erste Ankerlage am Hang: Durch den Fußausgleich wächst die ungestützte Höhe der talseitigen Ständer
  if (hangU) {
    const hoch = ersteAnkerlageZuHoch(fields, levels, anchors)
    if (hoch) warnings.push({ type: 'warning', code: 'HANG_ERSTE_ANKERLAGE', fieldId: hoch.feldId, message: `Erste Ankerlage zu hoch über dem Gelände: An ${hoch.felder} Feld(ern) liegt die unterste Verankerung mehr als ${ERSTE_ANKERLAGE_MAX_M.toFixed(2).replace('.', ',')} m über der Aufstandsfläche (größter Abstand ${hoch.maxM.toFixed(2).replace('.', ',')} m, unterste Ankerlage ${hoch.ankerY >= 0 ? '+' : '−'}${Math.abs(hoch.ankerY).toFixed(2).replace('.', ',')}). Dort ist eine zusätzliche Verankerung auf Höhe des Unterbaus nötig (Druck-/Zuganker am Gebäude oder an einer festen Abstützung). Grenzwert vor dem Einsatz mit der Aufbau- und Verwendungsanleitung des Herstellers abgleichen.` })
  }
  // Am Hang kann die unterste Lage leer sein (Abtreppung): Kennzahlen nach der am stärksten besetzten Lage
  const jeLage = new Map<number, ScaffoldField[]>()
  fields.forEach((f) => jeLage.set(f.levelIndex, [...(jeLage.get(f.levelIndex) ?? []), f]))
  const unten = [...jeLage.values()].reduce<ScaffoldField[]>((m, l) => (l.length > m.length ? l : m), [])
  const flaechenHoehe = (idx: number): number => (kHoehe ? (giebelAktiv && giebelKanteIdx(idx) ? Math.min(building.heightM, giebelMittelHoehe(kanten[idx])) : Math.min(building.heightM, kHoehe[idx])) : building.heightM)
  // Gebaute Fläche an Giebelkanten: Summe der Felder × ihre abgetreppten Lagen
  const giebelGebaut = (idx: number): number => {
    const sg = aktive.find((x) => x.k.index === idx)
    if (!sg || !system) return 0
    const off = (sg.start.x - sg.k.von.x) * sg.k.u[0] + (sg.start.z - sg.k.von.z) * sg.k.u[1]
    let cum = 0, sum = 0
    for (const fl of divs.get(idx)!.distribution) { sum += fl * giebelFeldLagen(sg.k, off + cum, off + cum + fl) * levelCalc.levelHeightM; cum += fl }
    return sum / Math.max(0.01, sg.laenge) * sg.k.laengeM
  }
  // Gebaute Fläche an steigenden Pultwänden: Summe der Felder × ihre gestuften Lagen
  const pultGebaut = (idx: number): number => {
    const sg = aktive.find((x) => x.k.index === idx)
    if (!sg || !system) return 0
    const off = (sg.start.x - sg.k.von.x) * sg.k.u[0] + (sg.start.z - sg.k.von.z) * sg.k.u[1]
    let cum = 0, sum = 0
    for (const fl of divs.get(idx)!.distribution) { sum += fl * pultFeldLagen(sg.k, off + cum, off + cum + fl) * levelCalc.levelHeightM; cum += fl }
    return sum / Math.max(0.01, sg.laenge) * sg.k.laengeM
  }
  const modell: CADModel = {
    building,
    system,
    fields,
    levels,
    anchors,
    components3D: [],
    totalLengthM: unten.reduce((sum, f) => sum + f.lengthM, 0),
    totalHeightM: building.heightM,
    // Fläche je Kante: Länge × Höhe dieser Kante (Traufseite bis Traufe, Giebel bis First, Anbau bis eigene Höhe); ohne Höhen je Kante überall die Gebäudehöhe
    totalAreaM2: kanten.filter((k) => aktiveIdx.has(k.index)).reduce((sum, k) => sum + k.laengeM * flaechenHoehe(k.index), 0),
    gebauteFlaecheM2: kanten.filter((k) => aktiveIdx.has(k.index)).reduce((sum, k) => sum + (pultSteigt(k.index) ? pultGebaut(k.index) : giebelAktiv && giebelKanteIdx(k.index) ? Math.max(k.laengeM * flaechenHoehe(k.index), giebelGebaut(k.index)) : k.laengeM * Math.max(flaechenHoehe(k.index), kHoehe ? kanteLagen(k.index) * levelCalc.levelHeightM : levelCalc.levels * levelCalc.levelHeightM)), 0),
    fieldCount: unten.length,
    levelCount: hangU ? jeLage.size : levelCalc.levels,
    warnings,
    umrissEcken: umrissEckenModell,
    fassadenFlaechen,
    fassadenAbschnitte,
  }
  const mitKomponenten: CADModel = { ...modell, components3D: generateScaffoldComponents(modell) }
  const mitOberbau = fuegeOberbauHinzu(mitKomponenten, geschossKoerper, gebaeude, system, scaffoldWidthM, abstandM, teile)
  return fuegeKellerRingHinzu(mitOberbau, building.untergeschossKoerper ?? null, gfRoh ? (x, z) => gfRoh(x, z + gfVersatzZ) : null, gebaeude, system, scaffoldWidthM, abstandM, teile)
}

/**
 * Zweiter Ring um den Keller-/Garagenblock, der über das Erdgeschoss hinausragt: Das Hauptgerüst steht dort auf dem Dach des Blocks (±0,00);
 * der Ring führt von dem Gelände neben dem Block bis zu dessen Oberkante (Annahme: ±0,00, wie die Aufstandsfläche des Hauptgerüsts). Nur die Außenkanten des Blocks,
 * die nicht an der Wand des Erdgeschosses liegen. Wände des Blocks unter dem Erdgeschoss erreicht schon das Hauptgerüst.
 */
function fuegeKellerRingHinzu(
  modell: CADModel,
  ugSzene: { x: number; z: number }[] | null,
  gelaendeSzene: ((x: number, z: number) => number) | null,
  gebaeude: BuildingParams,
  system: GeruestSystem | null,
  scaffoldWidthM: number,
  abstandM: number,
  teile: (laengeM: number) => { distribution: number[]; fields: number; fieldLengthM: number }
): CADModel {
  if (!system || !ugSzene || ugSzene.length < 3 || !gelaendeSzene || !modell.building.umriss || modell.building.umriss.length < 3) return modell
  const haupt = modell.building.umriss
  // Kanten des Blocks, die ein Stück an der Wand des Erdgeschosses entlanglaufen und dann darüber hinaus, werden an der Stelle geteilt, an der sie die Wand verlassen
  // „Außerhalb“ = nicht im Erdgeschoss-Grundriss und mehr als 0,3 m von dessen Wand entfernt. Kanten des Blocks, die innerhalb des Grundrisses liegen (Innenhöfe, zurückgesetzte Wände), sind nicht außen zugänglich.
  const imGrundriss = (x: number, z: number): boolean => {
    let drin = false
    for (let i = 0, j = haupt.length - 1; i < haupt.length; j = i++) {
      const a = haupt[i], b = haupt[j]
      if ((a.z > z) !== (b.z > z) && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) drin = !drin
    }
    return drin
  }
  const ausserhalbHaupt = (x: number, z: number): boolean => !imGrundriss(x, z) && abstandZumUmrissM(x, z, haupt) > 0.3
  const roh = normalisiereUmriss(ugSzene)
  const geteilt: { x: number; z: number }[] = []
  for (let i = 0; i < roh.length; i++) {
    const a = roh[i], b = roh[(i + 1) % roh.length]
    geteilt.push(a)
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    const schritte = Math.max(1, Math.ceil(len / 0.05))
    let vorher = ausserhalbHaupt(a.x, a.z)
    for (let q = 1; q < schritte; q++) {
      const px = a.x + ((b.x - a.x) * q) / schritte, pz = a.z + ((b.z - a.z) * q) / schritte
      const jetzt = ausserhalbHaupt(px, pz)
      if (jetzt !== vorher) geteilt.push({ x: Math.round(px * 100) / 100, z: Math.round(pz * 100) / 100 })
      vorher = jetzt
    }
  }
  const uNorm = normalisiereUmriss(geteilt)
  const uKanten = umrissKanten(uNorm)
  const aussen = uKanten.filter((k) => ausserhalbHaupt((k.von.x + k.bis.x) / 2, (k.von.z + k.bis.z) / 2))
  if (aussen.length === 0 || aussen.length === uKanten.length) return modell
  // Der Block steht nur dort über dem Gelände, wo das Gelände unter seiner Oberkante (±0,00) liegt
  const tb = zentriereUmriss(uNorm)[0]
  const dx = -(tb.x - uNorm[0].x), dz = -(tb.z - uNorm[0].z)
  const mitte = aussen.map((k) => gelaendeSzene((k.von.x + k.bis.x) / 2, (k.von.z + k.bis.z) / 2))
  if (!mitte.some((h) => Number.isFinite(h) && h < -0.3)) return modell
  const sub: BuildingParams = {
    ...gebaeude,
    umriss: uNorm,
    roofForm: 'flachdach',
    fassadenGeschosse: undefined,
    geschossKoerper: undefined,
    untergeschoss: undefined,
    untergeschossKoerper: undefined,
    planTerrassen: undefined,
    terrassen: undefined,
    planOeffnungen: undefined,
    geruestOptionen: { treppe: false },
    umrissKantenHoeheM: undefined,
    geruestNurKanten: aussen.map((k) => k.index),
    // Oberkante des Blocks ist ±0,00: der oberste Belag des Rings liegt wie bei der Rinne höchstens BELAG_UEBER_RINNE_M darüber (Geländer des Belags schützt an der Dachkante)
    heightM: BELAG_UEBER_RINNE_M,
    eavesHeightM: BELAG_UEBER_RINNE_M,
    roofHeightM: 0,
    belagObergrenzeM: BELAG_UEBER_RINNE_M,
    // Gelände in den Szenen-Koordinaten des Hauptmodells: Werte der Hauptmodell-Fläche, hier ohne die Dachfläche des Blocks
    gelaendeUeberschreibung: (x, z) => gelaendeSzene(x + dx, z + dz),
  }
  const teil = generiereUmrissModell(sub, system, scaffoldWidthM, abstandM, [], teile)
  if (teil.components3D.length === 0) return modell
  const nL = modell.levels.length
  const pf = (id?: string) => (id ? `ub-${id}` : id)
  const comps = teil.components3D.map((c) => ({ ...c, id: `ub-${c.id}`, fieldId: pf(c.fieldId), levelId: pf(c.levelId), position: [c.position[0] + dx, c.position[1], c.position[2] + dz] as [number, number, number] }))
  const felder = teil.fields.map((f) => ({ ...f, id: `ub-${f.id}`, positionX: f.positionX + dx, positionZ: f.positionZ + dz, levelIndex: f.levelIndex + nL, kante: f.kante !== undefined ? f.kante + 2000 : f.kante }))
  const lagen = teil.levels.map((l) => ({ ...l, id: `ub-${l.id}`, index: l.index + nL, fields: felder.filter((f) => f.levelIndex === l.index + nL) }))
  const warnings = [...modell.warnings, ...teil.warnings.filter((w) => w.code === 'HANG_AUSGLEICH_FEHLT'), { type: 'info' as const, code: 'KELLER_RING', message: `Keller-/Garagenblock: Das Hauptgerüst steht auf dem Dach des Blocks. Zusätzlich läuft ein zweiter Ring um ${aussen.length} Außenwand/Außenwände des Blocks vom Gelände bis zur Oberkante des Blocks (Annahme ±0,00, wie die Aufstandsfläche des Hauptgerüsts). Verbindung, Verankerung und Absturzsicherung an der Dachkante bitte vor Ort und in der Statik prüfen.` }]
  return {
    ...modell,
    fields: [...modell.fields, ...felder],
    levels: [...modell.levels, ...lagen],
    anchors: [...modell.anchors, ...teil.anchors.map((a) => ({ ...a, id: `ub-${a.id}`, positionX: a.positionX + dx, positionZ: a.positionZ + dz }))],
    components3D: [...modell.components3D, ...comps],
    totalAreaM2: modell.totalAreaM2 + teil.totalAreaM2,
    gebauteFlaecheM2: (modell.gebauteFlaecheM2 ?? modell.totalAreaM2) + (teil.gebauteFlaecheM2 ?? teil.totalAreaM2),
    fieldCount: modell.fieldCount + teil.fieldCount,
    levelCount: modell.levelCount + lagen.filter((l) => l.fields.length > 0).length,
    warnings,
  }
}

/** Abstand eines Punktes zum Linienzug des Umrisses (m). */
function abstandZumUmrissM(px: number, pz: number, u: { x: number; z: number }[]): number {
  let best = Infinity
  for (let i = 0; i < u.length; i++) {
    const a = u[i], b = u[(i + 1) % u.length]
    const dx = b.x - a.x, dz = b.z - a.z
    const l2 = dx * dx + dz * dz
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / l2)) : 0
    best = Math.min(best, Math.hypot(px - (a.x + t * dx), pz - (a.z + t * dz)))
  }
  return best
}

/**
 * Gerüst in zwei Teilen bei zurückspringendem Obergeschoss: Teil 1 ist der Ring um das untere Geschoss (wie bisher), Teil 2 (Oberbau) steht auf
 * dessen Dach oder Terrasse und umschließt die zurückgesetzten Wände des oberen Geschosses bis zur Rinne. Wände, die bündig mit dem unteren
 * Geschoss durchlaufen, bleiben im durchgehenden Teil 1. Näherungsmodell: Aufstandsfläche, Verbindung und Statik sind vor Ort zu prüfen.
 */
function fuegeOberbauHinzu(
  modell: CADModel,
  geschossKoerper: { name: string; obenM: number; umriss: { x: number; z: number }[] }[],
  gebaeude: BuildingParams,
  system: GeruestSystem | null,
  scaffoldWidthM: number,
  abstandM: number,
  teile: (laengeM: number) => { distribution: number[]; fields: number; fieldLengthM: number }
): CADModel {
  if (!system || geschossKoerper.length !== 2) return modell
  const [unten, oben] = geschossKoerper
  const baseY = unten.obenM
  if (!(baseY > 0.5) || !(modell.building.heightM - baseY > 1)) return modell
  const oNorm = normalisiereUmriss(oben.umriss)
  const oKanten = umrissKanten(oNorm)
  const ruecksprung = oKanten.filter((k) => abstandZumUmrissM((k.von.x + k.bis.x) / 2, (k.von.z + k.bis.z) / 2, unten.umriss) > 0.3)
  if (ruecksprung.length === 0 || ruecksprung.length === oKanten.length) return modell
  const platzBrauchtM = scaffoldWidthM + abstandM + 0.1
  const eng = ruecksprung.filter((k) => abstandZumUmrissM((k.von.x + k.bis.x) / 2, (k.von.z + k.bis.z) / 2, unten.umriss) < platzBrauchtM)
  const sub: BuildingParams = {
    ...gebaeude,
    umriss: oNorm,
    fassadenGeschosse: undefined,
    geschossKoerper: undefined,
    untergeschoss: undefined,
    untergeschossKoerper: undefined,
    planTerrassen: undefined,
    terrassen: undefined,
    planOeffnungen: undefined,
    geruestOptionen: undefined,
    umrissKantenHoeheM: undefined,
    geruestNurKanten: ruecksprung.map((k) => k.index),
    heightM: modell.building.heightM - baseY,
    eavesHeightM: Math.max(0, modell.building.eavesHeightM - baseY),
  }
  const teil = generiereUmrissModell(sub, system, scaffoldWidthM, abstandM, [], teile)
  if (teil.components3D.length === 0) return modell
  const tb = zentriereUmriss(oNorm)[0]
  const dx = -(tb.x - oNorm[0].x), dz = -(tb.z - oNorm[0].z)
  const nL = modell.levels.length
  const pf = (id?: string) => (id ? `ob-${id}` : id)
  const comps = teil.components3D.map((c) => ({ ...c, id: `ob-${c.id}`, fieldId: pf(c.fieldId), levelId: pf(c.levelId), position: [c.position[0] + dx, c.position[1] + baseY, c.position[2] + dz] as [number, number, number] }))
  const felder = teil.fields.map((f) => ({ ...f, id: `ob-${f.id}`, positionX: f.positionX + dx, positionY: f.positionY + baseY, positionZ: f.positionZ + dz, levelIndex: f.levelIndex + nL, kante: f.kante !== undefined ? f.kante + 1000 : f.kante }))
  const lagen = teil.levels.map((l) => ({ ...l, id: `ob-${l.id}`, index: l.index + nL, bottomY: l.bottomY + baseY, topY: l.topY + baseY, fields: felder.filter((f) => f.levelIndex === l.index + nL) }))
  const warnings = [...modell.warnings, { type: 'info' as const, code: 'OBERBAU_TEIL2', message: `Gerüst in zwei Teilen: Teil 1 umschließt das ${unten.name}, Teil 2 (Oberbau, ${ruecksprung.length} zurückgesetzte Wand/Wände) steht auf dessen Dach/Terrasse (+${baseY.toFixed(2).replace('.', ',')} m) und endet an der Rinne. Aufstandsfläche, Verbindung der Teile, Aufstieg und Verankerung bitte vor Ort und in der Statik prüfen.` }]
  if (eng.length) warnings.push({ type: 'warning', code: 'OBERBAU_PLATZ', message: `Oberbau: Bei ${eng.length} Wand/Wänden bleibt auf dem Dach weniger als ${platzBrauchtM.toFixed(2).replace('.', ',')} m Platz – dort sind Konsolen oder ein Auskragen nötig.` })
  return {
    ...modell,
    fields: [...modell.fields, ...felder],
    levels: [...modell.levels, ...lagen],
    anchors: [...modell.anchors, ...teil.anchors.map((a) => ({ ...a, id: `ob-${a.id}`, positionX: a.positionX + dx, positionY: a.positionY + baseY, positionZ: a.positionZ + dz }))],
    components3D: [...modell.components3D, ...comps],
    totalAreaM2: modell.totalAreaM2 + teil.totalAreaM2,
    gebauteFlaecheM2: (modell.gebauteFlaecheM2 ?? modell.totalAreaM2) + (teil.gebauteFlaecheM2 ?? teil.totalAreaM2),
    fieldCount: modell.fieldCount + teil.fieldCount,
    warnings,
  }
}

/** Feste Artikelnummer der Leiter im Lager (jede Firma pflegt Name, Preis und Gewicht selbst). */
export const LEITER_ARTIKELNUMMER = 'LE-001'
/** Feste Artikelnummer des Durchstiegsbelags mit Leiter (Preis, Gewicht und Name pflegt jede Firma im Lager – keine Herstellermaße hinterlegt). */
export const DURCHSTIEG_ARTIKELNUMMER = 'DB-001'

import { allroundStuecklisteAnwenden } from '@/lib/cad/allround-stueckliste'
export function generateBillOfMaterials(model: CADModel): MaterialItem[] {
  const stand = modellHash(model)
  // Querriegel und Bordbretter gibt es in mehreren Längen unter einer Artikelnummer: die Längen werden je Zeile aufgeschlüsselt
  const laengen: Record<string, Map<number, number>> = {}
  const counts: Record<string, { name: string; category: string; quantity: number; unit: string; unitPrice: number; weightKg: number; articleNumber: string }> = {}
  model.components3D.forEach((comp) => {
    if (comp.extern) return // Fremdleistung (z. B. gemieteter Aufzug): nicht im eigenen Material
    const key = comp.articleNumber
    if (!counts[key]) {
      counts[key] = { name: comp.name, category: getCategoryFromType(comp.type), quantity: 0, unit: getUnit(comp.type), unitPrice: getUnitPrice(key), weightKg: getWeightKg(key), articleNumber: key }
    }
    if (key === 'QR-001' || key === 'BB-001') { const l = Math.round(comp.scale[0] * 100) / 100; const m = (laengen[key] ??= new Map()); m.set(l, (m.get(l) ?? 0) + 1) }
    // Treppe: abgerechnet wird je Treppenlauf – eine Außentreppe mit n Läufen zählt n-mal, ein einzelner Lauf einmal
    counts[key].quantity += comp.type === 'stair' && comp.articleNumber === 'SP-001' ? Math.max(1, Math.round(comp.flights ?? 1)) : 1
  })
  const liste = Object.values(counts).map((item) => ({ ...item, modellHash: stand, totalPrice: Math.round(item.quantity * item.unitPrice * 100) / 100, riskLevel: 'low' as const, ...(laengen[item.articleNumber] ? { name: item.articleNumber === 'QR-001' ? 'Querriegel' : 'Bordbrett', aiRecommendation: `Längen: ${[...laengen[item.articleNumber]].sort((a, b) => b[0] - a[0]).map(([l, n]) => `${n}× ${l.toFixed(2).replace('.', ',')} m`).join(', ')}` } : { aiRecommendation: getRecommendation(item.articleNumber) }) }))
  return model.system?.id === 'layher-allround' ? allroundStuecklisteAnwenden(model, liste, stand) : liste
}

function getCategoryFromType(type: ScaffoldComponent3D['type']): string {
  const map: Record<string, string> = { frame: 'Rahmen', deck: 'Belag', railing: 'Geländer', diagonal: 'Diagonalen', footplate: 'Fundamente', coupling: 'Kupplungen', anchor: 'Anker', console: 'Konsolen', stair: 'Treppen', sheeting: 'Sicherheit', elevator: 'Aufzug', net: 'Sicherheit', board: 'Bordbretter', protection_roof: 'Sicherheit', safety_net: 'Sicherheit', load_plate: 'Fundamente', corner_brace: 'Eckverbindungen', ladder: 'Leitern', ausgleich: 'Fundamente' }
  return map[type] || 'Sonstiges'
}

function getUnit(type: ScaffoldComponent3D['type']): string {
  if (type === 'net' || type === 'safety_net') return 'm²'
  return 'Stk'
}

function getUnitPrice(articleNumber: string): number {
  const prices: Record<string, number> = { 'RA-001': 45, 'RA-002': 52, 'RA-003': 58, 'AB-001': 85, 'AB-002': 98, 'AB-003': 112, 'DI-001': 28, 'DI-002': 32, 'DI-003': 36, 'GE-001': 35, 'GE-002': 40, 'GE-003': 45, 'FP-001': 18, 'KU-001': 4.5, 'AN-001': 15, 'QR-001': 12, 'KO-001': 32, 'SP-001': 450, 'FN-001': 4.2, 'SD-001': 850, 'BB-001': 22, 'LV-001': 45, 'EW-001': 25, 'ST-001': 15, 'ST-002': 38, 'SG-001': 28 }
  // Leiter: bewusst KEIN Fantasiepreis – Preis kommt aus dem Lager der Firma (Artikel LE-001).
  if (articleNumber === LEITER_ARTIKELNUMMER || articleNumber === DURCHSTIEG_ARTIKELNUMMER || /^(AG|FS)-\d{3}$/.test(articleNumber)) return 0 // Hang-Fußausgleich: Preis kommt aus dem Lager der Firma
  // Kederplane und Aufzug: kein Fantasiepreis – Preis kommt aus dem Lager der Firma (bei gemietetem Aufzug von Hand im LV)
  if (articleNumber === 'KP-001' || articleNumber === 'DF-001' || articleNumber === 'AZ-001' || articleNumber === DURCHGANG_ARTIKELNUMMER) return 0
  return prices[articleNumber] || 10
}

function getWeightKg(articleNumber: string): number {
  const weights: Record<string, number> = { 'RA-001': 12.5, 'RA-002': 15.2, 'RA-003': 18.0, 'AB-001': 22, 'AB-002': 26, 'AB-003': 31, 'DI-001': 8.5, 'DI-002': 9.8, 'DI-003': 11.2, 'GE-001': 7.2, 'GE-002': 8.5, 'GE-003': 9.8, 'FP-001': 5.5, 'KU-001': 0.8, 'AN-001': 2.5, 'QR-001': 3.5, 'KO-001': 9.0, 'SP-001': 85.0, 'FN-001': 0.5, 'SD-001': 120.0, 'BB-001': 6.5, 'LV-001': 18.0, 'EW-001': 4.2, 'ST-001': 2.8, 'ST-002': 7.5, 'SG-001': 5.5 }
  if (articleNumber === LEITER_ARTIKELNUMMER || articleNumber === DURCHSTIEG_ARTIKELNUMMER || /^(AG|FS)-\d{3}$/.test(articleNumber)) return 0
  if (articleNumber === 'KP-001' || articleNumber === 'AZ-001' || articleNumber === DURCHGANG_ARTIKELNUMMER) return 0 // Gewicht kommt aus dem Lager
  return weights[articleNumber] || 5
}

function getRecommendation(articleNumber: string): string {
  const recs: Record<string, string> = { 'RA-001': 'Standard-Rahmen für Feldlänge 2,07 m', 'RA-002': 'Für breitere Felder', 'RA-003': 'Für große Feldlängen', 'AB-001': 'Standard-Arbeitsbühne', 'AB-002': 'Für 2,50 m Feldlänge', 'AB-003': 'Für 3,00 m Feldlänge', 'DI-001': 'Stabilisierung je Feld', 'DI-002': 'Stabilisierung 2,50 m', 'DI-003': 'Stabilisierung 3,00 m', 'GE-001': 'Brüstungsgeländer', 'GE-002': 'Geländer 2,50 m', 'GE-003': 'Geländer 3,00 m', 'FP-001': 'Grundplatte je Standfuß', 'KU-001': 'Verbindung Rahmen/Diagonale', 'AN-001': 'Standard-Fassadenanker', 'QR-001': 'Querriegel', 'KO-001': 'Für Überstände und Dacharbeiten', 'SP-001': 'Zugang je 3–4 Ebenen', 'FN-001': 'Fangnetz bei Höhe > 12m', 'SD-001': 'Schutzdach öffentlicher Raum', 'BB-001': 'Seitenschutz/Absturzsicherung', 'LV-001': 'Bei weichem Untergrund', 'EW-001': 'Eckverstrebung', 'ST-001': 'Treppenstufe', 'ST-002': 'Treppenpodest', 'SG-001': 'Treppengeländer', 'FS-060': 'Fußspindel am Hang – Preis und Gewicht im Lager pflegen', 'FS-080': 'Verstärkte Fußspindel am Hang – Preis und Gewicht im Lager pflegen', 'LE-001': 'Schematische Leiter – Preis, Gewicht und Name im Lager pflegen', 'DB-001': 'Durchstiegsbelag mit Leiter – Preis, Gewicht und Name im Lager pflegen' }
  return recs[articleNumber] || 'Standard-Bauteil'
}

export function checkCollisions(model: CADModel): CADWarning[] {
  const warnings: CADWarning[] = []
  if (model.system && model.building.widthM > 0) {
    const scaffoldDepth = model.system.rahmenBreitenM[0] || 0.73
    const minDistance = 0.3
    if (scaffoldDepth + minDistance > model.building.widthM / 2) {
      warnings.push({ type: 'warning', code: 'SCAFFOLD_TOO_DEEP', message: 'Gerüsttiefe überschreitet Gebäudebreite.' })
    }
  }
  // Die frühere Prüfung „Feldaufteilung weicht von Gebäudelänge ab“ verglich die Länge EINES Mustertfeldes (model.fields hat je Seite nur eines)
  // mit der Gebäudelänge und schlug deshalb fast immer an. Echte Abweichungen meldet die Feldteilung selbst genau (PASSFELD, PASSFELD_LUECKE).
  return warnings
}

export interface Projection2D {
  type: 'grundriss' | 'ansicht' | 'schnitt'
  viewBox: { minX: number; minY: number; width: number; height: number }
  elements: SVGElement2D[]
  dimensions: Dimension2D[]
}

export interface SVGElement2D {
  id: string
  type: 'rect' | 'line' | 'circle' | 'text' | 'path'
  x: number
  y: number
  width?: number
  height?: number
  x2?: number
  y2?: number
  r?: number
  d?: string
  text?: string
  stroke?: string
  fill?: string
  strokeWidth?: number
  /** Nur Text: Ausrichtung am Punkt x (Standard mittig) */
  anker?: 'start' | 'middle' | 'end'
}

export interface Dimension2D {
  id: string
  fromX: number
  fromY: number
  toX: number
  toY: number
  value: string
  label: string
  offsetX?: number
  offsetY?: number
}

/** Grundriss eines Umriss-Gebäudes: echte Gebäudekontur, Gerüstfelder gedreht entlang jeder Kante, Kantenlängen als Maß. */
/**
 * Felder der untersten Lage je Standfläche. Die unterste Lage hat nicht immer den Index 0 (Gelände, Unterbau, höher beginnende Bereiche);
 * im Plan zählt deshalb je Standfläche (Lage und Richtung im Grundriss) das Feld mit dem kleinsten Lagenindex.
 */
export function untersteFelderJeStandflaeche(fields: ScaffoldField[]): ScaffoldField[] {
  const unten = new Map<string, ScaffoldField>()
  for (const f of fields) {
    const k = `${f.side}|${f.kante ?? ''}|${f.positionX.toFixed(2)}|${f.positionZ.toFixed(2)}|${(f.yaw ?? 0).toFixed(3)}`
    const b = unten.get(k)
    if (!b || f.levelIndex < b.levelIndex) unten.set(k, f)
  }
  return [...unten.values()]
}

function generateGrundrissUmriss(model: CADModel): Projection2D | null {
  const { building, fields } = model
  if (!building.umriss || building.umriss.length < 3) return null
  const poly = zentriereUmriss(normalisiereUmriss(building.umriss))
  const elements: SVGElement2D[] = []
  const dimensions: Dimension2D[] = []
  const pfad = (pts: Array<[number, number]>) => `M ${pts.map(([x, z]) => `${x.toFixed(3)},${z.toFixed(3)}`).join(' L ')} Z`
  elements.push({ id: 'building', type: 'path', x: 0, y: 0, d: pfad(poly.map((q) => [q.x, q.z])), fill: '#e2e8f0', stroke: '#475569', strokeWidth: 2 })
  const rahmenB = model.system?.rahmenBreitenM[0] || 0.73
  const alle: Array<[number, number]> = poly.map((q) => [q.x, q.z])
  const feldRechtecke: Array<{ x0: number; x1: number; z0: number; z1: number }> = []
  untersteFelderJeStandflaeche(fields).filter((f) => f.kante !== undefined && f.yaw !== undefined).forEach((f) => {
    const ux = Math.cos(f.yaw as number), uz = -Math.sin(f.yaw as number)
    const nx = -uz, nz = ux
    // positionX/Z ist die innere Ständerlinie des Feldes; die Feldbreite liegt von dort nach außen (wie im 3D-Modell)
    const hl = f.lengthM / 2, fb = f.widthM || rahmenB
    const ecken: Array<[number, number]> = [[-hl, 0], [hl, 0], [hl, fb], [-hl, fb]].map(([a, b]) => [f.positionX + ux * a + nx * b, f.positionZ + uz * a + nz * b])
    alle.push(...ecken)
    feldRechtecke.push({ x0: Math.min(...ecken.map((q) => q[0])), x1: Math.max(...ecken.map((q) => q[0])), z0: Math.min(...ecken.map((q) => q[1])), z1: Math.max(...ecken.map((q) => q[1])) })
    elements.push({ id: `field-${f.id}`, type: 'path', x: 0, y: 0, d: pfad(ecken), fill: 'none', stroke: f.durchgang ? '#ea580c' : '#3b82f6', strokeWidth: 1.5 })
  })
  // Kantenlängen außen am Gerüst
  // Lange Kanten zuerst. Ein Maß steht 1,7 m außerhalb der Kantenmitte; liegt dort ein Gerüstfeld oder schon ein anderer Text
  // (kurze Vorsprünge, Rücksprünge), wandert es nach außen oder ein Stück an der Kante entlang – nie über Gerüst oder andere Maße.
  const gesetzteMasse: Array<{ x0: number; x1: number; z0: number; z1: number }> = []
  const imUmriss = (px: number, pz: number): boolean => {
    let drin = false
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j]
      if ((a.z > pz) !== (b.z > pz) && px < ((b.x - a.x) * (pz - a.z)) / (b.z - a.z) + a.x) drin = !drin
    }
    return drin
  }
  const beruehrt = (r: { x0: number; x1: number; z0: number; z1: number }, o: { x0: number; x1: number; z0: number; z1: number }) => r.x0 < o.x1 && r.x1 > o.x0 && r.z0 < o.z1 && r.z1 > o.z0
  ;[...umrissKanten(poly)].sort((a, b) => b.laengeM - a.laengeM).forEach((k) => {
    const h = building.umrissKantenHoeheM?.[k.index]
    const text = `${k.laengeM.toFixed(2).replace('.', ',')} m${h ? ` · H ${h.toFixed(2).replace('.', ',')}` : ''}`
    // Schrift ist in Bildschirmpunkten festgelegt, ihre Größe in Metern hängt vom Maßstab ab (bei „Einpassen“ typisch 20–27 Punkte je Meter): vorsichtig geschätzt
    const halbB = text.length * 0.18 + 0.15, hoehe = 0.7
    const mitteX = (k.von.x + k.bis.x) / 2, mitteZ = (k.von.z + k.bis.z) / 2
    const kandidaten: Array<{ x: number; z: number; kosten: number }> = []
    for (let a = 0; a < 12; a++) for (const v of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, 2.4, -2.4, 3, -3]) {
      const ab = 1.7 + a * 0.5
      kandidaten.push({ x: mitteX + k.n[0] * ab + k.u[0] * v, z: mitteZ + k.n[1] * ab + k.u[1] * v, kosten: a * 0.5 + Math.abs(v) * 0.4 })
    }
    kandidaten.sort((p, q) => p.kosten - q.kosten)
    const frei = kandidaten.find((c) => {
      const r = { x0: c.x - halbB, x1: c.x + halbB, z0: c.z - hoehe, z1: c.z + 0.1 }
      return !gesetzteMasse.some((g) => beruehrt(r, g)) && !feldRechtecke.some((g) => beruehrt(r, g)) && ![[c.x, c.z], [r.x0, r.z0], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z1]].some(([px, pz]) => imUmriss(px, pz))
    }) ?? kandidaten[0]
    gesetzteMasse.push({ x0: frei.x - halbB, x1: frei.x + halbB, z0: frei.z - hoehe, z1: frei.z + 0.1 })
    elements.push({ id: `kantenmass-${k.index}`, type: 'text', x: frei.x, y: frei.z, text, fill: '#b45309' })
  })
  const xs = alle.map((a) => a[0]), zs = alle.map((a) => a[1])
  const margin = 6
  const minX = Math.min(...xs) - margin, minY = Math.min(...zs) - margin
  return { type: 'grundriss', viewBox: { minX, minY, width: Math.max(...xs) + margin - minX, height: Math.max(...zs) + margin - minY }, elements, dimensions }
}

export function generateGrundriss(model: CADModel): Projection2D {
  const umrissPlan = generateGrundrissUmriss(model)
  if (umrissPlan) return umrissPlan
  const { building, fields } = model
  const margin = 2
  const width = building.lengthM + margin * 2
  const depth = building.widthM + margin * 2 || 10
  const elements: SVGElement2D[] = []
  const dimensions: Dimension2D[] = []

  elements.push({ id: 'building', type: 'rect', x: 0, y: 0, width: building.lengthM, height: building.widthM || 6, fill: '#e2e8f0', stroke: '#475569', strokeWidth: 2 })

  const scaffoldWidth = model.system?.rahmenBreitenM[0] || 0.73
  // Felder im Plan: Gebäude liegt bei x 0..L, y 0..B (vorne unten). Seitenfelder liegen mittig um x = 0 bzw. z = -(B/2 + 0,5).
  const tiefe = building.widthM || 6
  untersteFelderJeStandflaeche(fields).forEach((field) => {
    if (field.kante !== undefined) {
      elements.push({ id: `field-${field.id}`, type: 'rect', x: field.positionX - field.lengthM / 2, y: field.positionZ, width: field.lengthM, height: scaffoldWidth, fill: 'none', stroke: '#3b82f6', strokeWidth: 1.5 })
      return
    }
    const cx = field.positionX + building.lengthM / 2
    const cy = field.positionZ + tiefe + 0.5
    const laengs = field.side === 'front' || field.side === 'back'
    const w = field.widthM || scaffoldWidth
    elements.push({
      id: `field-${field.id}`, type: 'rect',
      x: laengs ? cx - field.lengthM / 2 : cx - w / 2, y: laengs ? cy - w / 2 : cy - field.lengthM / 2,
      width: laengs ? field.lengthM : w, height: laengs ? w : field.lengthM,
      fill: 'none', stroke: field.durchgang ? '#ea580c' : '#3b82f6', strokeWidth: 1.5,
    })
  })

  dimensions.push({ id: 'dim-length', fromX: 0, fromY: (building.widthM || 6) + 0.5, toX: building.lengthM, toY: (building.widthM || 6) + 0.5, value: `${building.lengthM.toFixed(2)} m`, label: 'Gebäudelänge', offsetY: 0.5 })
  dimensions.push({ id: 'dim-width', fromX: building.lengthM + 0.5, fromY: 0, toX: building.lengthM + 0.5, toY: building.widthM || 6, value: `${(building.widthM || 6).toFixed(2)} m`, label: 'Gebäudebreite', offsetX: 0.5 })

  return { type: 'grundriss', viewBox: { minX: -margin, minY: -margin, width, height: depth }, elements, dimensions }
}

/** Höhenkote im Plan: ±0,00 / +2,00 / −0,45 (deutsches Komma, Bezug = Fußboden Erdgeschoss). */
export function formatKote(h: number): string {
  const r = Math.round(h * 100) / 100
  if (Math.abs(r) < 0.005) return '±0,00'
  return `${r > 0 ? '+' : '−'}${Math.abs(r).toFixed(2).replace('.', ',')}`
}

/**
 * Ansicht einer Gebäudeseite von außen. Höhen (m, bezogen auf ±0,00) werden als negative y-Werte gezeichnet, damit oben oben ist
 * (SVG-y zeigt nach unten). Gezeichnet werden nur die Felder dieser Seite; bei Hang liegt der Fußpunkt auf dem Gelände der Seite.
 * Höhenkoten stehen links an ±0,00, am Gelände und an jedem Belag, rechts an Traufe und First.
 */
/** Tiefe des Fußausgleichs (Ausgleichsstiel + Spindelauszug) unter der Unterkante eines Feldes, 0 ohne Ausgleich. */
function fussTiefeM(t?: { stielM: number; spindelM: number; rahmenM?: number }): number {
  return ausgleichHoeheM(t)
}

/**
 * Höhenkoten links neben der Zeichnung. Liegen zwei Koten näher als `minAbstandM` beieinander, rückt die obere in eine zweite Spalte
 * weiter links (mit verlängertem Strich), damit sich die Zahlen nicht überdecken. Rückgabe: true, wenn die zweite Spalte gebraucht wurde.
 */
export function zeichneKoten(elements: SVGElement2D[], koten: Map<number, string>, xStrichInnen: number, opts: { anker?: 'end'; minAbstandM?: number } = {}): boolean {
  const minAbstand = opts.minAbstandM ?? 0.6
  const spalte2 = 2.6
  let letzteH = -Infinity, letzteSpalte = 0, zweite = false
  for (const [h, t] of [...koten.entries()].sort((a, b) => a[0] - b[0])) {
    const sp = h - letzteH < minAbstand && letzteSpalte === 0 ? 1 : 0
    if (sp) zweite = true
    const xa = xStrichInnen - 1.1 - sp * spalte2
    elements.push({ id: `kote-${h}`, type: 'line', x: xa, y: -h, x2: xStrichInnen, y2: -h, stroke: '#0f172a', strokeWidth: 1 })
    elements.push(opts.anker === 'end'
      ? { id: `kote-text-${h}`, type: 'text', x: xa - 0.1, y: -h - 0.12, text: t, fill: '#0f172a', anker: 'end' }
      : { id: `kote-text-${h}`, type: 'text', x: xa - 0.8, y: -h - 0.12, text: t, fill: '#0f172a' })
    letzteH = h; letzteSpalte = sp
  }
  return zweite
}

/**
 * Geländelinie einer Ansicht aus den Aufstandspunkten des Gerüsts (Bildlage, Höhe): Das Gelände ist dort bekannt, wo ein Ständer steht.
 * Die Punkte werden nach Gerüstreihe gruppiert (gleiche Tiefe `vorn`). An jeder Bildlage zählt die vorderste Reihe, die dort
 * tatsächlich steht (zwischen ihrem ersten und letzten Ständer) – eine dahinter liegende Reihe auf anderer Höhe (z. B. am Anbau
 * oder im Rücksprung) erzeugt dann keinen Zacken mehr. Dazwischen wird gerade verbunden, nach außen waagerecht verlängert.
 */
export function gelaendeLinieAusPunkten(punkte: Array<{ s: number; h: number; vorn: number }>, links: number, rechts: number): Array<[number, number]> {
  if (!punkte.length) return [[links, 0], [rechts, 0]]
  const geordnet = gelaendeReihen(punkte)
  const hoeheIn = (pkt: Array<{ s: number; h: number }>, s: number): number => {
    for (let i = 1; i < pkt.length; i++) if (s <= pkt[i].s + 1e-9) {
      const a = pkt[i - 1], b = pkt[i]
      return b.s - a.s < 1e-9 ? b.h : a.h + ((b.h - a.h) * (s - a.s)) / (b.s - a.s)
    }
    return pkt[pkt.length - 1].h
  }
  const lagen = [...new Set(geordnet.flatMap((r) => r.pkt.map((q) => q.s)))].sort((a, b) => a - b)
  const linie: Array<[number, number]> = []
  for (const s of lagen) {
    const reihe = geordnet.find((r) => s >= r.von - 0.051 && s <= r.bis + 0.051)
    if (!reihe) continue
    linie.push([s, hoeheIn(reihe.pkt, Math.min(Math.max(s, reihe.von), reihe.bis))])
  }
  if (!linie.length) return [[links, 0], [rechts, 0]]
  return [[Math.min(links, linie[0][0]), linie[0][1]], ...linie, [Math.max(rechts, linie[linie.length - 1][0]), linie[linie.length - 1][1]]]
}

/**
 * Aufstandspunkte nach Gerüstreihe gruppiert, vorderste Reihe zuerst; je Reihe die Punkte von links nach rechts
 * (bei gleichem Ständer zählt der tiefere Aufstandspunkt).
 */
export function gelaendeReihen(punkte: Array<{ s: number; h: number; vorn: number }>): Array<{ vorn: number; pkt: Array<{ s: number; h: number }>; von: number; bis: number }> {
  // Reihen bilden: nach Tiefe sortiert, Punkte gehören zur selben Reihe, solange sie höchstens REIHEN_ABSTAND_M hinter dem
  // vordersten Punkt der Reihe liegen (kein festes Raster – das würde eine Reihe an einer Rastergrenze zufällig teilen)
  const REIHEN_ABSTAND_M = 0.5
  const STAENDER_TOLERANZ_M = 0.06 // derselbe Ständer zweier Nachbarfelder (kein Runden auf ein Raster: 7,949 und 7,951 sind derselbe Ständer)
  const reihen: Array<{ vorn: number; roh: Array<{ s: number; h: number }> }> = []
  for (const p of [...punkte].sort((a, b) => b.vorn - a.vorn)) {
    let r = reihen[reihen.length - 1]
    if (!r || r.vorn - p.vorn > REIHEN_ABSTAND_M) { r = { vorn: p.vorn, roh: [] }; reihen.push(r) }
    r.roh.push({ s: p.s, h: p.h })
  }
  return reihen
    .map((r) => {
      const pkt: Array<{ s: number; h: number }> = []
      for (const q of r.roh.sort((a, b) => a.s - b.s)) {
        const l = pkt[pkt.length - 1]
        if (l && q.s - l.s <= STAENDER_TOLERANZ_M) { if (q.h < l.h) l.h = q.h } else pkt.push({ ...q })
      }
      return { vorn: r.vorn, pkt, von: pkt[0].s, bis: pkt[pkt.length - 1].s }
    })
    .sort((a, b) => b.vorn - a.vorn) // vorderste Reihe zuerst
}

/** Blickrichtung (nach außen zeigende Wandrichtung) und Bildachse je Ansicht, in Grundriss-Koordinaten (x, z). Vorne = +z. */
const ANSICHT_ACHSEN: Record<'front' | 'back' | 'left' | 'right', { n: [number, number]; e: [number, number] }> = {
  front: { n: [0, 1], e: [1, 0] },
  back: { n: [0, -1], e: [-1, 0] },
  left: { n: [-1, 0], e: [0, 1] },
  right: { n: [1, 0], e: [0, -1] },
}

/**
 * Ansicht, zu der ein Feld eines Umriss-Gebäudes gehört: die Seite, zu der seine Außenrichtung am stärksten zeigt.
 * Der Seitenname des Feldes sagt bei Umriss-Gebäuden nichts aus (alle Felder heißen dort gleich); maßgeblich ist der Drehwinkel.
 */
export function ansichtDesFeldes(f: { yaw?: number }): 'front' | 'back' | 'left' | 'right' | null {
  if (f.yaw === undefined) return null
  const nx = Math.sin(f.yaw), nz = Math.cos(f.yaw)
  let beste: 'front' | 'back' | 'left' | 'right' = 'front', wert = -Infinity
  for (const k of ['front', 'back', 'left', 'right'] as const) {
    const w = nx * ANSICHT_ACHSEN[k].n[0] + nz * ANSICHT_ACHSEN[k].n[1]
    if (w > wert + 1e-9) { wert = w; beste = k }
  }
  return beste
}

/** Zusammenstellung der Bauteile einer Ansicht (Bezeichnung, Artikelnummer, Anzahl) für die Felder mit den übergebenen Kennungen. */
function teileDerFelder(model: CADModel, ids: Set<string>): Array<{ art: string; name: string; typ: string; n: number }> {
  const gruppen = new Map<string, { art: string; name: string; typ: string; n: number }>()
  for (const c of model.components3D ?? []) {
    if (!c.fieldId || !ids.has(c.fieldId) || c.extern) continue
    const key = `${c.articleNumber}|${c.name}`
    const g = gruppen.get(key)
    if (g) g.n++
    else gruppen.set(key, { art: c.articleNumber, name: c.name, typ: c.type, n: 1 })
  }
  const reihenfolge = ['frame', 'deck', 'railing', 'diagonal', 'stair', 'footplate', 'anchor']
  return [...gruppen.values()].sort((a, b) => (reihenfolge.indexOf(a.typ) + 100) % 100 - (reihenfolge.indexOf(b.typ) + 100) % 100 || a.name.localeCompare(b.name, 'de'))
}

/**
 * Ansicht eines Gebäudes mit Umriss: Blick senkrecht auf die gewählte Seite. Gezeichnet werden die Gebäudesilhouette in dieser
 * Blickrichtung und alle Felder, deren Außenrichtung zu dieser Seite zeigt – auch an Vor- und Rücksprüngen. Schräg stehende Felder
 * erscheinen verkürzt. Unter dem untersten Feld jeder Standfläche wird der Fußausgleich bis zum Aufstandspunkt gezeichnet.
 */
function generateAnsichtUmriss(model: CADModel, seite: 'front' | 'back' | 'left' | 'right'): Projection2D | null {
  const { building, fields, levels } = model
  if (!building.umriss || building.umriss.length < 3) return null
  const poly = zentriereUmriss(normalisiereUmriss(building.umriss))
  const { e } = ANSICHT_ACHSEN[seite]
  const proj = (x: number, z: number) => x * e[0] + z * e[1]
  const sWand = poly.map((q) => proj(q.x, q.z))
  const s0 = Math.min(...sWand)
  const laenge = Math.max(...sWand) - s0
  const sx = (x: number, z: number) => proj(x, z) - s0
  const y = (h: number) => -h
  const margin = 2.5
  const elements: SVGElement2D[] = []
  const dimensions: Dimension2D[] = []
  const seitenFelder = fields.filter((f) => ansichtDesFeldes(f) === seite)
  const lageDes = (f: ScaffoldField) => levels.find((l) => l.index === f.levelIndex && l.fields.some((x) => x.id === f.id)) ?? levels.find((l) => l.index === f.levelIndex)
  const hatDach = building.roofForm !== 'kein' && building.roofForm !== 'flachdach'
  const echteTraufe = building.eavesHeightM > 0 && building.eavesHeightM < building.heightM - 0.3
  const wandHoehe = hatDach && echteTraufe ? building.eavesHeightM : building.heightM
  const dachSpitze = hatDach ? building.heightM + (echteTraufe ? 0 : 1.5) : wandHoehe

  // Felder mit Bildlage; Fußausgleich nur am untersten Feld je Standfläche
  const unterste = new Set(untersteFelderJeStandflaeche(seitenFelder).map((f) => f.id))
  const gezeichnet: Array<{ f: ScaffoldField; lage: ScaffoldLevel; a: number; b: number }> = []
  let fussUnten = 0
  const fuesse: SVGElement2D[] = []
  const aufstand: Array<{ s: number; h: number; vorn: number }> = []
  const { n: blick } = ANSICHT_ACHSEN[seite]
  for (const f of seitenFelder) {
    const lage = lageDes(f)
    if (!lage) continue
    const ux = Math.cos(f.yaw as number), uz = -Math.sin(f.yaw as number)
    const halb = (f.lengthM / 2) * (ux * e[0] + uz * e[1]) // mit Vorzeichen: Feldanfang liegt bei mitte - halb
    const mitte = sx(f.positionX, f.positionZ)
    gezeichnet.push({ f, lage, a: Math.min(mitte - halb, mitte + halb), b: Math.max(mitte - halb, mitte + halb) })
    if (unterste.has(f.id)) {
      const vorn = f.positionX * blick[0] + f.positionZ * blick[1]
      const enden: Array<[number, AusgleichTeil | undefined]> = [[mitte - halb, f.fuss?.von ?? f.fuss], [mitte + halb, f.fuss?.bis ?? f.fuss]]
      enden.forEach(([s, teil], i) => {
        const t = fussTiefeM(teil)
        const yFuss = lage.bottomY - t
        // ohne hinterlegten Fußausgleich ist das Gelände nur bekannt, wenn das Feld auf ±0,00 steht
        if (teil || Math.abs(lage.bottomY) <= 0.05) aufstand.push({ s, h: yFuss, vorn })
        if (t <= 0.005) return
        fussUnten = Math.min(fussUnten, yFuss)
        fuesse.push({ id: `fuss-${f.id}-${i}`, type: 'line', x: s, y: y(lage.bottomY), x2: s, y2: y(yFuss), stroke: '#3b82f6', strokeWidth: 1.5 })
        fuesse.push({ id: `fussplatte-${f.id}-${i}`, type: 'line', x: s - 0.12, y: y(yFuss), x2: s + 0.12, y2: y(yFuss), stroke: '#3b82f6', strokeWidth: 2 })
      })
    }
  }
  const obenGeruest = gezeichnet.reduce((m, g) => Math.max(m, g.lage.topY), 0)
  const untenGeruest = gezeichnet.reduce((m, g) => Math.min(m, g.lage.bottomY), 0)
  const unten = Math.min(0, untenGeruest, fussUnten)
  const oben = Math.max(dachSpitze, obenGeruest)
  const links = Math.min(0, ...gezeichnet.map((g) => g.a)), rechts = Math.max(laenge, ...gezeichnet.map((g) => g.b))

  // Gelände: Linie durch die Aufstandspunkte des Gerüsts (am Hang geneigt bzw. gestuft), ±0,00 zusätzlich als dünne Bezugslinie
  const gelaende = gelaendeLinieAusPunkten(aufstand, links - 1, rechts + 1)
  const gelaendeUnten = Math.min(0, ...gelaende.map((q) => q[1]))
  const amHang = gelaende.some((q) => Math.abs(q[1]) > 0.05)
  elements.push({ id: 'building-face', type: 'rect', x: 0, y: y(wandHoehe), width: laenge, height: wandHoehe - Math.min(0, untenGeruest, gelaendeUnten), fill: '#f1f5f9', stroke: '#64748b', strokeWidth: 1 })
  if (hatDach && dachSpitze > wandHoehe + 0.05) elements.push({ id: 'building-roof', type: 'path', x: 0, y: 0, d: `M 0,${y(wandHoehe)} L ${laenge},${y(wandHoehe)} L ${laenge},${y(dachSpitze)} L 0,${y(dachSpitze)} Z`, fill: '#94a3b8', stroke: '#475569', strokeWidth: 1 })
  if (amHang) elements.push({ id: 'building-null', type: 'line', x: links - 1, y: y(0), x2: rechts + 1, y2: y(0), stroke: '#94a3b8', strokeWidth: 1 })
  // Gelände an den Reihen dahinter (Rücksprung, Anbau): eigene dünne Linie über die Länge der Reihe, damit auch deren Füße auf einer Linie enden
  gelaendeReihen(aufstand).slice(1).forEach((r, i) => {
    if (r.pkt.length < 2) return
    elements.push({ id: `building-gelaende-hinten-${i}`, type: 'path', x: 0, y: 0, d: `M ${r.pkt.map((q) => `${q.s.toFixed(3)},${y(q.h).toFixed(3)}`).join(' L ')}`, fill: 'none', stroke: '#86b79a', strokeWidth: 1 })
  })
  elements.push({ id: 'building-gelaende', type: 'path', x: 0, y: 0, d: `M ${gelaende.map(([gx, gh]) => `${gx.toFixed(3)},${y(gh).toFixed(3)}`).join(' L ')}`, fill: 'none', stroke: '#15803d', strokeWidth: 2 })
  for (const g of gezeichnet) elements.push({ id: `field-${g.f.id}`, type: 'rect', x: g.a, y: y(g.lage.topY), width: g.b - g.a, height: g.lage.heightM, fill: 'none', stroke: g.f.durchgang ? '#ea580c' : '#3b82f6', strokeWidth: 1 })
  elements.push(...fuesse)

  // Höhenkoten links: ±0,00, tiefster Aufstandspunkt, jeder Belag
  const koten = new Map<number, string>()
  koten.set(0, formatKote(0))
  if (fussUnten < -0.05) koten.set(Math.round(fussUnten * 100) / 100, formatKote(fussUnten))
  for (const g of gezeichnet) { const k = Math.round(g.lage.topY * 100) / 100; if (!koten.has(k)) koten.set(k, formatKote(k)) }
  const zweiSpalten = zeichneKoten(elements, koten, links - 0.2)
  elements.push({ id: 'kote-traufe', type: 'text', x: rechts + 2.4, y: y(wandHoehe) - 0.12, text: `${hatDach ? 'Traufe' : 'Oberkante'} ${formatKote(wandHoehe)}`, fill: '#0f172a', anker: 'start' })
  if (hatDach && dachSpitze > wandHoehe + 0.05) elements.push({ id: 'kote-first', type: 'text', x: rechts + 2.4, y: y(dachSpitze) - 0.12, text: `First ${formatKote(dachSpitze)}`, fill: '#0f172a', anker: 'start' })
  dimensions.push({ id: 'dim-breite', fromX: 0, fromY: y(unten), toX: laenge, toY: y(unten), value: `${laenge.toFixed(2).replace('.', ',')} m`, label: 'Gebäudebreite in dieser Ansicht', offsetY: 1.2 })
  if (gezeichnet.length) dimensions.push({ id: 'dim-scaffold-height', fromX: rechts + 0.5, fromY: y(Math.min(0, fussUnten)), toX: rechts + 0.5, toY: y(obenGeruest), value: `${(obenGeruest - Math.min(0, fussUnten)).toFixed(2).replace('.', ',')} m`, label: 'Gerüsthöhe ab Aufstandspunkt', offsetX: 0.8 })

  const liste = teileDerFelder(model, new Set(seitenFelder.map((f) => f.id)))
  const legendeX = rechts + 7.5, zeile = 0.75
  const legendeHoehe = (liste.length + 2) * zeile
  if (liste.length) {
    const nameSeite = { front: 'vorne', back: 'hinten', left: 'links', right: 'rechts' }[seite]
    elements.push({ id: 'teile-titel', type: 'text', x: legendeX, y: y(oben) + zeile, text: `Teile dieser Ansicht (${nameSeite})`, fill: '#0f172a', anker: 'start' })
    liste.forEach((g, i) => elements.push({ id: `teile-${i}`, type: 'text', x: legendeX, y: y(oben) + zeile * (i + 2), text: `${i + 1}  ${g.name.replace(/(\d)\.(\d)/g, '$1,$2')} · ${g.art} · ${g.n}×`, fill: '#334155', anker: 'start' }))
  }
  const minX = links - margin - 4.2 - (zweiSpalten ? 2.6 : 0), maxX = liste.length ? legendeX + 17 : rechts + margin + 3.2
  return { type: 'ansicht', viewBox: { minX, minY: y(oben) - margin, width: maxX - minX, height: Math.max(oben - unten + 1.2, legendeHoehe) + margin * 2 }, elements, dimensions }
}

export function generateAnsicht(model: CADModel, seite: 'front' | 'back' | 'left' | 'right' = 'front'): Projection2D {
  const umrissAnsicht = generateAnsichtUmriss(model, seite)
  if (umrissAnsicht) return umrissAnsicht
  const { building, fields, levels } = model
  const quer = seite === 'left' || seite === 'right'
  const laenge = quer ? (building.widthM || 6) : building.lengthM
  const margin = 2.5
  const elements: SVGElement2D[] = []
  const dimensions: Dimension2D[] = []
  const y = (h: number) => -h
  const entlang = (f: ScaffoldField): number => {
    // Seitenfelder liegen mittig um z = -(Breite/2 + 0,5) (Vorderkante des Gebäudes bei z = -0,5); von vorn gesehen läuft x nach rechts
    const a = quer ? f.positionZ + (building.widthM || 0) + 0.5 : f.positionX + building.lengthM / 2
    return seite === 'back' || seite === 'right' ? laenge - a : a // Rückseite und rechte Seite von außen gesehen: Vorderseite links bzw. Spiegelung
  }
  const seitenFelder = fields.filter((f) => f.side === seite)
  const lageDer = (idx: number) => levels.find((l) => l.index === idx && l.id === `level-${seite}-${idx}`) ?? levels.find((l) => l.index === idx)
  const gelaende = building.geruestOptionen?.gelaendeSeiteM?.[seite] ?? 0
  const obenGeruest = seitenFelder.reduce((m, f) => Math.max(m, lageDer(f.levelIndex)?.topY ?? 0), 0)
  const hatDach = building.roofForm !== 'kein' && building.roofForm !== 'flachdach'
  const traufe = building.eavesHeightM > 0 && building.eavesHeightM < building.heightM - 0.3 ? building.eavesHeightM : building.heightM
  const wandHoehe = hatDach ? traufe : building.heightM
  const dachSpitze = hatDach ? building.heightM + (building.eavesHeightM > 0 && building.eavesHeightM < building.heightM - 0.3 ? 0 : 1.5) : wandHoehe
  const unten = Math.min(0, gelaende, ...seitenFelder.map((f) => lageDer(f.levelIndex)?.bottomY ?? 0))
  const oben = Math.max(dachSpitze, obenGeruest)

  // Gelände dieser Seite und ±0,00
  elements.push({ id: 'building-gelaende', type: 'line', x: -1, y: y(gelaende), x2: laenge + 1, y2: y(gelaende), stroke: '#15803d', strokeWidth: 2 })
  if (gelaende !== 0) elements.push({ id: 'building-null', type: 'line', x: -1, y: y(0), x2: laenge + 1, y2: y(0), stroke: '#64748b', strokeWidth: 1 })
  // Gebäude: Wand von ±0,00 bis Traufe bzw. Gebäudehöhe, darunter bis zum Gelände (Sockel), darüber Dach
  const wandUnten = Math.min(0, gelaende)
  elements.push({ id: 'building-face', type: 'rect', x: 0, y: y(wandHoehe), width: laenge, height: wandHoehe - wandUnten, fill: '#f1f5f9', stroke: '#64748b', strokeWidth: 1 })
  if (hatDach) {
    const giebelSeite = building.roofForm === 'satteldach' && (building.lengthM >= (building.widthM || 0) ? quer : !quer)
    if (building.roofForm === 'satteldach' && giebelSeite) elements.push({ id: 'building-roof', type: 'path', x: 0, y: 0, d: `M 0,${y(wandHoehe)} L ${laenge / 2},${y(dachSpitze)} L ${laenge},${y(wandHoehe)} Z`, fill: '#94a3b8', stroke: '#475569', strokeWidth: 1 })
    else elements.push({ id: 'building-roof', type: 'path', x: 0, y: 0, d: `M 0,${y(wandHoehe)} L ${laenge},${y(wandHoehe)} L ${laenge},${y(dachSpitze)} L 0,${y(dachSpitze)} Z`, fill: '#94a3b8', stroke: '#475569', strokeWidth: 1 })
  }

  // Gerüstfelder dieser Seite
  seitenFelder.forEach((f) => {
    const lage = lageDer(f.levelIndex)
    if (!lage) return
    const mitte = entlang(f)
    elements.push({ id: `field-${f.id}`, type: 'rect', x: mitte - f.lengthM / 2, y: y(lage.topY), width: f.lengthM, height: lage.heightM, fill: 'none', stroke: f.durchgang ? '#ea580c' : '#3b82f6', strokeWidth: 1 })
  })

  // Höhenkoten links: ±0,00, Gelände, jeder Belag (Oberkante der Lage)
  const koten = new Map<number, string>()
  koten.set(0, formatKote(0))
  if (gelaende !== 0) koten.set(gelaende, `Gelände ${formatKote(gelaende)}`)
  const lagenSeite = [...new Set(seitenFelder.map((f) => f.levelIndex))].sort((a, b) => a - b)
  for (const idx of lagenSeite) { const l = lageDer(idx); if (l) { const k = Math.round(l.topY * 100) / 100; if (!koten.has(k)) koten.set(k, formatKote(k)) } }
  for (const [h, t] of koten) {
    elements.push({ id: `kote-${h}`, type: 'line', x: -1.3, y: y(h), x2: -0.2, y2: y(h), stroke: '#0f172a', strokeWidth: 1 })
    elements.push({ id: `kote-text-${h}`, type: 'text', x: -2.1, y: y(h) - 0.12, text: t, fill: '#0f172a' })
  }
  // Traufe und First rechts
  if (hatDach) {
    elements.push({ id: 'kote-traufe', type: 'text', x: laenge + 2.4, y: y(wandHoehe) - 0.12, text: `Traufe ${formatKote(wandHoehe)}`, fill: '#0f172a', anker: 'start' })
    if (dachSpitze > wandHoehe + 0.05) elements.push({ id: 'kote-first', type: 'text', x: laenge + 2.4, y: y(dachSpitze) - 0.12, text: `First ${formatKote(dachSpitze)}`, fill: '#0f172a', anker: 'start' })
  }

  dimensions.push({ id: 'dim-total-height', fromX: -0.5, fromY: y(0), toX: -0.5, toY: y(wandHoehe), value: `${wandHoehe.toFixed(2).replace('.', ',')} m`, label: 'Wandhöhe', offsetX: -2.8 })
  dimensions.push({ id: 'dim-scaffold-height', fromX: laenge + 0.5, fromY: y(gelaende), toX: laenge + 0.5, toY: y(obenGeruest), value: `${(obenGeruest - gelaende).toFixed(2).replace('.', ',')} m`, label: 'Gerüsthöhe ab Gelände', offsetX: 0.8 })

  // Teile dieser Ansicht: Zusammenstellung der Bauteile der Seite (Artikelnummer, Bezeichnung, Anzahl), links ausgerichtet rechts neben der Zeichnung
  const liste = teileDerFelder(model, new Set(seitenFelder.map((f) => f.id)))
  const legendeX = laenge + 7.5, zeile = 0.75
  const legendeHoehe = (liste.length + 2) * zeile
  if (liste.length) {
    const nameSeite = { front: 'vorne', back: 'hinten', left: 'links', right: 'rechts' }[seite]
    elements.push({ id: 'teile-titel', type: 'text', x: legendeX, y: y(oben) + zeile, text: `Teile dieser Ansicht (${nameSeite})`, fill: '#0f172a', anker: 'start' })
    liste.forEach((g, i) => elements.push({ id: `teile-${i}`, type: 'text', x: legendeX, y: y(oben) + zeile * (i + 2), text: `${i + 1}  ${g.name.replace(/(\d)\.(\d)/g, '$1,$2')} · ${g.art} · ${g.n}×`, fill: '#334155', anker: 'start' }))
  }
  const minX = -margin - 4.2, maxX = (liste.length ? legendeX + 17 : laenge + margin + 3.2)
  return { type: 'ansicht', viewBox: { minX, minY: y(oben) - margin, width: maxX - minX, height: Math.max(oben - unten, legendeHoehe) + margin * 2 }, elements, dimensions }
}

/**
 * Schnitt A-A: senkrecht zur Längsrichtung in der Gebäudemitte, Blick von rechts (Vorderseite links im Bild).
 * Zeigt Gebäudequerschnitt (schematisch, ohne Wandstärken), das Gerüst an Vorder- und Rückseite mit seinen Lagen
 * und das Gelände beider Seiten – bei Hang liegen die Fußpunkte verschieden hoch. Höhen als negative y-Werte (oben = oben).
 */
/**
 * Schnitt A-A für Gebäude mit Umriss: senkrechter Schnitt durch die Gebäudemitte (x = 0 im zentrierten Umriss), Blick entlang der x-Achse.
 * Gezeichnet werden das Gebäude an der Schnittstelle und jede Gerüstreihe, die die Schnittebene kreuzt, mit allen ihren Lagen.
 */
function generateSchnittUmriss(model: CADModel): Projection2D | null {
  const { building, fields, levels } = model
  if (!building.umriss || building.umriss.length < 3) return null
  const poly = zentriereUmriss(normalisiereUmriss(building.umriss))
  // Gebäude an der Schnittebene x = 0: Schnittpunkte der Umrisskanten
  const zs: number[] = []
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length]
    if ((a.x <= 0 && b.x > 0) || (b.x <= 0 && a.x > 0)) zs.push(a.z + ((0 - a.x) / (b.x - a.x)) * (b.z - a.z))
  })
  if (zs.length < 2) return null
  const zMin = Math.min(...zs), zMax = Math.max(...zs)
  const tiefe = zMax - zMin
  const sx = (z: number) => z - zMin
  const y = (h: number) => -h
  const elements: SVGElement2D[] = []
  const dimensions: Dimension2D[] = []
  const rahmenB = model.system?.rahmenBreitenM[0] || 0.73
  // Reihen: Standflächen, die x = 0 kreuzen
  const reihen = new Map<string, { mitte: number; breite: number; lagen: ScaffoldLevel[]; unterstes?: { bottomY: number; fuss: number } }>()
  for (const f of fields) {
    if (f.yaw === undefined) continue
    const ux = Math.cos(f.yaw), uz = -Math.sin(f.yaw)
    if (Math.abs(ux) < 0.2) continue // Feld läuft (fast) in Blickrichtung: es würde der Länge nach geschnitten
    const t = -f.positionX / ux
    if (Math.abs(t) > f.lengthM / 2 + 1e-6) continue
    // positionX/Z ist die innere Ständerlinie; die Feldbreite liegt von dort nach außen (Außenrichtung: sin yaw, cos yaw)
    const innen = f.positionZ + uz * t
    const breite = (f.widthM || rahmenB) / Math.abs(ux)
    const mitte = innen + Math.sign(Math.cos(f.yaw)) * breite / 2
    const k = mitte.toFixed(2)
    const r = reihen.get(k) ?? { mitte, breite, lagen: [] }
    const lage = levels.find((l) => l.index === f.levelIndex && l.fields.some((x) => x.id === f.id)) ?? levels.find((l) => l.index === f.levelIndex)
    if (lage && !r.lagen.some((l) => l.id === lage.id)) r.lagen.push(lage)
    if (lage && (!r.unterstes || lage.bottomY < r.unterstes.bottomY)) r.unterstes = { bottomY: lage.bottomY, fuss: f.fuss ? Math.max(fussTiefeM(f.fuss), fussTiefeM(f.fuss.von), fussTiefeM(f.fuss.bis)) : 0 }
    reihen.set(k, r)
  }
  const alleLagen = [...reihen.values()].flatMap((r) => r.lagen)
  const hatDach = building.roofForm !== 'kein' && building.roofForm !== 'flachdach'
  const echteTraufe = building.eavesHeightM > 0 && building.eavesHeightM < building.heightM - 0.3
  const wandHoehe = hatDach && echteTraufe ? building.eavesHeightM : building.heightM
  const dachSpitze = hatDach ? building.heightM + (echteTraufe ? 0 : 1.5) : wandHoehe
  const fussPunkte = [...reihen.values()].map((r) => (r.unterstes ? r.unterstes.bottomY - r.unterstes.fuss : 0))
  const unten = Math.min(0, ...alleLagen.map((l) => l.bottomY), ...fussPunkte)
  const oben = Math.max(dachSpitze, ...alleLagen.map((l) => l.topY))
  const links = Math.min(0, ...[...reihen.values()].map((r) => sx(r.mitte) - r.breite / 2))
  const rechts = Math.max(tiefe, ...[...reihen.values()].map((r) => sx(r.mitte) + r.breite / 2))

  // Gelände vor und hinter dem Haus auf Höhe der Aufstandspunkte der jeweils äußersten Reihe; ±0,00 als Bezugslinie im Haus
  const reihenListe = [...reihen.values()]
  const fussVon = (r?: { unterstes?: { bottomY: number; fuss: number } }) => (r?.unterstes ? r.unterstes.bottomY - r.unterstes.fuss : 0)
  const gLinks = fussVon(reihenListe.filter((r) => sx(r.mitte) < tiefe / 2).sort((a, b) => a.mitte - b.mitte)[0])
  const gRechts = fussVon(reihenListe.filter((r) => sx(r.mitte) >= tiefe / 2).sort((a, b) => b.mitte - a.mitte)[0])
  elements.push({ id: 'building-face', type: 'rect', x: 0, y: y(wandHoehe), width: tiefe, height: wandHoehe - Math.min(0, unten), fill: '#f1f5f9', stroke: '#64748b', strokeWidth: 1.5 })
  elements.push({ id: 'building-null', type: 'line', x: 0, y: y(0), x2: tiefe, y2: y(0), stroke: '#94a3b8', strokeWidth: 1 })
  elements.push({ id: 'building-gelaende-links', type: 'line', x: links - 2, y: y(gLinks), x2: 0, y2: y(gLinks), stroke: '#15803d', strokeWidth: 2 })
  elements.push({ id: 'building-gelaende-rechts', type: 'line', x: tiefe, y: y(gRechts), x2: rechts + 2, y2: y(gRechts), stroke: '#15803d', strokeWidth: 2 })
  if (hatDach) elements.push({ id: 'building-roof', type: 'path', x: 0, y: 0, d: `M 0,${y(wandHoehe)} L ${tiefe / 2},${y(dachSpitze)} L ${tiefe},${y(wandHoehe)} Z`, fill: '#94a3b8', stroke: '#475569', strokeWidth: 1.5 })
  let nr = 0
  for (const r of [...reihen.values()].sort((a, b) => a.mitte - b.mitte)) {
    for (const l of r.lagen) elements.push({ id: `field-schnitt-${nr}-${l.id}`, type: 'rect', x: sx(r.mitte) - r.breite / 2, y: y(l.topY), width: r.breite, height: l.heightM, fill: 'none', stroke: '#3b82f6', strokeWidth: 1.5 })
    // Fußausgleich: beide Ständer der Reihe von der untersten Lage bis zum Aufstandspunkt, mit Fußplatte
    if (r.unterstes && r.unterstes.fuss > 0.005) {
      const yF = r.unterstes.bottomY - r.unterstes.fuss
      ;[sx(r.mitte) - r.breite / 2, sx(r.mitte) + r.breite / 2].forEach((s, i) => {
        elements.push({ id: `fuss-schnitt-${nr}-${i}`, type: 'line', x: s, y: y(r.unterstes!.bottomY), x2: s, y2: y(yF), stroke: '#3b82f6', strokeWidth: 1.5 })
        elements.push({ id: `fussplatte-schnitt-${nr}-${i}`, type: 'line', x: s - 0.12, y: y(yF), x2: s + 0.12, y2: y(yF), stroke: '#3b82f6', strokeWidth: 2 })
      })
    }
    nr++
  }
  // Höhenkoten der Beläge links, Gebäudehöhen rechts
  const kotenS = new Map<number, string>()
  const kote = (h: number) => { const k = Math.round(h * 100) / 100; if (!kotenS.has(k)) kotenS.set(k, formatKote(k)) }
  kote(0)
  for (const g of [gLinks, gRechts]) if (Math.abs(g) > 0.05) kote(g)
  for (const l of alleLagen) kote(l.topY)
  const zweiSpalten = zeichneKoten(elements, kotenS, links - 0.3, { anker: 'end' })
  elements.push({ id: 'kote-wand', type: 'text', x: rechts + 0.6, y: y(wandHoehe) - 0.12, text: `${hatDach ? 'Traufe' : 'Oberkante'} ${formatKote(wandHoehe)}`, fill: '#0f172a', anker: 'start' })
  if (hatDach && dachSpitze > wandHoehe + 0.05) elements.push({ id: 'kote-first', type: 'text', x: rechts + 0.6, y: y(dachSpitze) - 0.12, text: `First ${formatKote(dachSpitze)}`, fill: '#0f172a', anker: 'start' })
  dimensions.push({ id: 'dim-tiefe', fromX: 0, fromY: y(unten), toX: tiefe, toY: y(unten), value: `${tiefe.toFixed(2).replace('.', ',')} m`, label: 'Gebäudetiefe im Schnitt', offsetY: 1.2 })
  const margin = 2.5
  const minX = links - 5 - (zweiSpalten ? 2.6 : 0), maxX = rechts + 6.5
  return { type: 'ansicht', viewBox: { minX, minY: y(oben) - margin, width: maxX - minX, height: oben - unten + margin * 2 + 1.2 }, elements, dimensions }
}

export function generateSchnitt(model: CADModel): Projection2D {
  const umrissSchnitt = generateSchnittUmriss(model)
  if (umrissSchnitt) return umrissSchnitt
  const { building, fields, levels } = model
  const tiefe = building.widthM || 6
  const y = (h: number) => -h
  const elements: SVGElement2D[] = []
  const dimensions: Dimension2D[] = []
  const gF = building.geruestOptionen?.gelaendeSeiteM?.front ?? 0
  const gB = building.geruestOptionen?.gelaendeSeiteM?.back ?? 0
  const hatDach = building.roofForm !== 'kein' && building.roofForm !== 'flachdach'
  const echteTraufe = building.eavesHeightM > 0 && building.eavesHeightM < building.heightM - 0.3
  const wandHoehe = hatDach && echteTraufe ? building.eavesHeightM : building.heightM
  const dachSpitze = hatDach ? building.heightM + (echteTraufe ? 0 : 1.5) : wandHoehe
  const lageDer = (sd: string, idx: number) => levels.find((l) => l.index === idx && l.id === `level-${sd}-${idx}`) ?? levels.find((l) => l.index === idx)
  const reihe = (sd: 'front' | 'back') => {
    const fs = fields.filter((f) => f.side === sd)
    if (!fs.length) return null
    const idxs = [...new Set(fs.map((f) => f.levelIndex))].sort((a, b) => a - b)
    const z = fs[0].positionZ
    const mitte = tiefe - (z + tiefe + 0.5) // Blick von rechts: Vorderseite links
    return { breite: fs[0].widthM, mitte, lagen: idxs.map((i) => lageDer(sd, i)).filter((l): l is ScaffoldLevel => !!l), felder: fs }
  }
  const rF = reihe('front'), rB = reihe('back')
  const obenGeruest = Math.max(0, ...(rF?.lagen ?? []).map((l) => l.topY), ...(rB?.lagen ?? []).map((l) => l.topY))
  const unten = Math.min(0, gF, gB)
  const oben = Math.max(dachSpitze, obenGeruest)

  // Gelände vor und hinter dem Haus, ±0,00 im Haus
  elements.push({ id: 'building-gelaende-vorne', type: 'line', x: -3.2, y: y(gF), x2: 0, y2: y(gF), stroke: '#15803d', strokeWidth: 2 })
  elements.push({ id: 'building-gelaende-hinten', type: 'line', x: tiefe, y: y(gB), x2: tiefe + 3.2, y2: y(gB), stroke: '#15803d', strokeWidth: 2 })
  elements.push({ id: 'building-null', type: 'line', x: 0, y: y(0), x2: tiefe, y2: y(0), stroke: '#64748b', strokeWidth: 1 })
  // Gebäudequerschnitt (schematisch)
  const wandUnten = Math.min(0, gF, gB)
  elements.push({ id: 'building-face', type: 'rect', x: 0, y: y(wandHoehe), width: tiefe, height: wandHoehe - wandUnten, fill: '#f1f5f9', stroke: '#64748b', strokeWidth: 1.5 })
  if (hatDach) {
    const firstEntlangLaenge = building.lengthM >= (building.widthM || 0)
    if (building.roofForm === 'satteldach' && firstEntlangLaenge) elements.push({ id: 'building-roof', type: 'path', x: 0, y: 0, d: `M 0,${y(wandHoehe)} L ${tiefe / 2},${y(dachSpitze)} L ${tiefe},${y(wandHoehe)} Z`, fill: '#94a3b8', stroke: '#475569', strokeWidth: 1.5 })
    else elements.push({ id: 'building-roof', type: 'path', x: 0, y: 0, d: `M 0,${y(wandHoehe)} L ${tiefe},${y(wandHoehe)} L ${tiefe},${y(dachSpitze)} L 0,${y(dachSpitze)} Z`, fill: '#94a3b8', stroke: '#475569', strokeWidth: 1.5 })
  }
  // Gerüstreihen
  const zeichne = (r: NonNullable<ReturnType<typeof reihe>>, sd: 'front' | 'back') => {
    r.lagen.forEach((l) => elements.push({ id: `field-schnitt-${sd}-${l.index}`, type: 'rect', x: r.mitte - r.breite / 2, y: y(l.topY), width: r.breite, height: l.heightM, fill: 'none', stroke: '#3b82f6', strokeWidth: 1.5 }))
  }
  if (rF) zeichne(rF, 'front')
  if (rB) zeichne(rB, 'back')

  // Koten: vorne links, hinten rechts
  const kote = (id: string, x: number, h: number, text: string, anker: number) => {
    elements.push({ id: `kote-${id}`, type: 'line', x: anker, y: y(h), x2: x, y2: y(h), stroke: '#0f172a', strokeWidth: 1 })
    elements.push({ id: `kote-text-${id}`, type: 'text', x: anker < x ? anker - 0.1 : anker + 0.1, y: y(h) - 0.12, text, fill: '#0f172a', anker: anker < x ? 'end' : 'start' })
  }
  const vorneX = (rF ? rF.mitte - rF.breite / 2 : 0) - 0.2
  const hintenX = (rB ? rB.mitte + rB.breite / 2 : tiefe) + 0.2
  const gesehenV = new Set<number>(), gesehenH = new Set<number>()
  const bel = (r: NonNullable<ReturnType<typeof reihe>>, nameId: string, gesehen: Set<number>, x: number, anker: number) => {
    for (const l of r.lagen) { const k = Math.round(l.topY * 100) / 100; if (!gesehen.has(k)) { gesehen.add(k); kote(`${nameId}-${k}`, x, k, formatKote(k), anker) } }
  }
  kote('null-v', vorneX, 0, formatKote(0), vorneX - 1.0)
  if (gF !== 0) kote('gel-v', vorneX, gF, `Gelände ${formatKote(gF)}`, vorneX - 1.0)
  if (rF) bel(rF, 'v', gesehenV, vorneX, vorneX - 1.0)
  if (rB) { if (gB !== 0) kote('gel-h', hintenX, gB, `Gelände ${formatKote(gB)}`, hintenX + 1.0); bel(rB, 'h', gesehenH, hintenX, hintenX + 1.0) }
  if (hatDach) {
    elements.push({ id: 'kote-traufe', type: 'text', x: tiefe + 5.0, y: y(wandHoehe) - 0.12, text: `Traufe ${formatKote(wandHoehe)}`, fill: '#0f172a', anker: 'start' })
    if (dachSpitze > wandHoehe + 0.05) elements.push({ id: 'kote-first', type: 'text', x: tiefe + 5.0, y: y(dachSpitze) - 0.12, text: `First ${formatKote(dachSpitze)}`, fill: '#0f172a', anker: 'start' })
  }
  dimensions.push({ id: 'dim-tiefe', fromX: 0, fromY: y(unten), toX: tiefe, toY: y(unten), value: `${tiefe.toFixed(2).replace('.', ',')} m`, label: 'Gebäudetiefe', offsetY: 1.2 })

  const minX = -3.2 - 3.2, maxX = tiefe + 3.2 + 6.8
  const margin = 2.5
  return { type: 'ansicht', viewBox: { minX, minY: y(oben) - margin, width: maxX - minX, height: oben - unten + margin * 2 + 1.2 }, elements, dimensions }
}

// ============================================================
// PHASE 2 ERWEITERUNGEN
// ============================================================

// --- MANUELLE PLATZIERUNG ---
/**
 * Einzelbauteile eines Feldes aus dem Bauteilkatalog (Rahmen/Vertikalständer, Belag, Geländer, Diagonale, Riegel, Kupplung, Fußplatte/-spindel).
 * Sie entstehen mit derselben Erzeugung wie die automatischen Teile (gleiche Artikel nach Feldlänge und System, gleiche Maße)
 * – so gibt es keine Abweichung zwischen 3D-Modell und Stückliste.
 */
export type FeldBauteilArt = 'f_frame' | 'f_deck' | 'f_railing' | 'f_diagonal' | 'f_ledger' | 'f_coupling' | 'f_foot'

export const FELDBAUTEIL_ARTEN: FeldBauteilArt[] = ['f_frame', 'f_deck', 'f_railing', 'f_diagonal', 'f_ledger', 'f_coupling', 'f_foot']

/** Welche Teile der Feld-Erzeugung gehören zu welcher Katalogart (IDs der Feld-Erzeugung). `einzeln`: nur das Teil nächst dem Klickpunkt (links/rechts, innen/außen). */
const FELDBAUTEIL_MUSTER: Record<FeldBauteilArt, { muster: RegExp; einzeln: boolean; name: string }> = {
  f_frame: { muster: /^frame-/, einzeln: true, name: 'Rahmen / Vertikalständer' },
  f_deck: { muster: /^deck-/, einzeln: false, name: 'Belag' },
  f_railing: { muster: /^railing-/, einzeln: false, name: 'Geländer' },
  f_diagonal: { muster: /^diagonal-/, einzeln: false, name: 'Diagonale' },
  f_ledger: { muster: /^rail-/, einzeln: true, name: 'Horizontalriegel' },
  f_coupling: { muster: /^coupling-/, einzeln: true, name: 'Kupplung' },
  f_foot: { muster: /^(foot-|spindel-)/, einzeln: true, name: 'Fußplatte / Fußspindel' },
}

/** Parameter eines per Klick gesetzten kompletten Gerüstfeldes (siehe lib/cad/geruestfeld.ts) */
export interface GeruestfeldAngaben {
  feldlaengeM: number
  breiteM: number
  lagen: number
  geschosshoeheM: number
  aufstandM?: number
  systemId?: string
  konfiguration?: FeldBauteilArt[]
}

export interface ManualPlacement {
  id: string
  type: 'anchor' | 'console' | 'stair' | 'net' | 'board' | 'protection_roof' | 'load_plate' | 'ladder' | 'geruestfeld' | FeldBauteilArt
  /** nur type 'geruestfeld': Parameter des Feldes; Klickstelle = positionX/positionZ, Aufstandshöhe = positionY */
  feld?: GeruestfeldAngaben
  positionX: number
  positionY: number
  positionZ: number
  side: 'front' | 'back' | 'left' | 'right'
  levelIndex: number
  fieldId?: string
  /** Artikelnummer und Name abweichend vom Standard des Bauteils (z. B. Durchstiegsbelag statt Belag) */
  articleNumber?: string
  anzeigeName?: string
  notes?: string
  // Optional: Drehung um die Hochachse (Bogenmaß), z. B. beim Ersetzen eines
  // Bauteils an einer Seitenfläche. Ohne Angabe: 0 (wie bisher).
  rotationY?: number
  /** nur type 'console': Länge der Konsole entlang der Wand (m); ohne Angabe 0,73 m wie bisher */
  laengeM?: number
}

export function addManualPlacement(
  model: CADModel,
  placement: Omit<ManualPlacement, 'id'> & { id?: string }
): CADModel {
  // Das übergebene Modell bleibt unverändert: Arbeit an einer flachen Kopie (Bauteil- und Ankerlisten)
  model = { ...model, components3D: [...model.components3D], anchors: [...model.anchors] }
  // Eine mitgegebene ID bleibt erhalten, damit das Bauteil im 3D-Modell
  // dieselbe ID hat wie die Platzierung (nötig zum Auswählen/Entfernen).
  const newPlacement: ManualPlacement = {
    ...placement,
    id: placement.id ?? `manual-${placement.type}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
  }

  // Füge entsprechendes 3D-Bauteil hinzu
  const component = placementToComponent(newPlacement, model)
  // Treppe in ein Feld gesetzt: richtiger Zickzack-Lauf statt Einzelteil
  // Einzelbauteil eines Feldes: Teile aus der Feld-Erzeugung übernehmen (nur wenn das Feld bekannt ist)
  if ((FELDBAUTEIL_ARTEN as string[]).includes(placement.type) && placement.fieldId) {
    const f = model.fields.find((x) => x.id === placement.fieldId)
    if (f) {
      const teile = feldBauteile(model, f, placement.type as FeldBauteilArt, newPlacement.id, [placement.positionX, placement.positionY, placement.positionZ])
      model.components3D.push(...(placement.articleNumber ? teile.map((c) => ({ ...c, articleNumber: placement.articleNumber!, name: placement.anzeigeName ?? c.name })) : teile))
      return model
    }
  }
  // Treppe ohne Feldbezug (z. B. aus einem Teil ohne Feld ersetzt): nächstes Feld nach 3D-Abstand, nie die Rückfall-Spindeltreppe (4 Rohre)
  const naechstes = (): ScaffoldField | undefined => {
    let best: ScaffoldField | undefined, bestD = Infinity
    for (const f of model.fields) {
      const lage = model.levels.find((l) => l.index === f.levelIndex)
      const d = (placement.positionX - f.positionX) ** 2 + (placement.positionY - (f.positionY + (lage ? lage.heightM / 2 : 1))) ** 2 + (placement.positionZ - f.positionZ) ** 2
      if (d < bestD) { bestD = d; best = f }
    }
    return best
  }
  const feld = placement.type === 'stair' ? (placement.fieldId ? model.fields.find((f) => f.id === placement.fieldId) : naechstes()) : undefined
  const feldLage = feld ? (model.levels.find((l) => l.index === feld.levelIndex && l.id === `level-${feld.side}-${feld.levelIndex}`) ?? model.levels.find((l) => l.index === feld.levelIndex)) : undefined
  if (feld && feldLage) {
    // Dieselbe Außentreppe wie die automatische: vor dem Gerüst, vom Boden (unterste Lage der Reihe) bis oben, mit Podesten
    // und Durchgängen im Geländer – auf jeder Seite, auch an Umriss-Kanten und am Hang.
    model.components3D = aussentreppeInReihe(model, feld, newPlacement.id)
  } else if (component) {
    model.components3D.push(component)
  }

  if (placement.type === 'anchor') {
    model.anchors.push({
      id: newPlacement.id,
      positionX: placement.positionX,
      positionY: placement.positionY,
      positionZ: placement.positionZ,
      side: placement.side,
      type: 'fassadenanker',
    })
  }

  return model
}

/** Katalogart eines von der Feld-Erzeugung gelieferten Teils (nach ID-Muster) oder undefined (z. B. Bordbrett, Ausgleich). */
export function feldBauteilArtVonId(id: string): FeldBauteilArt | undefined {
  return FELDBAUTEIL_ARTEN.find((a) => FELDBAUTEIL_MUSTER[a].muster.test(id))
}

/** Teile einer Katalogart in einem Feld: aus der Feld-Erzeugung (Hilfsmodell mit nur diesem Feld), umbenannt auf die ID der Platzierung. */
export function feldBauteile(model: CADModel, field: ScaffoldField, art: FeldBauteilArt, id: string, klick: [number, number, number]): ScaffoldComponent3D[] {
  const lage = model.levels.find((l) => l.index === field.levelIndex && l.id === `level-${field.side}-${field.levelIndex}`) ?? model.levels.find((l) => l.index === field.levelIndex)
  if (!lage) return []
  const hilfs: CADModel = {
    ...model,
    fields: [field],
    levels: [{ ...lage, fields: [field] }],
    components3D: [],
    anchors: [],
    warnings: [],
    building: { ...model.building, geruestOptionen: { ...model.building.geruestOptionen, treppe: false, tuerenFreihalten: false } },
  }
  const def = FELDBAUTEIL_MUSTER[art]
  let teile = generateScaffoldComponents(hilfs).filter((c) => def.muster.test(c.id) && c.fieldId === field.id)
  if (def.einzeln && teile.length > 1) {
    const d = (c: ScaffoldComponent3D) => (c.position[0] - klick[0]) ** 2 + (c.position[1] - klick[1]) ** 2 + (c.position[2] - klick[2]) ** 2
    teile = [teile.reduce((b, c) => (d(c) < d(b) ? c : b), teile[0])]
  }
  return teile.map((c, i) => ({ ...c, id: i === 0 ? id : `${id}-${i}` }))
}

/** Reihe von Feldern übereinander an der Stelle des Feldes (je Lage das nächste Feld auf derselben Seite/Kante, höchstens eine halbe Feldlänge versetzt),
 *  von unten nach oben. Felder übereinander sind bei Hang, Umriss und geteilten Feldern nicht immer exakt gleich lang. */
export function feldReihe(model: Pick<CADModel, 'fields'>, feld: ScaffoldField): ScaffoldField[] {
  const abstand = (f: ScaffoldField) => Math.hypot(f.positionX - feld.positionX, f.positionZ - feld.positionZ)
  const jeLage = new Map<number, ScaffoldField>()
  for (const f of model.fields.filter((g) => g.side === feld.side && g.kante === feld.kante)) {
    if (abstand(f) > Math.max(0.3, Math.min(f.lengthM, feld.lengthM) * 0.5)) continue
    const bisher = jeLage.get(f.levelIndex)
    if (!bisher || abstand(f) < abstand(bisher)) jeLage.set(f.levelIndex, f)
  }
  jeLage.set(feld.levelIndex, feld)
  return [...jeLage.values()].sort((a, b) => a.levelIndex - b.levelIndex)
}

/**
 * Außentreppe von Hand gesetzt: wird mit derselben Erzeugung gebaut wie die automatische Treppe (vor dem Gerüst, vom Boden bis zur
 * obersten Lage der Reihe, Podeste, Durchgänge im Geländer). Gibt die neue Bauteilliste zurück. IDs: Lauf = `${id}`, übrige Teile `${id}-stair-…`;
 * die Geländer der Reihe werden durch die Fassung mit Durchgang ersetzt (beim Entfernen der Treppe wird das Modell neu aufgebaut).
 */
export function aussentreppeInReihe(model: CADModel, field: ScaffoldField, id: string): ScaffoldComponent3D[] {
  const reihe = feldReihe(model, field)
  const hilfs: CADModel = {
    ...model,
    components3D: [],
    anchors: [],
    warnings: [],
    building: { ...model.building, geruestOptionen: { ...model.building.geruestOptionen, treppe: true, treppeFeldId: reihe[0].id } },
  }
  const erzeugt = generateScaffoldComponents(hilfs)
  const reihenIds = new Set(reihe.map((f) => f.id))
  const treppenTeile = erzeugt.filter((c) => c.id.startsWith('stair-')).map((c) => ({ ...c, assemblyId: id, id: c.id === 'stair-frame-0' ? id : `${id}-${c.id}`, ...(c.id === 'stair-frame-0' ? { name: 'Treppenlauf (manuell)' } : {}) }))
  const gelaender = (c: ScaffoldComponent3D) => c.type === 'railing' && !!c.fieldId && reihenIds.has(c.fieldId)
  return [...model.components3D.filter((c) => !gelaender(c)), ...erzeugt.filter(gelaender), ...treppenTeile]
}

/**
 * Ein Treppenlauf (Zickzack, eine Lage) im angegebenen Feld – gleiche Bauweise
 * wie die automatisch erzeugten Treppentürme, aber an beliebiger Seite.
 * Die Teile werden im Vorne-System erzeugt und auf die Seite des Feldes gedreht.
 * IDs: `${id}` (Lauf inkl. Wangen und Geländer), `${id}-step-N` (Stufen).
 */
export function treppenlaufInFeld(model: CADModel, field: ScaffoldField, level: ScaffoldLevel, id: string): ScaffoldComponent3D[] {
  const rahmen = feldRahmen(field, model.building)
  const [px, pz] = rahmen.toLocal(field.positionX, field.positionZ)
  const stairL = Math.max(1.0, field.lengthM - 0.25)
  const stairW = Math.max(0.4, field.widthM * 0.8)
  const stairZ = pz + field.widthM / 2 - 0.02
  const startDir: 1 | -1 = field.levelIndex % 2 === 0 ? 1 : -1
  const h = level.heightM
  const out: ScaffoldComponent3D[] = []
  out.push({ id, type: 'stair', articleNumber: 'SP-001', name: 'Treppenlauf (manuell)', position: [px, level.bottomY + h / 2, stairZ], rotation: [0, 0, 0], scale: [stairL, h, stairW], color: '#84cc16', levelId: level.id, flights: 1, flightStartDir: startDir })
  const perFlight = Math.max(1, Math.round(h / 0.25))
  const tread = (stairL - 0.2) / perFlight
  const x0 = startDir > 0 ? px - stairL / 2 + 0.1 : px + stairL / 2 - 0.1
  for (let k = 0; k < perFlight; k++) {
    const stepY = level.bottomY + (k + 1) * (h / perFlight) - 0.04
    out.push({ id: `${id}-step-${k}`, type: 'deck', articleNumber: 'ST-001', name: 'Treppenstufe', position: [x0 + startDir * (k + 0.5) * tread, stepY, stairZ], rotation: [0, 0, 0], scale: [tread * 0.92, 0.04, stairW - 0.08], color: '#a0a0a0', levelId: level.id })
  }
  // Geländer: Wangen, Handläufe (1,0 m über der Stufenoberkante), Knieleisten und Pfosten
  // gehören zur Läufe-Geometrie des Bauteils 'Treppenlauf' (SP-001) – keine eigenen Rohre mehr,
  // sonst wären sie doppelt gezeichnet (ANNAHME: Geländer ist im Treppenlauf enthalten).
  out.forEach((c) => { c.assemblyId = id; bauteilInWelt(c, rahmen) })
  return out
}

export function removeManualPlacement(model: CADModel, id: string): CADModel {
  model.components3D = model.components3D.filter(c => c.id !== id && !c.id.startsWith(`manual-${id}`))
  model.anchors = model.anchors.filter(a => a.id !== id)
  return model
}

function placementToComponent(placement: ManualPlacement, model: CADModel): ScaffoldComponent3D | null {
  const comp = placementToComponentBase(placement, model)
  if (comp && placement.rotationY) {
    comp.rotation = [comp.rotation[0], comp.rotation[1] + placement.rotationY, comp.rotation[2]]
  }
  return comp
}

function placementToComponentBase(placement: ManualPlacement, model: CADModel): ScaffoldComponent3D | null {
  const { type, positionX, positionY, positionZ, side } = placement

  switch (type) {
    case 'anchor':
      return {
        id: placement.id,
        type: 'anchor',
        articleNumber: 'AN-001',
        name: 'Fassadenanker (manuell)',
        position: [positionX, positionY, positionZ],
        rotation: [0, 0, 0],
        scale: [0.08, 0.08, 0.3],
        color: '#10b981',
      }
    case 'console':
      return {
        id: placement.id,
        type: 'console',
        articleNumber: 'KO-001',
        name: `Konsole ${(placement.laengeM ?? 0.73).toLocaleString('de-DE', { maximumFractionDigits: 2 })}m (manuell)`,
        position: [positionX, positionY, positionZ],
        rotation: [0, 0, 0],
        scale: [placement.laengeM ?? 0.73, 0.04, 0.3],
        color: '#f43f5e',
      }
    case 'stair':
      return {
        id: placement.id,
        type: 'stair',
        articleNumber: 'SP-001',
        name: 'Spindeltreppe (manuell)',
        position: [positionX, positionY, positionZ],
        rotation: [0, 0, 0],
        scale: [0.8, 2.0, 0.8],
        color: '#84cc16',
      }
    case 'net':
      return {
        id: placement.id,
        type: 'net',
        articleNumber: 'FN-001',
        name: 'Fangnetz (manuell)',
        position: [positionX, positionY, positionZ],
        rotation: [0, 0, 0],
        scale: [2.07, 1.5, 0.01],
        color: '#06b6d4',
      }
    case 'board':
      return {
        id: placement.id,
        type: 'board',
        articleNumber: 'BB-001',
        name: 'Bordbrett (manuell)',
        position: [positionX, positionY, positionZ],
        rotation: [0, 0, 0],
        scale: [2.07, 0.19, 0.02],
        color: '#d97706',
      }
    case 'protection_roof':
      return {
        id: placement.id,
        type: 'protection_roof',
        articleNumber: 'SD-001',
        name: 'Schutzdach (manuell)',
        position: [positionX, positionY, positionZ],
        rotation: [-0.3, 0, 0],
        scale: [6, 0.1, 2],
        color: '#f97316',
      }
    case 'ladder': {
      // Schematische Anlegeleiter (ANNAHME: keine Herstellermaße): 0,40 m breit,
      // 0,08 m tief, Höhe = Höhe der gewählten Lage (sonst 2,0 m), steht außen an der Seite.
      const lage = model.levels.find((l) => l.index === placement.levelIndex)
      const h = lage && lage.heightM > 0 ? lage.heightM : 2.0
      return {
        id: placement.id,
        type: 'ladder',
        articleNumber: LEITER_ARTIKELNUMMER,
        name: 'Leiter (schematisch)',
        position: [positionX, positionY, positionZ],
        rotation: [0, side === 'left' || side === 'right' ? Math.PI / 2 : 0, 0],
        scale: [0.4, h, 0.08],
        color: '#b9c0c7',
      }
    }
    case 'load_plate':
      return {
        id: placement.id,
        type: 'load_plate',
        articleNumber: 'LV-001',
        name: 'Lastverteilplatte (manuell)',
        position: [positionX, positionY, positionZ],
        rotation: [0, 0, 0],
        scale: [0.3, 0.04, 0.3],
        color: '#78716c',
      }
    default:
      return null
  }
}

// --- KOLLISIONSERKENNUNG (ERWEITERT) ---
export interface CollisionResult {
  hasCollision: boolean
  collisions: {
    componentA: string
    componentB: string
    type: 'component-component' | 'component-building' | 'component-ground'
    distance: number
  }[]
}

export function detectCollisions(model: CADModel): CollisionResult {
  const collisions: CollisionResult['collisions'] = []
  const comps = model.components3D

  // Bauteil-Bauteil Kollisionen
  for (let i = 0; i < comps.length; i++) {
    for (let j = i + 1; j < comps.length; j++) {
      const a = comps[i]
      const b = comps[j]
      const dist = Math.sqrt(
        Math.pow(a.position[0] - b.position[0], 2) +
        Math.pow(a.position[1] - b.position[1], 2) +
        Math.pow(a.position[2] - b.position[2], 2)
      )
      const minDist = 0.1 // 10cm Mindestabstand
      if (dist < minDist && a.id !== b.id) {
        collisions.push({
          componentA: a.id,
          componentB: b.id,
          type: 'component-component',
          distance: dist,
        })
      }
    }
  }

  // Bauteil-Gebäude Kollisionen
  // FIX (Marktvergleich-Lücke 2): Bei mehrteiligen Gebäuden (unterschiedliche
  // Höhen/Ecken, siehe berechneGebaeudeSegmente) hätte die alte Prüfung mit
  // EINEM globalen Rechteck (building.lengthM/heightM/widthM) bei Ecken
  // falsche Ergebnisse geliefert – ein Bauteil im Anbau-Abschnitt läge
  // rechnerisch oft außerhalb des globalen Rechtecks (unentdeckte Kollision)
  // oder umgekehrt fälschlich "im Gebäude" (falscher Alarm). Jetzt wird
  // pro Bauteil der tatsächlich zuständige Abschnitt herangezogen.
  const building = model.building
  const segmente = building.sections && building.sections.length >= 2
    ? berechneGebaeudeSegmente(building.sections)
    : null

  comps.forEach((comp) => {
    const bx = comp.position[0]
    const by = comp.position[1]
    const bz = comp.position[2]
    let istInnerhalb = false

    if (segmente) {
      // Bauteil in das lokale Koordinatensystem JEDES Abschnitts drehen und
      // dort mit dessen eigener Länge/Höhe prüfen (der Gerüst-Tiefen-Puffer
      // von 0.5 m bleibt gleich wie bei der einteiligen Prüfung).
      for (const seg of segmente) {
        // Empirisch mit bekannten Punkten geprüft (Mittelpunkt → 0,0;
        // Segment-Ende → Länge/2,0): lokalX/Z korrekt mit rotationYRad direkt,
        // keine weitere Vorzeichenumkehr nötig.
        const relX = bx - seg.mitteX
        const relZ = bz - seg.mitteZ
        const w = seg.rotationYRad
        const lokalX = relX * Math.cos(w) - relZ * Math.sin(w)
        const lokalZ = relX * Math.sin(w) + relZ * Math.cos(w)
        const insideX = lokalX >= -seg.laengeM / 2 && lokalX <= seg.laengeM / 2
        const insideY = by >= 0 && by <= seg.hoeheM
        const insideZ = lokalZ >= -(building.widthM || 6) / 2 - 0.5 && lokalZ <= (building.widthM || 6) / 2 + 0.5
        if (insideX && insideY && insideZ) { istInnerhalb = true; break }
      }
    } else {
      const insideX = bx >= -building.lengthM / 2 && bx <= building.lengthM / 2
      const insideY = by >= 0 && by <= building.heightM
      const insideZ = bz >= -building.widthM / 2 - 0.5 && bz <= building.widthM / 2 + 0.5
      istInnerhalb = insideX && insideY && insideZ
    }

    if (istInnerhalb && comp.type !== 'anchor') {
      collisions.push({
        componentA: comp.id,
        componentB: 'building',
        type: 'component-building',
        distance: 0,
      })
    }
  })

  return {
    hasCollision: collisions.length > 0,
    collisions,
  }
}

// --- STATISCHE PRÜFUNG (vereinfacht) ---
export interface StaticCheckResult {
  passed: boolean
  checks: {
    name: string
    passed: boolean
    message: string
    severity: 'error' | 'warning'
  }[]
}

export function performStaticChecks(model: CADModel): StaticCheckResult {
  const checks: StaticCheckResult['checks'] = []

  // 1. Standfestigkeit: Fußplatten pro Feld
  const footplates = model.components3D.filter(c => c.type === 'footplate').length
  const fields = model.fieldCount
  const levels = model.levelCount
  const expectedFeet = fields * 2 * levels
  checks.push({
    name: 'Standfestigkeit',
    passed: footplates >= fields * 2,
    message: footplates >= fields * 2
      ? `✅ ${footplates} Fußplatten für ${fields} Felder ausreichend`
      : `⚠️ Zu wenig Fußplatten: ${footplates} von mindestens ${fields * 2} erforderlich`,
    severity: footplates >= fields * 2 ? 'warning' : 'error',
  })

  // 2. Verankerung bei Höhe > 6m
  const anchors = model.anchors.length
  const needsAnchors = model.building.heightM > 6
  checks.push({
    name: 'Verankerung',
    passed: !needsAnchors || anchors > 0,
    message: !needsAnchors
      ? `✅ Keine Verankerung nötig bei ${model.building.heightM}m`
      : anchors > 0
        ? `✅ ${anchors} Verankerungen bei ${model.building.heightM}m Höhe`
        : `❌ Verankerung erforderlich ab 6m Höhe (Gebäude: ${model.building.heightM}m)`,
    severity: !needsAnchors || anchors > 0 ? 'warning' : 'error',
  })

  // 3. Diagonalen-Anteil
  const diagonals = model.components3D.filter(c => c.type === 'diagonal').length
  const frames = model.components3D.filter(c => c.type === 'frame').length / 2
  const diagonalRatio = frames > 0 ? diagonals / frames : 0
  checks.push({
    name: 'Aussteifung',
    passed: diagonalRatio >= 0.3,
    message: diagonalRatio >= 0.3
      ? `✅ Ausreichend Diagonalen (${(diagonalRatio * 100).toFixed(0)}%)`
      : `⚠️ Zu wenig Diagonalen (${(diagonalRatio * 100).toFixed(0)}%), mindestens 30% empfohlen`,
    severity: 'warning',
  })

  // 4. Geländer-Vollständigkeit
  const decks = model.components3D.filter(c => c.type === 'deck').length
  const railings = model.components3D.filter(c => c.type === 'railing').length
  checks.push({
    name: 'Absturzsicherung',
    passed: railings >= decks,
    message: railings >= decks
      ? `✅ Geländer vollständig (${railings}/${decks})`
      : `❌ Fehlende Geländer: ${railings}/${decks} Arbeitsbühnen abgedeckt`,
    severity: railings >= decks ? 'warning' : 'error',
  })

  // 5. Feldüberschreitung
  const maxFieldLen = Math.max(...model.fields.map(f => f.lengthM))
  checks.push({
    name: 'Feldlänge',
    passed: maxFieldLen <= 3.07,
    message: maxFieldLen <= 3.07
      ? `✅ Maximale Feldlänge ${maxFieldLen.toFixed(2)}m im zulässigen Bereich`
      : `❌ Feldlänge ${maxFieldLen.toFixed(2)}m überschreitet 3.07m`,
    severity: 'error',
  })

  return {
    passed: checks.every(c => c.passed || c.severity === 'warning'),
    checks,
  }
}

// ============================================================
// CAD v4 – Gebäudemerkmale (Fenster/Türen/Balkone), Hindernis-
// Kollisionen und Logistik (Phase 29)
// ============================================================
//
// Bisher existierten windowCount/doorCount/balconyCount nur als
// Eingabefelder ohne jede Wirkung im Modell. Jetzt werden daraus
// tatsächlich platzierte Gebäudemerkmale je Fassadenseite.

export type BuildingFeatureType = 'window' | 'door' | 'balcony'

export interface BuildingFeature3D {
  id: string
  type: BuildingFeatureType
  side: 'front' | 'back' | 'left' | 'right'
  // Position relativ zur Fassadenmitte (x entlang der Fassade, y = Höhe)
  offsetAlongM: number
  bottomY: number
  widthM: number
  heightM: number
  depthM: number   // Balkon-Auskragung, sonst 0
  floorIndex: number
  // nur Balkone mit fester Position: wie das Gerüst davor geplant ist
  modus?: 'durchlaufend' | 'ausgespart'
  // Umriss-Modus: Lage direkt an der Wand (Szenen-Koordinaten) und Drehwinkel der Kante
  umriss?: { kante: number; weltX: number; weltZ: number; yaw: number }
}

// Fenster und Türen aus dem Plan im Umriss-Modus: jede Öffnung an die nächste Umrisskante legen (höchstens PLAN_OEFFNUNG_MAX_ABSTAND_M entfernt).
const PLAN_OEFFNUNG_MAX_ABSTAND_M = 0.6
export function merkmaleAusPlanOeffnungen(
  building: BuildingParams,
  kanten: ReturnType<typeof umrissKanten>,
  floors: number,
  floorHeights: number[],
  floorBottom: (i: number) => number,
): BuildingFeature3D[] {
  const po = building.planOeffnungen
  if (!po?.length || !building.umriss) return []
  const roh = normalisiereUmriss(building.umriss)
  const zentr = zentriereUmriss(roh)
  const vx = zentr[0].x - roh[0].x, vz = zentr[0].z - roh[0].z
  const out: BuildingFeature3D[] = []
  po.forEach((o, i) => {
    const px = o.x + vx, pz = o.z + vz
    let best: { k: (typeof kanten)[number]; d: number; t: number } | null = null
    for (const k of kanten) {
      const dx = k.bis.x - k.von.x, dz = k.bis.z - k.von.z, l2 = dx * dx + dz * dz
      if (l2 < 1e-9) continue
      const t = Math.max(0, Math.min(1, ((px - k.von.x) * dx + (pz - k.von.z) * dz) / l2))
      const d = Math.hypot(px - (k.von.x + t * dx), pz - (k.von.z + t * dz))
      if (!best || d < best.d) best = { k, d, t }
    }
    if (!best || best.d > PLAN_OEFFNUNG_MAX_ABSTAND_M) return
    const k = best.k
    const f = Math.min(Math.max(0, Math.round(o.ebene)), floors - 1)
    const offset = (best.t - 0.5) * k.laengeM
    const weltX = k.von.x + best.t * (k.bis.x - k.von.x), weltZ = k.von.z + best.t * (k.bis.z - k.von.z)
    const istTuer = o.typ === 'tuer'
    const bruestung = o.bruestungM ?? 0.9
    const hoehe = istTuer ? 2.1 : Math.max(0.6, Math.min(2.2, o.sturzM !== undefined && o.sturzM > bruestung ? o.sturzM - bruestung : 1.3))
    out.push({
      id: `${istTuer ? 'door' : 'win'}-plan-${i}`, type: istTuer ? 'door' : 'window', side: 'front', offsetAlongM: offset,
      bottomY: floorBottom(f) + (istTuer ? 0 : bruestung), widthM: Math.min(o.breiteM, k.laengeM - 0.2), heightM: Math.min(hoehe, floorHeights[f] - 0.3),
      depthM: 0, floorIndex: f,
      umriss: { kante: k.index, weltX, weltZ, yaw: k.yaw },
    })
  })
  return out
}

// Fenster und Türen für ein Gebäude mit Umriss: verteilt nach Kantenlänge.
function generiereUmrissMerkmale(building: BuildingParams): BuildingFeature3D[] {
  const roh = building.umriss!
  if (pruefeUmriss(roh).length > 0) return []
  const kanten = umrissKanten(zentriereUmriss(normalisiereUmriss(roh)))
  const nutzbar = kanten.filter((k) => k.laengeM >= 1.5)
  const gesamt = nutzbar.reduce((s, k) => s + k.laengeM, 0)
  if (gesamt <= 0) return []
  const floors = Math.max(1, building.floors || 1)
  const floorHeights = building.floorHeightsM?.length === floors
    ? building.floorHeightsM
    : Array(floors).fill(building.heightM / floors)
  const floorBottom = (i: number) => floorHeights.slice(0, i).reduce((s, h) => s + h, 0)
  const out: BuildingFeature3D[] = []
  const planMerkmale = merkmaleAusPlanOeffnungen(building, kanten, floors, floorHeights, floorBottom)
  if (planMerkmale.length) return planMerkmale
  const platziere = (k: typeof kanten[number], offset: number) => ({
    kante: k.index,
    weltX: (k.von.x + k.bis.x) / 2 + k.u[0] * offset,
    weltZ: (k.von.z + k.bis.z) / 2 + k.u[1] * offset,
    yaw: k.yaw,
  })

  // Fenster: je Geschoss anteilig zur Kantenlänge
  const fensterJeGeschoss = Math.max(0, (building.windowCount || 0) / floors)
  // Wände enden an der Traufe, wenn darüber ein geneigtes Dach sitzt: kein Fenster darüber oder im Dachbereich
  const wandOberkanteM = building.roofForm === 'pultdach' && building.eavesHeightM > 0 && building.eavesHeightM < building.heightM - 0.3 ? building.eavesHeightM : building.heightM
  for (const k of nutzbar) {
    const anzahl = Math.round(fensterJeGeschoss * k.laengeM / gesamt)
    if (anzahl === 0) continue
    const abstand = k.laengeM / (anzahl + 1)
    for (let f = 0; f < floors; f++) {
      if (floorBottom(f) + 0.9 + Math.min(1.4, floorHeights[f] * 0.5) > wandOberkanteM - 0.15) continue
      for (let w = 0; w < anzahl; w++) {
        const offset = -k.laengeM / 2 + abstand * (w + 1)
        out.push({
          id: `win-k${k.index}-${f}-${w}`, type: 'window', side: 'front', offsetAlongM: offset,
          bottomY: floorBottom(f) + 0.9, widthM: Math.min(1.2, abstand * 0.6), heightM: Math.min(1.4, floorHeights[f] * 0.5),
          depthM: 0, floorIndex: f, umriss: platziere(k, offset),
        })
      }
    }
  }

  // Türen: Erdgeschoss, längste Kanten zuerst, reihum
  const nachLaenge = nutzbar.slice().sort((a, b) => b.laengeM - a.laengeM)
  const tuerenJeKante = new Map<number, number>()
  for (let d = 0; d < (building.doorCount || 0); d++) {
    const k = nachLaenge[d % nachLaenge.length]
    tuerenJeKante.set(k.index, (tuerenJeKante.get(k.index) || 0) + 1)
  }
  let nr = 0
  for (const k of nachLaenge) {
    const anzahl = tuerenJeKante.get(k.index) || 0
    const abstand = k.laengeM / (anzahl + 1)
    for (let i = 0; i < anzahl; i++) {
      const offset = -k.laengeM / 2 + abstand * (i + 1) + abstand / 4
      out.push({
        id: `door-${nr++}`, type: 'door', side: 'front', offsetAlongM: offset,
        bottomY: 0, widthM: 1.0, heightM: 2.1, depthM: 0, floorIndex: 0, umriss: platziere(k, offset),
      })
    }
  }
  return out
}

// Verteilt Fenster/Türen/Balkone gleichmäßig auf Geschosse und Fassaden.
// Türen nur im Erdgeschoss, Balkone nur in Obergeschossen.
export function generateBuildingFeatures(building: BuildingParams): BuildingFeature3D[] {
  // Umriss-Modus: Fenster und Türen je Kante (Balkone noch nicht)
  if (building.umriss && building.umriss.length >= 3) return generiereUmrissMerkmale(building)
  const features: BuildingFeature3D[] = []
  const sides: BuildingFeature3D['side'][] = building.sides?.length ? building.sides : ['front']
  const floors = Math.max(1, building.floors || 1)
  const floorHeights = building.floorHeightsM?.length === floors
    ? building.floorHeightsM
    : Array(floors).fill(building.heightM / floors)

  const floorBottom = (i: number) => floorHeights.slice(0, i).reduce((s, h) => s + h, 0)
  const facadeLength = (side: string) => (side === 'front' || side === 'back') ? building.lengthM : building.widthM

  // Fenster: gleichmäßig über alle Seiten und Geschosse verteilt
  const festeFenster = building.fensterFest && building.fensterFest.length > 0 ? building.fensterFest : null
  if (festeFenster) {
    for (const w of festeFenster) {
      features.push({ id: `win-${w.id}`, type: 'window', side: w.side, offsetAlongM: w.offsetAlongM, bottomY: w.bottomY, widthM: w.widthM, heightM: w.heightM, depthM: 0, floorIndex: w.floorIndex })
    }
  }
  const windowsPerSideFloor = festeFenster ? 0 : Math.max(0, Math.round((building.windowCount || 0) / (sides.length * floors)))
  sides.forEach((side) => {
    const len = facadeLength(side)
    for (let f = 0; f < floors; f++) {
      const count = windowsPerSideFloor
      if (count === 0) continue
      const spacing = len / (count + 1)
      for (let w = 0; w < count; w++) {
        features.push({
          id: `win-${side}-${f}-${w}`, type: 'window', side,
          offsetAlongM: -len / 2 + spacing * (w + 1),
          bottomY: floorBottom(f) + 0.9, widthM: Math.min(1.2, spacing * 0.6), heightM: Math.min(1.4, floorHeights[f] * 0.5),
          depthM: 0, floorIndex: f,
        })
      }
    }
  })

  // Türen mit fester Lage (CAD-Eingabe): ersetzen die gleichmäßig verteilten Türen
  if (building.tueren && building.tueren.length > 0) {
    for (const t of building.tueren) {
      features.push({ id: `door-${t.id}`, type: 'door', side: t.side, offsetAlongM: t.offsetAlongM, bottomY: 0, widthM: t.widthM, heightM: t.heightM, depthM: 0, floorIndex: 0 })
    }
  }
  // Türen: nur Erdgeschoss, vorne bevorzugt
  const doorSides = sides.includes('front') ? ['front', ...sides.filter(s => s !== 'front')] : sides
  const autoTueren = building.tueren && building.tueren.length > 0 ? 0 : (building.doorCount || 0)
  for (let d = 0; d < autoTueren; d++) {
    const side = doorSides[d % doorSides.length] as BuildingFeature3D['side']
    const len = facadeLength(side)
    const perSide = Math.ceil(autoTueren / doorSides.length)
    const idx = Math.floor(d / doorSides.length)
    const spacing = len / (perSide + 1)
    features.push({
      id: `door-${d}`, type: 'door', side,
      offsetAlongM: -len / 2 + spacing * (idx + 1) + (spacing / 4), // leicht versetzt zu Fenstern
      bottomY: 0, widthM: 1.0, heightM: 2.1, depthM: 0, floorIndex: 0,
    })
  }

  // Balkone mit fester Position (CAD-Eingabe oder Übernahme aus dem Aufmaß)
  if (building.balconies && building.balconies.length > 0) {
    for (const bk of building.balconies) {
      const geschosse = bk.alleLagen
        ? (floors > 1 ? Array.from({ length: floors - 1 }, (_, i) => i + 1) : [0])
        : [Math.min(Math.max(bk.floorIndex, 0), floors - 1)]
      for (const f of geschosse) {
        features.push({
          id: `balcony-${bk.id}-${f}`, type: 'balcony', side: bk.side,
          offsetAlongM: bk.offsetAlongM, bottomY: floorBottom(f), widthM: bk.widthM, heightM: 1.1, depthM: bk.depthM,
          floorIndex: f, modus: bk.modus,
        })
      }
    }
    return features
  }

  // Balkone: Obergeschosse, auskragend (relevant für Gerüst-Kollision!)
  for (let b = 0; b < (building.balconyCount || 0); b++) {
    const side = sides[b % sides.length] as BuildingFeature3D['side']
    const f = floors > 1 ? 1 + (b % (floors - 1)) : 0
    const len = facadeLength(side)
    features.push({
      id: `balcony-${b}`, type: 'balcony', side,
      offsetAlongM: -len / 2 + len * ((b % 3) + 1) / 4,
      bottomY: floorBottom(f), widthM: Math.min(3.0, len * 0.35), heightM: 1.1, depthM: 1.2, floorIndex: f,
    })
  }

  return features
}

// Hindernis-Kollisionen: Balkone/Erker ragen in den Gerüstbereich →
// regelkonforme Vorschläge (Konsolen, Überbrückungsträger).
export function detectFeatureCollisions(model: CADModel, features: BuildingFeature3D[]): CADWarning[] {
  const warnings: CADWarning[] = []
  const scaffoldDepth = model.system?.rahmenBreitenM?.[0] || 0.73
  features.filter(f => f.type === 'balcony').forEach((b) => {
    if (b.modus === 'ausgespart') return // dort steht kein Gerüstfeld
    if (b.depthM >= scaffoldDepth * 0.5) {
      warnings.push({
        type: 'warning', code: 'BALKON_KOLLISION',
        message: b.modus === 'durchlaufend'
          ? `Balkon (${b.side}, ${b.floorIndex + 1}. OG) ragt ${b.depthM.toFixed(1)} m in den Gerüstbereich – Konsolen sind eingeplant (Näherung, bitte mit der Aufbauanleitung prüfen).`
          : `Balkon (${b.side}, ${b.floorIndex + 1}. OG) ragt ${b.depthM.toFixed(1)} m in den Gerüstbereich – Vorschlag: Konsolen/Auskragung oder Überbrückungsträger im betroffenen Feld einplanen.`,
      })
    }
  })
  if (model.building.overhangM > 0.3) {
    warnings.push({ type: 'info', code: 'DACHUEBERSTAND', message: `Dachüberstand ${model.building.overhangM} m – Konsolen an der obersten Lage erforderlich.` })
  }
  return warnings
}

// Logistik: Gewicht, Transportvolumen, LKW-Bedarf, Auf-/Abbauzeit.
// Annahmen sind bewusst konservativ und hier zentral änderbar – KEINE
// herstellerspezifischen Angaben, sondern Richtwerte für die Angebotsphase.
export interface LogistikDaten {
  /** Modellstand (`modellHash`), aus dem die Stunden berechnet wurden */
  modellHash: string
  gesamtgewichtKg: number
  transportvolumenM3: number
  lkwFahrten: number            // ohne Fahrzeugwahl: 7,5-t-LKW (Nutzlast ~3,5 t)
  /** Nutzlast, mit der gerechnet wurde, und das gewählte Fahrzeug (fehlt bei der festen Annahme) */
  nutzlastKg: number
  fahrzeugName?: string
  aufbauStunden: number
  abbauStunden: number
  annahmen: string[]
}

export function calculateLogistics(
  model: CADModel,
  materials: MaterialItem[],
  hoursPerSqm: number = 2.0,
  fahrzeug?: { name: string; nutzlastKg: number } | null,
): LogistikDaten {
  const gesamtgewichtKg = materials.reduce((s, m) => s + m.weightKg * m.quantity, 0)
  // Richtwert: Gerüstmaterial gebündelt ~ 250 kg/m³ (Stahl-Rahmengerüst, gemischt gestapelt)
  const transportvolumenM3 = gesamtgewichtKg / 250
  const nutzlastKg = fahrzeug && fahrzeug.nutzlastKg > 0 ? fahrzeug.nutzlastKg : 3500
  const lkwFahrten = Math.max(1, Math.ceil(gesamtgewichtKg / nutzlastKg))
  // Stunden folgen dem gebauten Gerüst (bis Oberkante der obersten Lage), nicht der Gebäudehöhe
  const aufbauStunden = Math.ceil((model.gebauteFlaecheM2 ?? model.totalAreaM2) * hoursPerSqm)
  // Abbau typischerweise ~60 % der Aufbauzeit
  const abbauStunden = Math.ceil(aufbauStunden * 0.6)
  return {
    modellHash: modellHash(model),
    gesamtgewichtKg: Math.round(gesamtgewichtKg),
    transportvolumenM3: Math.round(transportvolumenM3 * 10) / 10,
    lkwFahrten,
    nutzlastKg,
    ...(fahrzeug && fahrzeug.nutzlastKg > 0 ? { fahrzeugName: fahrzeug.name } : {}),
    aufbauStunden,
    abbauStunden,
    annahmen: [
      'Transportvolumen: ~250 kg/m³ gestapeltes Stahl-Rahmengerüst',
      fahrzeug && fahrzeug.nutzlastKg > 0 ? `Fahrten: ${fahrzeug.name} mit ${Math.round(fahrzeug.nutzlastKg).toLocaleString('de-DE')} kg Nutzlast (Angabe aus der Datenpflege)` : 'LKW-Fahrten: 7,5-t-LKW mit ~3,5 t Nutzlast (feste Annahme)',
      `Aufbau: ${hoursPerSqm} h/m² (aus Kalkulations-Grundlagen), Abbau ~60 % davon`,
    ],
  }
}

// ============================================================
// Statik-Export-Schnittstelle (Marktvergleich-Lücke 4)
//
// Gibt der Statiker/dem Statikbüro reine Geometriedaten zur eigenen
// Weiterverarbeitung mit – NACH DEM VORBILD von Layhers "LayPLAN TO
// RSTAB" (Geometrie/Positionen), aber bewusst OHNE deren
// zulassungsgebundene Querschnitts-/Werkstoffdaten, die wir nicht
// besitzen und nicht erfinden dürfen. Enthält NIEMALS eine eigene
// Standsicherheitsaussage – das bleibt immer Aufgabe des Statikers.
// ============================================================

export interface StatikExport {
  hinweis: string
  erzeugtAm: string
  system: { hersteller: string; systemName: string; verwendeteRahmenbreiteM: number } | null
  gebaeude: {
    laengeM: number; breiteM: number; hoeheM: number
    abschnitte?: { bezeichnung?: string; laengeM: number; hoeheM: number; startM: [number, number]; endeM: [number, number] }[]
  }
  gesamtmasse: { laengeM: number; hoeheM: number; flaecheM2: number; feldanzahl: number; lagenanzahl: number }
  bauteile: { id: string; typ: string; positionM: [number, number, number] }[]
  anker: { id: string; positionM: [number, number, number] }[]
}

export function generateStatikExport(model: CADModel): StatikExport {
  const segmente = model.building.sections && model.building.sections.length >= 2
    ? berechneGebaeudeSegmente(model.building.sections)
    : null

  return {
    hinweis:
      'WICHTIG: Diese Datei enthält AUSSCHLIESSLICH Geometriedaten (Positionen, Abmessungen) ' +
      'der geplanten Gerüstkonstruktion. Sie enthält KEINE Trag-/Querschnittsdaten, keine ' +
      'Werkstoffkennwerte und KEINE Standsicherheitsaussage. Für den projektbezogenen ' +
      'statischen Einzelnachweis müssen die amtlichen Zulassungsdaten des angegebenen ' +
      'Gerüstsystems (Hersteller/Bezeichnung siehe unten) durch den Statiker ergänzt werden.',
    erzeugtAm: new Date().toISOString(),
    system: model.system
      ? { hersteller: model.system.hersteller, systemName: model.system.systemName, verwendeteRahmenbreiteM: model.system.rahmenBreitenM[0] }
      : null,
    gebaeude: {
      laengeM: model.building.lengthM, breiteM: model.building.widthM, hoeheM: model.building.heightM,
      abschnitte: segmente?.map((s) => ({
        bezeichnung: s.bezeichnung, laengeM: s.laengeM, hoeheM: s.hoeheM,
        startM: [Math.round(s.startX * 100) / 100, Math.round(s.startZ * 100) / 100],
        endeM: [Math.round(s.endX * 100) / 100, Math.round(s.endZ * 100) / 100],
      })),
    },
    gesamtmasse: {
      laengeM: model.totalLengthM, hoeheM: model.totalHeightM, flaecheM2: model.totalAreaM2,
      feldanzahl: model.fieldCount, lagenanzahl: model.levelCount,
    },
    bauteile: model.components3D.map((c) => ({
      id: c.id, typ: c.type,
      positionM: [Math.round(c.position[0] * 1000) / 1000, Math.round(c.position[1] * 1000) / 1000, Math.round(c.position[2] * 1000) / 1000],
    })),
    anker: model.anchors.map((a) => ({
      id: a.id,
      positionM: [Math.round(a.positionX * 1000) / 1000, Math.round(a.positionY * 1000) / 1000, Math.round(a.positionZ * 1000) / 1000],
    })),
  }
}
