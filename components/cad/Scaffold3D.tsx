'use client'

// Scaffold3D.tsx – v2.1 Performance-Fix (CTO-Approval)
//
// Fixes:
// 1. useFrame()-Killer entfernt → Matrizen nur einmalig beim Mount setzen
// 2. Farben nur bei Selection/Hover-Änderung aktualisieren
// 3. CameraController: useEffect statt useMemo (verhindert Kamera-Reset)
// 4. OrbitControls: makeDefault hinzugefügt
// 5. useCallback für Event-Handler (verhindert unnötige Re-Renders)
// 6. camera-Objekt mit useMemo stabilisiert (verhindert Canvas-Neuinitialisierung)
// 7. memo() für Scaffold3D und AllScaffoldComponents (verhindert Re-Render bei Parent-Changes)
// ============================================================

import { idsImRahmen, istEchterRahmen, imBildSichtbar, type SichtFilter } from '@/lib/cad/mehrfachauswahl'
import { baueInstanzIds, loeseInstanz, waehleTreffer, findeDoppelteIds, nurSichtbare, fangVersaetze, fangRadiusPx, ersterSichtbarerBauteilAbstand, type Treffer } from '@/lib/cad/auswahl'
import { isTube, instanzMatrix } from '@/lib/cad/instanz-matrix'
import { useMemo, useState, useRef, useEffect, useCallback, memo, createContext, useContext } from 'react'
import { Canvas, useThree, useFrame, events as erzeugeZeigerEvents, type ThreeEvent } from '@react-three/fiber'
import { FUSSPLATTE_AUFSTANDSVERSATZ_M, hangDaten, baueHangFlaeche } from '@/lib/cad/hang-geometrie'
import { hochachsenWinkelGrad } from '@/lib/cad/drehwinkel'
import { SETZ_HINWEIS } from '@/lib/cad/setz-werkzeug'
import { ZOOM_NAH_M, ZOOM_FERN_M, lodStufe } from '@/lib/cad/kamera-zoom'
import { OrbitControls, TransformControls, Grid, Text, AdaptiveDpr, AdaptiveEvents, ContactShadows, Edges, Html, Line } from '@react-three/drei'
import { lazy, Suspense } from 'react'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { aufnahmePixelVerhaeltnis, type BildAufnahme } from '@/lib/cad/ansicht-bild'
import { buehnenFarben, BUEHNE_HELL, GRUNDGRENZE_HALBE_BREITE_M, GEBAEUDE_FARBEN, BUEHNEN_LICHT, STUDIO_LICHT, type BuehnenFarben } from '@/lib/cad/buehne'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { nordVektor } from '@/lib/cad/ausrichtung'
import { treppenTeile } from '@/lib/cad/treppen-geometrie'
import { HAUBEN_PROFIL } from '@/lib/cad/haube'
import { CADModel, ScaffoldComponent3D, BuildingFeature3D, berechneGebaeudeSegmente, hatGeradeAbschnitte, gelaendeHoeheFn } from '@/lib/calculations/cad-engine'
import { CATALOG_ITEMS } from './ComponentCatalog'
import Umgebung3D from './Umgebung3D'
import { bauteilFarbe, type FarbModus } from '@/lib/cad/bauteil-farben'
import { sollEntfallen, istTurmKoerperKnoten } from '@/lib/cad/glb-teile'
import { baueStabwerk, STAB_FARBEN, type StabArt } from '@/lib/cad/stabwerk'
import { baueBacksteinMaterial, getGrasTex, getSchieferTex, PRAESENTATION_ROHR, PRAESENTATION_HINTERGRUND } from '@/lib/cad/praesentation-material'
import { kantenSchluessel } from '@/types/cad-layers'
import type { CADNote } from '@/types/cad-notes'
import { passendeArtikel, artikelLabel, katalogListeFuerSystem } from '@/lib/cad/katalog-zuordnung'
import { baueLochscheibe, baueFussspindel, baueUniRahmen, baueRiegel } from '@/lib/cad/mj-geometrie'
import type { CustomDimension } from '@/types/cad-dimensions'
import type { MessErgebnis } from '@/lib/cad/messen'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { verkleinereTexturen } from '@/lib/cad/textur-verkleinern'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import type { Aussehen } from '@/lib/cad/modell-aussehen'
import { ports as anschlussPunkte } from '@/lib/cad/anschluesse'

/** Transformationsgriff für das ausgewählte Bauteil (Achsen-Pfeile bzw. Drehring); `einrasten`: Raster 5 cm / 15° */
export interface BauteilGriffProps { modus: 'verschieben' | 'drehen'; einrasten: boolean; /** Anschlusspunkte des Bauteils und seiner Nachbarn als Marker zeigen */ anschlussMarker?: boolean; onAendern: (id: string, position: [number, number, number], drehGrad: number) => void }

interface Props {
  model: CADModel
  /** Griff am ausgewählten Bauteil (Verschieben/Höhe/Drehen); ohne Angabe wie bisher */
  griff?: BauteilGriffProps
  features?: BuildingFeature3D[]
  showBuilding: boolean
  showScaffold: boolean
  showDimensions: boolean
  selectedComponent: string | null
  /** `shift` = Shift+Klick (zur Mehrfachauswahl hinzufügen / herausnehmen) */
  onSelectComponent: (id: string | null, shift?: boolean) => void
  /** Rechtsklick auf ein Bauteil (Bildschirmposition für das Kontextmenü) */
  onKontextmenue?: (id: string, x: number, y: number) => void
  /** Mehrfachauswahl (Shift+Klick, Auswahlrahmen): diese Bauteile sind blau markiert */
  mehrfachAuswahl?: ReadonlySet<string>
  /** Ids gesperrter Bauteile (werden getönt gezeigt) */
  gesperrteIds?: ReadonlySet<string>
  /** Hüllen (Netz, Plane, Schutzdach) beim Klick zuerst statt zuletzt wählen */
  huellenZuerst?: boolean
  /** Auswahlrahmen aufziehen statt die Ansicht zu drehen */
  rahmenModus?: boolean
  onRahmen?: (ids: string[], ergaenzen: boolean) => void
  visibleTypes: Record<string, boolean>
  viewMode: 'perspective' | 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom'
  // NEU (Marktvergleich-Lücke 3): erlaubt der aufrufenden Seite, die
  // 3D-Ansicht als Bild für die Angebots-Anlage zu erfassen.
  onCanvasReady?: (canvas: HTMLCanvasElement) => void
  // Aufnahme in hoher Auflösung (Bild speichern, Präsentationsbogen, Angebotsanlage): einmaliges Zeichnen ohne Arbeitsraster
  onBildAufnahmeBereit?: (aufnahme: BildAufnahme | null) => void
  // Inhaltsgruppe (Gerüst + Gebäude) für den AR-/GLB-Export der Ansichtsseite
  onInhaltBereit?: (inhalt: THREE.Object3D) => void
  // NEU: Brücken-Zugangsgerüst – ersetzt den Gebäude-Baukörper durch
  // eine Brückendeck-Kante mit Hängekonsolen (siehe BridgeDeck3D).
  bridgeMode?: boolean
  // NEU (CP-Pro-Marktvergleich, "Notizen"-Lücke): optional, rein additiv –
  // ohne diese Props verhält sich die Komponente exakt wie vorher.
  notes?: CADNote[]
  onAddNote?: (componentId: string, componentName: string, componentType: string, text: string) => void
  // NEU (CP-Pro-Marktvergleich, "Ebenen"-Lücke): optional, rein additiv –
  // ohne diese Props verhält sich die Komponente exakt wie vorher.
  hiddenSides?: Set<string>
  hiddenLevels?: Set<number>
  // NEU (CP-Pro-Marktvergleich, "Klick-Platzierung"): optional, rein additiv.
  placementType?: string | null
  onPlacementClick?: (type: string, position: [number, number, number], side: string, levelIndex: number) => void
  // NEU (CP-Pro-Marktvergleich, "Freie Bemaßung"-Lücke): optional, rein additiv.
  measureMode?: boolean
  onMeasurePoint?: (point: [number, number, number], componentName?: string) => void
  customDimensions?: CustomDimension[]
  /** Fertige Messungen (Höhe, Winkel, Fläche); Abstände laufen über customDimensions */
  messErgebnisse?: MessErgebnis[]
  /** Dunkler Hintergrund statt Himmel (nur in der normalen Ansicht, nicht in Präsentation/Statik) */
  dunklerHintergrund?: boolean
  pendingMeasurePoint?: [number, number, number] | null
  // NEU (Umgebung, Schritt 1): Bäume um das Gebäude. Optional, rein additiv;
  // ohne diese Prop bleibt die Szene exakt wie vorher.
  showEnvironment?: boolean
  /** Hohe Qualität: Kontaktschatten (SSAO) und filmischer Farbton; belastet die Grafik */
  hoheQualitaet?: boolean
  farbModus?: FarbModus
  /** Echtes Gebäude (GLB mit Texturen oder farbige Punktwolke) statt des einfachen Baukörpers */
  echtesGebaeude?: EchtesGebaeudeDaten | null
  /** Teilabbau: Kennungen der zum Abbau markierten Bauteile (rot) */
  abbauMarkiert?: ReadonlySet<string>
  // NEU: ausgewähltes Bauteil per Knopf entfernen (Seite blendet es aus bzw. löscht es).
  onRemoveComponent?: (id: string) => void
  /** Automatische Treppe ein Feld nach links/rechts versetzen; gibt eine Meldung zurück, wenn es nicht geht. */
  onTreppeVerschieben?: (richtung: -1 | 1) => string | null
  onReplaceComponent?: (id: string, newType: string) => void
  // NEU (Katalogwahl): Hersteller-Artikel pro Bauteil wählen. Optional und rein additiv.
  systemId?: string
  artikelWahl?: Record<string, string>
  onArtikelWahl?: (componentId: string, artikelNr: string | null) => void
  /** Gewählten Artikel auf alle gleichen Bauteile (gleicher Typ und gleicher Standard-Artikel) übertragen; null = Wahl dort entfernen */
  onArtikelWahlGleiche?: (componentId: string, artikelNr: string | null) => void
  // Anzahl entfernter Bauteile – hält den Kamera-Ausschnitt beim Entfernen/Zurückholen
  // stabil (die Bauteilzahl steckt im Rahmen-Schlüssel) und frischt den Schatten auf.
  removedCount?: number
  // NEU (Ziehen): manuell gesetzte Bauteile anklicken und an eine andere Stelle
  // ziehen. Optional und rein additiv – ohne diese Props verhält sich die
  // Ansicht exakt wie vorher. platzierungIdVon liefert die ID der Platzierung,
  // zu der ein 3D-Bauteil gehört (null = nicht verschiebbar).
  platzierungIdVon?: (componentId: string) => string | null
  onBauteilZiehen?: (platzierungId: string, position: [number, number, number], side: string, levelIndex: number) => void
  /** Klick auf eine Gebäudeseite im 3D: Seite ein-/ausrüsten. Aktive Seiten stehen in model.building.sides. */
  onSeiteUmschalten?: (side: 'front' | 'back' | 'left' | 'right') => void
}

// Ziehen: geteilt über einen Kontext, damit die Eigenschaften nicht durch
// vier Komponentenebenen gereicht werden müssen (der Provider steht innerhalb
// des Canvas, Kontexte von außen kommen dort nicht an).
interface ZiehKontextWert {
  ziehId: string | null
  platzierungIdVon: (componentId: string) => string | null
  start: (platzierungId: string) => void
  bewegen: (platzierungId: string, position: [number, number, number], side: string, levelIndex: number) => void
}
const ZiehKontext = createContext<ZiehKontextWert | null>(null)
/** Farbe des Himmels am Horizont (Sky bei turbidity 6): in diese Farbe läuft der Boden in der Ferne aus */
const HORIZONT_FARBE = '#e9edf2'
/** Dunkler Ansichts-Hintergrund (statt Himmel): Hintergrund, Nebel und Boden in abgestimmten dunklen Tönen */
export const NACHT_HINTERGRUND = '#1a2029'
const NACHT_BODEN = '#2b323c'
const FarbModusKontext = createContext<FarbModus>('real')
/** Teilabbau: Bauteile, die abgebaut werden sollen, werden rot markiert */
const AbbauMarkKontext = createContext<ReadonlySet<string> | null>(null)
/** Mehrfachauswahl: ausgewählte Bauteile blau */
const MehrfachKontext = createContext<ReadonlySet<string> | null>(null)
/** Gesperrte Bauteile: werden grau-bläulich getönt dargestellt (nur Anzeige, ändert nichts am Modell) */
const GesperrtKontext = createContext<ReadonlySet<string> | null>(null)
const HuellenZuerstKontext = createContext<boolean>(false)
/** Farben der Bühne (hell/dunkel) für Darstellungsteile im Modell: Gelände, Grundgrenze */
const BuehneKontext = createContext<BuehnenFarben>(BUEHNE_HELL)
const GESPERRT_FARBE = new THREE.Color('#6b7a8c')
type EchtesGebaeudeDaten = { aussehen: Aussehen; faktor: number; oben: 'x' | 'y' | 'z'; versatzX?: number; versatzZ?: number; drehungGrad?: number; anker?: { wx: number; wz: number; drehungGrad: number } | null; /** Lage des Turms (höchster Abschnitt) in unserem Gebäude: dorthin kommt die Schaftmitte */ ziel?: { x: number; z: number; drehungGrad: number } }
const EchtesGebaeudeKontext = createContext<EchtesGebaeudeDaten | null>(null)

/**
 * Hintergrund der Bühne: senkrechter Farbverlauf über die ganze Zeichenfläche (bildschirmfest, dreht nicht mit der Kamera).
 * Ersetzt Himmel und einfarbigen Hintergrund – das Modell steht frei, nichts lenkt ab.
 */
function BuehnenHintergrund({ oben, unten }: { oben: string; unten: string }) {
  const { scene, invalidate } = useThree()
  useEffect(() => {
    const vorher = scene.background
    let tex: THREE.CanvasTexture | null = null
    const c = document.createElement('canvas')
    c.width = 4; c.height = 256
    const ctx = c.getContext('2d')
    if (ctx) {
      const g = ctx.createLinearGradient(0, 0, 0, 256)
      g.addColorStop(0, oben)
      g.addColorStop(1, unten)
      ctx.fillStyle = g
      ctx.fillRect(0, 0, 4, 256)
      tex = new THREE.CanvasTexture(c)
      tex.colorSpace = THREE.SRGBColorSpace
    }
    // ohne 2D-Zeichenfläche (sehr selten): einfarbig in der unteren Verlaufsfarbe
    Object.assign(scene, { background: tex ?? new THREE.Color(unten) })
    invalidate()
    return () => { Object.assign(scene, { background: vorher }); tex?.dispose() }
  }, [scene, oben, unten, invalidate])
  return null
}

/**
 * Stellt der Seite eine Aufnahmefunktion bereit: zeichnet die aktuelle Ansicht einmalig in hoher Auflösung
 * (Arbeitsraster ausgeblendet), liefert das Bild und stellt danach die Anzeige-Auflösung wieder her.
 */
function BildAufnahmeGeber({ onBereit }: { onBereit?: (aufnahme: BildAufnahme | null) => void }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    if (!onBereit) return
    const aufnahme: BildAufnahme = (typ = 'image/png', qualitaet) => new Promise((resolve) => {
      const vorher = gl.getPixelRatio()
      const versteckt: THREE.Object3D[] = []
      const zurueck = () => {
        versteckt.forEach((o) => { o.visible = true })
        gl.setPixelRatio(vorher)
        invalidate()
      }
      try {
        scene.traverse((o) => { if (o.userData?.nichtImBild && o.visible) { o.visible = false; versteckt.push(o) } })
        gl.setPixelRatio(aufnahmePixelVerhaeltnis(size.width, size.height, vorher))
        gl.render(scene, camera)
        gl.domElement.toBlob((blob) => { zurueck(); resolve(blob) }, typ, qualitaet)
      } catch {
        zurueck()
        resolve(null)
      }
    })
    onBereit(aufnahme)
    return () => onBereit(null)
  }, [gl, scene, camera, size.width, size.height, invalidate, onBereit])
  return null
}

/** Nebel in Himmelsfarbe: der Boden läuft in der Ferne aus. Muss an der Szene hängen (ein <fog> in einer Gruppe wirkt nicht). */
function HorizontNebel({ an, farbe = HORIZONT_FARBE }: { an: boolean; farbe?: string }) {
  const { scene } = useThree()
  useEffect(() => {
    if (!an) return
    Object.assign(scene, { fog: new THREE.Fog(farbe, 100, 150) })
    return () => { Object.assign(scene, { fog: null }) }
  }, [scene, an, farbe])
  // Der Nebel folgt dem aktuellen Kameraabstand: Beim Herauszoomen darf er das Modell nicht verschleiern (früher lag er fest
  // bei 1,6–2-fachem Startabstand, dahinter war alles weiß). Nur der ferne Boden läuft in die Himmelsfarbe aus.
  useFrame(({ scene: sz, camera }) => {
    const f = sz.fog as THREE.Fog | null
    if (!f) return
    const c = camera.position.length()
    f.near = c + 100
    f.far = c + 150
  })
  return null
}
// Optik nach MJ-Katalog: 'modul' (COMBI/OPTIMA: Lochscheibe mit 8 Aussparungen), 'mj' (andere MJ-Systeme: nur Fußspindel), null = bisherige Optik
type MjOptik = 'modul' | 'mj' | null
const MjOptikKontext = createContext<MjOptik>(null)
function mjOptikFuerSystem(systemId?: string): MjOptik {
  if (!systemId || !katalogListeFuerSystem(systemId)) return null
  return systemId === 'mj-uniconnect' ? 'mj' : 'modul'
}

// ═══════════════════════════════════════════════════════════
// FARBPALETTE (einmalig, außerhalb der Komponente)
// ═══════════════════════════════════════════════════════════
// FIX (Optik-Überarbeitung): vorher hatte jeder Bauteiltyp eine eigene,
// grelle Kennfarbe (Blau/Orange/Rot/Lila usw.) – gut zum Debuggen, sieht
// aber aus wie ein Spielzeug-Baukasten, nicht wie echtes Gerüst. Echtes
// Stahlgerüst ist fast durchgehend verzinkt (silbrig-grau glänzend), nur
// Holzbeläge/Bordbretter sind bräunlich. Jetzt entsprechend angepasst.
// Phase 72 (Referenz-Optik wie Profi-Gerüstplanung): echtes Feuerverzinken
// ist HELL silbrig und MATT - nicht dunkel spiegelnd. Rote Horizontale
// (Riegel/Belagskanten) wie im Referenz-Rendering, Holz heller.
const COLOR_MAP: Record<string, string> = {
  frame: '#8d97a3',        // Rahmen – verzinktes Rohr, mittelgrau, damit das Linienwerk vor hellen Fassaden lesbar bleibt
  deck: '#d9c37c',         // Beläge – gedecktes Gelb, ruhiger als zuvor, damit das Gebäude lesbar bleibt
  railing: '#a0a9b3',      // Geländer – verzinkt
  diagonal: '#88929e',     // Diagonalen – verzinkt
  footplate: '#aab0b6',    // Fußplatten – etwas dunkler
  coupling: '#8d9399',     // Kupplungen – Gussgrau
  anchor: '#8d9399',       // Anker
  console: '#8d97a3',      // Konsolen – verzinkt
  stair: '#c2c7cc',        // Treppen
  net: '#4a80b8',          // Schutznetz – Blau, halbtransparent
  sheeting: '#e8eaed',     // Kederplane – helle Plane
  elevator: '#f59e0b',     // Personen-/Lastenaufzug
  board: '#b08a5e',        // Bordbretter – helles Holz
  protection_roof: '#c08a4a', // Schutzdach
  load_plate: '#7a6248',   // Lastverteilplatten – Holz
  ladder: '#b9c0c7',       // Leitern – Aluminium (schematisch)
  corner_brace: '#cfd4d9', // Eckverbindungen
}

// ═══════════════════════════════════════════════════════════
// GEOMETRIE-CACHE (einmalig pro Typ, nicht pro Render)
// ═══════════════════════════════════════════════════════════
const GEOMETRY_CACHE = new Map<string, THREE.BufferGeometry>()

// ─── Realistik-Update: EINHEITSFORMEN ───
// Konvention: `item.scale` enthält die ECHTEN Maße des Bauteils in Metern
// (so erzeugt es cad-engine.ts, auch bei manuell platzierten Bauteilen).
// Die Basisformen müssen deshalb Einheitsformen sein (Ausdehnung 1 pro
// Achse) – vorher waren sie zusätzlich verkleinert (z. B. Belag 0,02 × 0,02 m
// = 0,4 mm dick, Diagonale Radius 0,45 mm) und damit praktisch unsichtbar.

/** Variante je Bauteil: gleicher Typ, aber unterschiedliche Bauform. */
/** Treppenstufen sind technisch 'deck' (Artikel ST-001) – für Farbe und Filter zählen sie zur Treppe. */
const istTreppenstufe = (item: ScaffoldComponent3D): boolean => item.type === 'deck' && (item.articleNumber === 'ST-001' || item.articleNumber === 'ST-002')

function getVariant(item: ScaffoldComponent3D, optik: MjOptik = null): string {
  if (istTreppenstufe(item)) return 'tritt'
  if (item.type === 'frame' && item.rahmenBreiteM) {
    // Echter Leiterrahmen: zwei Stützen (innen/außen) mit Sprossen und Rosetten.
    return `rahmen|${Math.round(item.scale[1] * 100)}|${Math.round(item.rahmenBreiteM * 100)}`
  }
  if (item.type === 'anchor') return `an${Math.round(item.scale[2] * 100)}`
  if (item.type === 'deck') {
    // Stahlbelag mit Randleiste und Antirutsch-Rippen: Variante trägt Länge und Breite (cm).
    return `dk${Math.round(item.scale[0] * 100)}|${Math.round(item.scale[1] * 100)}`
  }
  if (item.type === 'railing') {
    // Feld-Geländer: [Länge, 1.0, 0.04] → offener Rahmen aus Rohren.
    // Treppen-Geländer: [0.04, Höhe, 0.04] → senkrechtes Rohr.
    const [sx, sy, sz] = item.scale
    if (sy > sx * 5 && sy > sz * 5) return 'post'
    // MJ-Modulsystem: Riegel mit Keilköpfen und Farbcode nach Länge (Variante trägt die Länge in cm)
    return optik === 'modul' ? `mjr|${Math.round(sx * 100)}` : 'rail'
  }
  if (item.type === 'ladder') {
    // Schematische Leiter: Variante trägt die Höhe in cm (Sprossen gleichmäßig verteilt).
    return `ld${Math.round(item.scale[1] * 100)}`
  }
  if (item.type === 'stair' && item.flights) {
    // Treppenturm mit Zickzack-Läufen: Variante trägt Läufe, Startrichtung
    // und die Maße (cm) – die Geometrie wird in echten Metern gebaut.
    const [sx, sy, sz] = item.scale
    return `zz${item.flights}|${item.flightStartDir === -1 ? 1 : 0}|${Math.round(sx * 100)}|${Math.round(sy * 100)}|${Math.round(sz * 100)}|${Math.round((item.podestM ?? 0) * 100)}|${item.gleichlauf ? 1 : 0}${item.lagenHoehenM ? `|${item.lagenHoehenM.map((h) => Math.round(h * 100)).join(',')}` : ''}`
  }
  return 'default'
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  // Gemischte Teile (indizierte Zylinder + nicht indizierte Extrusion der Lochscheibe) lassen sich nur
  // zusammenführen, wenn alle gleich aufgebaut sind – sonst liefert mergeGeometries null (→ Würfel).
  const flach = parts.map((p) => (p.index ? p.toNonIndexed() : p))
  const merged = mergeGeometries(flach, false)
  flach.forEach((p, i) => { if (p !== parts[i]) p.dispose() })
  parts.forEach((p) => p.dispose())
  return merged ?? new THREE.BoxGeometry(1, 1, 1)
}

function getGeometry(type: string, variant: string = 'default', optik: MjOptik = null): THREE.BufferGeometry {
  const cacheKey = `${type}|${variant}|${optik ?? ''}`
  if (GEOMETRY_CACHE.has(cacheKey)) return GEOMETRY_CACHE.get(cacheKey)!
  let geo: THREE.BufferGeometry
  if (isTube(type, variant)) {
    // Einheitszylinder: Durchmesser 1, Länge 1, Achse = Y. Durchmesser und
    // Länge setzt die Instanz-Matrix (siehe InstancedBauteile).
    geo = new THREE.CylinderGeometry(0.5, 0.5, 1, 10)
  } else {
    switch (type) {
      case 'railing': {
        if (variant.startsWith('mjr|')) {
          const L = Math.max(0.3, parseInt(variant.slice(4), 10) / 100 || 1)
          const g = baueRiegel(L)
          g.scale(1 / L, 1, 1 / 0.04) // Einheitsbox [Länge, 1,0 m, 0,04 m] wie bisher
          geo = g
          break
        }
        // Offenes Geländer in der Einheitsbox [Länge, 1.0 m, 0.04 m]:
        // 3 Rohre (Handlauf, Knieleiste, unten) statt massiver Platte.
        // y-Skala ist bei Feld-Geländern immer 1.0 m, z-Skala 0.04 m →
        // Durchmesser 0.04 in y-Einheiten bzw. 1 in z-Einheiten ergibt
        // ein rundes Rohr von 4 cm.
        // Zwei Holme (Handlauf ≈ 0,96 m, Knieleiste ≈ 0,5 m über dem Belag) –
        // die Geländer-Box sitzt mit ihrer Mitte 0,5 m über der Belaghöhe.
        const parts = [0.46, 0.0].map((y) => {
          const g = new THREE.CylinderGeometry(0.5, 0.5, 1, 8)
          g.rotateZ(Math.PI / 2) // Achse Y → X
          g.scale(1, 0.04, 1)
          g.translate(0, y, 0)
          return g
        })
        geo = mergeParts(parts)
        break
      }
      case 'ladder': {
        // Schematische Leiter in echten Metern (B 0,40 × H × T 0,08), dann auf die
        // Einheitsbox normiert: zwei Holme + Sprossen im Abstand von ca. 0,28 m.
        // ANNAHME: keine Herstellermaße, rein zur Darstellung.
        const W = 0.4, D = 0.08
        const H = Math.max(0.5, parseInt(variant.slice(2), 10) / 100 || 2)
        const parts: THREE.BufferGeometry[] = []
        for (const x of [-1, 1]) {
          const g = new THREE.BoxGeometry(0.04, H, D)
          g.translate(x * (W / 2 - 0.02), 0, 0)
          parts.push(g)
        }
        const n = Math.max(2, Math.round(H / 0.28))
        for (let i = 0; i < n; i++) {
          const g = new THREE.BoxGeometry(W - 0.04, 0.03, 0.04)
          g.translate(0, -H / 2 + (i + 0.5) * (H / n), 0)
          parts.push(g)
        }
        geo = mergeParts(parts)
        geo.scale(1 / W, 1 / H, 1 / D)
        break
      }
      case 'stair': {
        if (variant.startsWith('zz')) {
          // Zickzack-Läufe (Scaffmax-Stil): je Lage ein Lauf mit zwei Holmen.
          // Gebaut in echten Metern um den Mittelpunkt und durch die Maße
          // geteilt – die Instanz-Skalierung (= Maße) macht daraus wieder Meter.
          const [nS, p0S, lS, hS, wS, podS, glS, hoS] = variant.slice(2).split('|')
          const N = Math.max(1, parseInt(nS, 10)), p0 = parseInt(p0S, 10)
          const L = parseInt(lS, 10) / 100, H = parseInt(hS, 10) / 100, W = parseInt(wS, 10) / 100
          const parts = treppenTeile({ laeufe: N, startRichtung: p0 === 1 ? 1 : 0, laengeM: L, hoeheM: H, breiteM: W, podestM: parseInt(podS ?? '0', 10) / 100, gleichlauf: glS === '1', hoehenM: hoS ? hoS.split(',').map((x) => parseInt(x, 10) / 100) : undefined })
          geo = mergeParts(parts)
          geo.scale(1 / L, 1 / H, 1 / W)
          break
        }
        // Treppenturm in der Einheitsbox [0.8, Höhe, 0.8]: 4 Eckrohre
        // statt massivem Block (Stufen + Geländer sind eigene Bauteile).
        const parts = ([[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]] as const).map(([x, z]) => {
          const g = new THREE.CylinderGeometry(0.5, 0.5, 1, 8)
          g.scale(0.05, 1, 0.05) // ≈ 4 cm Durchmesser bei 0.8 m Breite
          g.translate(x, 0, z)
          return g
        })
        geo = mergeParts(parts)
        break
      }
      case 'anchor': {
        // Fassadenanker in echten Metern (Rohr entlang lokal z, Box 0,08 × 0,08 × L):
        // Rohr, quadratische Wandplatte am Wandende (−z) und Kupplungskopf am Stützenende (+z).
        const L = Math.max(0.1, parseInt(variant.slice(2), 10) / 100 || 0.3)
        const parts: THREE.BufferGeometry[] = []
        const rohr = new THREE.CylinderGeometry(0.0165, 0.0165, L, 8)
        rohr.rotateX(Math.PI / 2)
        parts.push(rohr)
        const platte = new THREE.BoxGeometry(0.08, 0.08, 0.008)
        platte.translate(0, 0, -L / 2 + 0.004)
        parts.push(platte)
        const kopf = new THREE.CylinderGeometry(0.036, 0.036, 0.04, 10)
        kopf.rotateX(Math.PI / 2)
        kopf.translate(0, 0, L / 2 - 0.03)
        parts.push(kopf)
        geo = mergeParts(parts)
        geo.scale(1 / 0.08, 1 / 0.08, 1 / L)
        break
      }
      case 'footplate': {
        if (optik) {
          // MJ-Fußspindel (Platte 150 × 150 mm, Rohrspindel, Griffmutter mit Flügeln); gleiche Ausdehnung wie die Standardform
          const g = baueFussspindel(0.202)
          g.translate(0, -0.02 + FUSSPLATTE_AUFSTANDSVERSATZ_M, 0)
          g.scale(1 / 0.15, 1 / 0.04, 1 / 0.15)
          geo = g
          break
        }
        // Fußplatte mit Gewindespindel und Mutter, in echten Metern gebaut (Box 0,15 × 0,04 × 0,15).
        const parts: THREE.BufferGeometry[] = []
        const plate = new THREE.BoxGeometry(0.15, 0.012, 0.15)
        plate.translate(0, -0.014, 0)
        parts.push(plate)
        const spindel = new THREE.CylinderGeometry(0.018, 0.018, 0.2, 10)
        spindel.translate(0, 0.082, 0)
        parts.push(spindel)
        const mutter = new THREE.CylinderGeometry(0.034, 0.034, 0.03, 6)
        mutter.translate(0, 0.035, 0)
        parts.push(mutter)
        geo = mergeParts(parts)
        geo.translate(0, FUSSPLATTE_AUFSTANDSVERSATZ_M, 0)
        geo.scale(1 / 0.15, 1 / 0.04, 1 / 0.15)
        break
      }
      case 'coupling':
        // Rosette: flache Scheibe (scale ist 0.05 → Ø ≈ 12 cm, ≈ 1 cm dick)
        if (optik === 'modul') {
          geo = baueLochscheibe(0.01)
          geo.scale(20, 20, 20) // Instanz-Skalierung 0,05 → echte Größe
        } else {
          geo = new THREE.CylinderGeometry(1.2, 1.2, 0.2, 16)
        }
        break
      case 'net':
      case 'safety_net':
      case 'sheeting':
        geo = new THREE.PlaneGeometry(1, 1)
        break
      case 'frame': {
        if (variant.startsWith('rahmen')) {
          if (optik === 'mj') {
            // UNI-Vertikalrahmen (Katalog): Stiele, Querriegel, Rohrzapfen, Kippstifte – keine Lochscheiben
            const [hU, bU] = variant.slice('rahmen|'.length).split('|')
            const HU = parseInt(hU, 10) / 100, BU = parseInt(bU, 10) / 100
            const zoU = Math.max(0.2, BU - 0.075)
            const g = baueUniRahmen(HU, zoU, BU >= 1.0)
            g.scale(1 / 0.073, 1 / HU, 1 / 0.04)
            geo = g
            break
          }
          // Leiterrahmen in echten Metern um den Mittelpunkt der Innenstütze (x = 0, z = 0):
          // Außenstütze bei z = Rahmenbreite − 0,075, Sprossen oben/mitte/unten, Rosetten alle 0,5 m.
          const [hS, bS] = variant.slice('rahmen|'.length).split('|')
          const H = parseInt(hS, 10) / 100, B = parseInt(bS, 10) / 100
          const zo = Math.max(0.2, B - 0.075)
          const parts: THREE.BufferGeometry[] = []
          for (const z of [0, zo]) {
            const post = new THREE.CylinderGeometry(0.024, 0.024, H, 10)
            post.translate(0, 0, z)
            parts.push(post)
            for (let y = -H / 2 + 0.25; y < H / 2 - 0.05; y += 0.5) {
              const r = optik === 'modul' ? baueLochscheibe(0.008) : new THREE.CylinderGeometry(0.062, 0.062, 0.008, 14)
              r.translate(0, y, z)
              parts.push(r)
            }
          }
          const rungen = H >= 1.4 ? [-H / 2 + 0.05, 0, H / 2 - 0.04] : [-H / 2 + 0.05, H / 2 - 0.04]
          for (const y of rungen) {
            const g = new THREE.CylinderGeometry(0.017, 0.017, zo, 8)
            g.rotateX(Math.PI / 2)
            g.translate(0, y, zo / 2)
            parts.push(g)
          }
          geo = mergeParts(parts)
          geo.scale(1 / 0.073, 1 / H, 1 / 0.04)
          break
        }
        geo = new THREE.BoxGeometry(1, 1, 1)
        break
      }
      case 'deck': {
        if (variant.startsWith('dk')) {
          // Stahlbelag in echten Metern (Länge × Tiefe × 0,02 m Dicke, lokal z = oben):
          // Randleiste an den Längskanten und quer liegende Antirutsch-Rippen.
          const [lS, wS] = variant.slice(2).split('|')
          const L = parseInt(lS, 10) / 100, Wd = parseInt(wS, 10) / 100
          const parts: THREE.BufferGeometry[] = []
          parts.push(new THREE.BoxGeometry(L, Wd, 0.02))
          for (const sy of [-1, 1]) {
            const lip = new THREE.BoxGeometry(L, 0.016, 0.03)
            lip.translate(0, sy * (Wd / 2 - 0.008), 0.02)
            parts.push(lip)
          }
          const n = Math.max(2, Math.floor((L - 0.1) / 0.1))
          for (let i = 0; i < n; i++) {
            const rib = new THREE.BoxGeometry(0.018, Wd - 0.06, 0.006)
            rib.translate(-L / 2 + 0.05 + (i + 0.5) * ((L - 0.1) / n), 0, 0.013)
            parts.push(rib)
          }
          geo = mergeParts(parts)
          geo.scale(1 / L, 1 / Wd, 1 / 0.02)
          break
        }
        geo = new THREE.BoxGeometry(1, 1, 1)
        break
      }
      case 'board':
      case 'console':
      case 'load_plate':
      case 'protection_roof':
      default:
        geo = new THREE.BoxGeometry(1, 1, 1)
    }
  }
  GEOMETRY_CACHE.set(cacheKey, geo)
  return geo
}

// ─── Personen-/Lastenaufzug: Gittermast mit Kabine (statt Quader) ───
// Mast 0,8 × 0,8 m aus vier Stielen, Querriegeln und Diagonalen je Meter, Kabine an der unteren Haltestelle.
const AUFZUG_MAST_M = 0.8
const AUFZUG_GEO_CACHE = new Map<number, THREE.BufferGeometry>()
export function baueAufzugMast(hoehe: number): THREE.BufferGeometry {
  const key = Math.round(hoehe * 10)
  const hit = AUFZUG_GEO_CACHE.get(key)
  if (hit) return hit
  const teile: THREE.BufferGeometry[] = []
  const w = AUFZUG_MAST_M, h2 = hoehe / 2, d = 0.05
  const box = (sx: number, sy: number, sz: number, x: number, y: number, z: number, rz = 0, rx = 0) => {
    const g = new THREE.BoxGeometry(sx, sy, sz)
    g.rotateZ(rz); g.rotateX(rx); g.translate(x, y, z)
    teile.push(g)
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(d, hoehe, d, sx * w / 2, 0, sz * w / 2)
  const felder = Math.max(1, Math.round(hoehe))
  const dh = hoehe / felder
  for (let i = 0; i <= felder; i++) {
    const y = -h2 + i * dh
    box(w, 0.03, 0.03, 0, y, w / 2); box(w, 0.03, 0.03, 0, y, -w / 2)
    box(0.03, 0.03, w, w / 2, y, 0); box(0.03, 0.03, w, -w / 2, y, 0)
  }
  const ang = Math.atan2(dh, w)
  const len = Math.hypot(dh, w)
  for (let i = 0; i < felder; i++) {
    const y = -h2 + (i + 0.5) * dh
    const f = i % 2 === 0 ? 1 : -1
    // Diagonalen an den vier Flächen
    const g1 = new THREE.BoxGeometry(len, 0.025, 0.025); g1.rotateZ(f * ang); g1.translate(0, y, w / 2); teile.push(g1)
    const g2 = new THREE.BoxGeometry(len, 0.025, 0.025); g2.rotateZ(f * ang); g2.translate(0, y, -w / 2); teile.push(g2)
    const g3 = new THREE.BoxGeometry(0.025, 0.025, len); g3.rotateX(f * ang); g3.translate(w / 2, y, 0); teile.push(g3)
    const g4 = new THREE.BoxGeometry(0.025, 0.025, len); g4.rotateX(f * ang); g4.translate(-w / 2, y, 0); teile.push(g4)
  }
  const geo = mergeGeometries(teile.map((g) => g.index ? g.toNonIndexed() : g)) ?? new THREE.BoxGeometry(w, hoehe, w)
  AUFZUG_GEO_CACHE.set(key, geo)
  return geo
}

function Aufzug3D({ comp }: { comp: ScaffoldComponent3D }) {
  const farbModus = useContext(FarbModusKontext)
  const hoehe = Math.max(2, comp.scale[1])
  const geo = useMemo(() => baueAufzugMast(hoehe), [hoehe])
  const farbe = farbModus === 'bauteil' ? bauteilFarbe('elevator') : '#1d4ed8'
  return (
    <group position={comp.position} rotation={comp.rotation}>
      <mesh geometry={geo}><meshStandardMaterial color={farbe} metalness={0.2} roughness={0.5} /></mesh>
      {/* Kabine an der unteren Haltestelle, vor dem Mast zum Gerüst hin */}
      <mesh position={[0, -hoehe / 2 + 1.35, 0]}>
        <boxGeometry args={[1.3, 2.2, 1.3]} />
        <meshStandardMaterial color={farbModus === 'bauteil' ? bauteilFarbe('elevator') : '#2563eb'} metalness={0.15} roughness={0.55} transparent opacity={0.92} />
      </mesh>
    </group>
  )
}

// ─── Kantenlinien (Stufe 2, "technische Zeichnung") ───
// Nur für kantige Bauteile; Rohre/Netze/Rosetten brauchen keine Kanten
// (Rundungen wirken durch Shading, Linien an Zylindern würden flimmern).
const EDGE_TYPES = new Set(['deck', 'board', 'console', 'load_plate', 'protection_roof'])

let boxEdgePositions: Float32Array | null = null
function getBoxEdgePositions(): Float32Array {
  if (!boxEdgePositions) {
    const box = new THREE.BoxGeometry(1, 1, 1)
    const edges = new THREE.EdgesGeometry(box)
    boxEdgePositions = new Float32Array(edges.attributes.position.array as ArrayLike<number>)
    box.dispose()
    edges.dispose()
  }
  return boxEdgePositions
}

/** Baut EINE Linien-Geometrie für alle Kanten-Bauteile (ein Draw-Call).
 *  Wird nur bei Modell-/Filteränderung neu berechnet, nicht pro Frame. */
function buildEdgeGeometry(items: ScaffoldComponent3D[]): THREE.BufferGeometry | null {
  if (items.length === 0) return null
  const base = getBoxEdgePositions()
  const perItem = base.length
  const out = new Float32Array(items.length * perItem)
  const obj = new THREE.Object3D()
  const v = new THREE.Vector3()
  items.forEach((item, n) => {
    obj.position.set(...item.position)
    obj.rotation.set(...item.rotation)
    obj.scale.set(...item.scale)
    obj.updateMatrix()
    for (let i = 0; i < perItem; i += 3) {
      v.set(base[i], base[i + 1], base[i + 2]).applyMatrix4(obj.matrix)
      const o = n * perItem + i
      out[o] = v.x
      out[o + 1] = v.y
      out[o + 2] = v.z
    }
  })
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(out, 3))
  return geo
}

function ScaffoldEdges({ items }: { items: ScaffoldComponent3D[] }) {
  const { invalidate } = useThree()
  const geometry = useMemo(() => buildEdgeGeometry(items), [items])
  useEffect(() => {
    invalidate()
    return () => { geometry?.dispose() }
  }, [geometry, invalidate])
  if (!geometry) return null
  return (
    // raycast deaktiviert: Linien dürfen Klicks (Auswahl, Messen,
    // Platzieren) nicht abfangen.
    <lineSegments geometry={geometry} raycast={() => null}>
      <lineBasicMaterial color="#2b3138" transparent opacity={0.55} />
    </lineSegments>
  )
}

// Netz-Textur: feines Gitter auf transparentem Grund (SSR-sicher, lazy).
let netTexCache: THREE.CanvasTexture | null = null
function getNetTex(): THREE.CanvasTexture | null {
  if (typeof window === 'undefined') return null
  if (!netTexCache) {
    const size = 64
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')!
    ctx.clearRect(0, 0, size, size)
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 10
    ctx.strokeRect(0, 0, size, size)
    netTexCache = new THREE.CanvasTexture(canvas)
    netTexCache.wrapS = netTexCache.wrapT = THREE.RepeatWrapping
    netTexCache.repeat.set(14, 7) // ≈ 18 × 21 cm Maschen bei 2,5 × 1,5 m
    netTexCache.anisotropy = 4
  }
  return netTexCache
}

const Nachbearbeitung3D = lazy(() => import('./Nachbearbeitung3D'))

// Umgebungslicht für die Metallreflexionen, selbst erzeugt (RoomEnvironment).
// Vorher kam es als HDR-Datei von einem fremden Server: ohne Netz (Baustelle,
// Offline-Betrieb) brach die ganze 3D-Ansicht mit „Failed to fetch" ab.
function LokaleUmgebung({ staerke = 0.6 }: { staerke?: number }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const invalidate = useThree((s) => s.invalidate)
  // Stärke getrennt nachführen: beim Wechsel Bühne ↔ Präsentation muss die Umgebung nicht neu erzeugt werden
  useEffect(() => { Object.assign(scene, { environmentIntensity: staerke }); invalidate() }, [scene, staerke, invalidate])
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl)
    const raum = new RoomEnvironment()
    const ziel = pmrem.fromScene(raum, 0.04)
    Object.assign(scene, { environment: ziel.texture })
    return () => {
      Object.assign(scene, { environment: null })
      ziel.dispose()
      pmrem.dispose()
      raum.dispose()
    }
  }, [gl, scene])
  return null
}

// ═══════════════════════════════════════════════════════════
// MATERIAL-CACHE (einmalig pro Typ)
// ═══════════════════════════════════════════════════════════
const MATERIAL_CACHE = new Map<string, THREE.MeshStandardMaterial>()

const METALL_TYPEN = new Set(['frame', 'diagonal', 'railing', 'corner_brace', 'console', 'coupling', 'anchor', 'footplate', 'deck', 'stair'])
const HOLZ_TYPEN = new Set(['board', 'load_plate'])

function getMaterial(type: string, color: THREE.Color, matt = false, vertexFarben = false): THREE.MeshStandardMaterial {
  const key = `${type}-${color.getHexString()}${matt ? '-m' : ''}${vertexFarben ? '-vc' : ''}`
  if (MATERIAL_CACHE.has(key)) return MATERIAL_CACHE.get(key)!
  const istMetall = METALL_TYPEN.has(type)
  const istHolz = HOLZ_TYPEN.has(type)
  // Phase 72: Feuerverzinkung wirkt nur hell, wenn das Licht diffus
  // gestreut wird. Vorher: metalness 0.85 + envMapIntensity 1.4 ->
  // die Environment wurde gespiegelt und die Flächen sahen DUNKEL aus
  // (der "schwarze Balken"-Effekt). Jetzt: mattes, helles Silber.
  const istRot = type === 'deck' // rote Belags-Riegel
  const istNetz = type === 'net' || type === 'safety_net'
  const mat = new THREE.MeshStandardMaterial({
    // Die Farbe jeder Instanz (setColorAt) wird mit der Material-Farbe MULTIPLIZIERT.
    // Im Farbmodus „Nach Bauteil“ darum weißes Material, sonst würde die Farbe quadriert
    // (dunkel/verfälscht). Der Real-Modus bleibt wie bisher.
    color: matt ? new THREE.Color('#ffffff') : color,
    vertexColors: vertexFarben,
    // Farbmodus „Nach Bauteil“: matt, damit die Farbe nicht vom Metallglanz abgedunkelt wird
    metalness: matt ? 0.05 : istHolz ? 0.0 : istRot ? 0.3 : 0.55,
    roughness: matt ? 0.6 : istHolz ? 0.8 : istRot ? 0.55 : 0.55,
    transparent: istNetz || type === 'sheeting',
    // Netz: Gitter-Textur (Linien deckend, Maschen durchsichtig)
    map: istNetz ? getNetTex() : null,
    alphaTest: istNetz ? 0.08 : 0,
    opacity: type === 'sheeting' ? 0.78 : 1,
    side: istNetz || type === 'sheeting' ? THREE.DoubleSide : THREE.FrontSide,
    envMapIntensity: istHolz ? 0.4 : 0.8,
    // Box-Bauteile bekommen Kantenlinien (ScaffoldEdges): Flächen minimal
    // nach hinten versetzen, damit die Linien nicht mit ihnen flackern.
    polygonOffset: EDGE_TYPES.has(type),
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  })
  MATERIAL_CACHE.set(key, mat)
  return mat
}

// ═══════════════════════════════════════════════════════════
// INSTANCED BAUTEILE (Performance-optimiert)
// ═══════════════════════════════════════════════════════════
// Hilfsobjekte für die Rohr-Ausrichtung (einmalig, nicht pro Instanz)

/**
 * Klick-Protokoll zur Ursachenanalyse (nur wenn eingeschaltet, sonst ohne Wirkung):
 * Im Browser-Konsolenfenster  localStorage.setItem('cadAuswahlProtokoll','1')  ausführen, Seite neu laden, klicken.
 * Auslesen:  copy(JSON.stringify(window.__auswahlProtokoll, null, 1))
 */
/**
 * Mausposition → Normalized Device Coordinates.
 * Maßgeblich ist allein der Rahmen der Zeichenfläche (getBoundingClientRect): Er liegt im selben Koordinatensystem wie clientX/clientY
 * und ist genau die Fläche, auf die das Bild gezeichnet wird, auch wenn ein Vorfahre per CSS `zoom` skaliert ist
 * (hier `.os-shell { zoom: 1.15 }`). Die Layoutgröße (offsetWidth) ist unter Zoom um den Faktor kleiner und darf hier nicht verwendet werden:
 * im Browser gemessen lag der Treffer damit bei 1/1,15 der Bildposition, also links oberhalb des Bauteils unter dem Mauszeiger.
 */
export function zeigerZuNdc(
  clientX: number, clientY: number,
  rect: { left: number; top: number; width: number; height: number },
) {
  if (!rect.width || !rect.height) return null
  return {
    x: ((clientX - rect.left) / rect.width) * 2 - 1,
    y: -((clientY - rect.top) / rect.height) * 2 + 1,
  }
}

/** NDC für ein Zeichenflächen-Element (Canvas) aus Bildschirmkoordinaten. */
export function zeigerZuNdcImCanvas(clientX: number, clientY: number, el: HTMLElement) {
  return zeigerZuNdc(clientX, clientY, el.getBoundingClientRect())
}

// Ereignisse, bei denen der Fangbereich gilt (Klick und alles, was dazugehört). Beim bloßen Überfahren wird genau gezielt, das bleibt schnell.
let fangMerker: { x: number; y: number; dx: number; dy: number; zeit: number } | null = null
const FANG_EREIGNISSE = new Set(['click', 'pointerdown', 'pointerup', 'contextmenu', 'dblclick'])

const zeigerEventsOhneZoomFehler: NonNullable<React.ComponentProps<typeof Canvas>['events']> = (store) => {
  const basis = erzeugeZeigerEvents(store)
  return {
    ...basis,
    compute(event, state) {
      const rect = state.gl.domElement.getBoundingClientRect()
      const ziele = (cx: number, cy: number) => {
        const ndc = zeigerZuNdc(cx, cy, rect)
        if (!ndc) return false
        state.pointer.set(ndc.x, ndc.y)
        state.raycaster.setFromCamera(state.pointer, state.camera)
        return true
      }
      if (!ziele(event.clientX, event.clientY)) return
      if (!FANG_EREIGNISSE.has(event.type)) return
      // Drücken, Loslassen und Klick an derselben Stelle: Ergebnis einmal ermitteln und wiederverwenden (gleiches Ziel, keine Mehrfachsuche)
      if (fangMerker && fangMerker.x === event.clientX && fangMerker.y === event.clientY && performance.now() - fangMerker.zeit < 1500) {
        ziele(event.clientX + fangMerker.dx, event.clientY + fangMerker.dy)
        return
      }
      // Fangbereich: liegt unter dem Zeiger kein Bauteil, das nächstgelegene im Umkreis weniger Pixel nehmen (innerer Ring zuerst, dann das vorderste)
      // Sichtbares Bauteil auf dem Strahl: das erste Bauteil, das VOR der Gebäudewand liegt. Teile hinter der Wand zählen nicht,
      // sonst gälte ein Klick neben ein dünnes Teil als Treffer (Gerüst der Rückseite) und der Fangbereich griffe nie.
      const bauteilAbstand = () => ersterSichtbarerBauteilAbstand(state.raycaster.intersectObjects(state.scene.children, true).map((h) => {
        let verdecker = false
        for (let o: THREE.Object3D | null = h.object; o; o = o.parent) { if (o.userData?.verdecker) { verdecker = true; break } }
        return { abstand: h.distance, bauteil: !!h.object.userData?.instanzIds, verdecker }
      }))
      if (bauteilAbstand() !== undefined) { fangMerker = { x: event.clientX, y: event.clientY, dx: 0, dy: 0, zeit: performance.now() }; return }
      let best: { dx: number; dy: number; ring: number; abstand: number } | null = null
      for (const v of fangVersaetze(fangRadiusPx(typeof window !== 'undefined' ? window.devicePixelRatio : 1))) {
        if (best && v.ring > best.ring) break
        if (!ziele(event.clientX + v.dx, event.clientY + v.dy)) continue
        const d = bauteilAbstand()
        if (d !== undefined && (!best || d < best.abstand)) best = { ...v, abstand: d }
      }
      fangMerker = { x: event.clientX, y: event.clientY, dx: best?.dx ?? 0, dy: best?.dy ?? 0, zeit: performance.now() }
      ziele(event.clientX + (best?.dx ?? 0), event.clientY + (best?.dy ?? 0))
    },
  }
}

function protokolliereKlick(eintrag: Record<string, unknown>) {
  try {
    if (typeof window === 'undefined' || window.localStorage.getItem('cadAuswahlProtokoll') !== '1') return
    const w = window as unknown as { __auswahlProtokoll?: Record<string, unknown>[] }
    ;(w.__auswahlProtokoll ??= []).push({ zeit: new Date().toISOString(), ...eintrag })
    console.info('[Auswahl]', eintrag)
  } catch { /* Protokoll ist optional */ }
}

function InstancedBauteile({
  type,
  variant = 'default',
  items,
  selectedComponent,
  hoveredId,
  onSelect,
  onKontextmenue,
  onHover,
  measureMode,
  onMeasurePoint,
  placementType,
  onPlacementClick,
}: {
  type: string
  variant?: string
  items: ScaffoldComponent3D[]
  selectedComponent: string | null
  hoveredId: string | null
  onSelect: (id: string | null, shift?: boolean) => void
  onKontextmenue?: (id: string, x: number, y: number) => void
  onHover: (id: string | null) => void
  measureMode?: boolean
  onMeasurePoint?: (point: [number, number, number], componentName?: string) => void
  placementType?: string | null
  onPlacementClick?: (type: string, position: [number, number, number], side: string, levelIndex: number) => void
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null)
  const idsRef = useRef<string[]>([])
  const { invalidate } = useThree()
  const zieh = useContext(ZiehKontext)
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const farbModus = useContext(FarbModusKontext)
  const abbauMarkiert = useContext(AbbauMarkKontext)
  const mehrfach = useContext(MehrfachKontext)
  const gesperrt = useContext(GesperrtKontext)
  const huellenZuerst = useContext(HuellenZuerstKontext)
  const farbTyp = variant === 'tritt' ? 'stair' : type
  const baseColor = useMemo(() => new THREE.Color(farbModus === 'bauteil' ? bauteilFarbe(farbTyp) : farbModus === 'praesentation' && farbTyp !== 'net' && farbTyp !== 'safety_net' ? PRAESENTATION_ROHR : (COLOR_MAP[farbTyp] || '#888888')), [farbTyp, farbModus])
  const optik = useContext(MjOptikKontext)
  const geometry = useMemo(() => getGeometry(type, variant, optik), [type, variant, optik])
  const material = useMemo(() => getMaterial(type, baseColor, farbModus === 'bauteil', variant.startsWith('mjr|')), [type, variant, baseColor, farbModus])
  const tube = isTube(type, variant)
  // Instanz → Bauteil NUR über den ID-Schnappschuss der gezeichneten Matrizen (kein direkter Zugriff über items[index]).
  const itemByIdRef = useRef<Map<string, ScaffoldComponent3D>>(new Map())
  useEffect(() => { itemByIdRef.current = new Map(items.map((c) => [c.id, c])) }, [items])
  const itemVon = useCallback((index: number | undefined): ScaffoldComponent3D | null => {
    const id = loeseInstanz(idsRef.current, index)
    return id ? itemByIdRef.current.get(id) ?? null : null
  }, [])

  // ─── Matrizen setzen (bei Modell-Änderung neu, nicht pro Frame) ───
  useEffect(() => {
    if (!meshRef.current) return
    const mesh = meshRef.current
    // Index → ID genau so festhalten, wie die Matrizen gesetzt werden (Auswahl-Engine, lib/cad/auswahl.ts).
    const ids = baueInstanzIds(items)
    idsRef.current = ids
    mesh.userData.instanzIds = ids
    mesh.userData.bauteilTyp = type
    items.forEach((item, i) => {
      mesh.setMatrixAt(i, instanzMatrix(item, type, tube, dummy))
    })
    mesh.instanceMatrix.needsUpdate = true
    // WICHTIG fürs Anklicken: Der Raycaster prüft zuerst die Hüllkugel/-box der
    // InstancedMesh. Three berechnet sie nur einmal (beim ersten Klick-Test) –
    // danach ist sie veraltet und Klicks gehen an den Bauteilen vorbei.
    mesh.computeBoundingSphere()
    mesh.computeBoundingBox()
    invalidate() // frameloop="demand": Neuzeichnen anstoßen
    // geometry/material gehören in die Abhängigkeiten: Ändert sich eines davon (Wechsel der Darstellung, z. B. Real → Präsentation),
    // baut die 3D-Schicht die Instanzgruppe neu auf – mit leeren Lagen. Ohne erneutes Setzen lägen dann alle Bauteile dieser Gruppe
    // in Einheitsgröße im Ursprung (lange schwarze Stangen quer durchs Bild).
  }, [items, dummy, invalidate, tube, type, geometry, material])

  // ─── Farben nur bei Selection/Hover-Änderung ───
  useEffect(() => {
    if (!meshRef.current) return
    const mesh = meshRef.current
    items.forEach((item, i) => {
      const isSelected = selectedComponent === item.id
      const isHovered = hoveredId === item.id
      const col = baseColor.clone()
      if (gesperrt?.has(item.id)) col.lerp(GESPERRT_FARBE, 0.6)
      if (abbauMarkiert?.has(item.id)) col.set('#dc2626')
      else if (mehrfach?.has(item.id)) col.set('#2563eb')
      else if (isSelected) col.multiplyScalar(1.5).add(new THREE.Color(0.3, 0.3, 0.3))
      else if (isHovered) col.multiplyScalar(1.2)
      mesh.setColorAt(i, col)
    })
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    invalidate()
  }, [items, selectedComponent, hoveredId, baseColor, invalidate, abbauMarkiert, mehrfach, gesperrt, geometry, material])

  const handleClick = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation()
      const getroffen = itemVon(e.instanceId)
      if (!getroffen) return // kein gültiger Treffer: nichts auswählen, nichts raten
      // Klick-Platzierung: Klick-Punkt als Position für das neue Bauteil
      if (placementType && onPlacementClick && e.point) {
        // Seite und Ebene aus der fieldId ableiten
        let side = '' // unbekannt → die Platzierungsregeln nehmen das nächste Feld
        let levelIndex = -1
        if (getroffen.fieldId) {
          const parts = getroffen.fieldId.split('-')
          if (parts.length >= 3) {
            side = parts[1]
            levelIndex = parseInt(parts[2], 10) || 0
          }
        }
        onPlacementClick(placementType, [e.point.x, e.point.y, e.point.z], side, levelIndex)
        return
      }
      // Freie Bemaßung: 3D-Punkt melden statt auswählen
      if (measureMode && onMeasurePoint && e.point) {
        onMeasurePoint([e.point.x, e.point.y, e.point.z], getroffen.name)
        return
      }
      // Auswahl: ALLE Treffer entlang des Strahls (auch aus anderen Bauteil-Gruppen) in die Auswahl-Engine geben.
      const treffer: Treffer[] = []
      for (const h of (e.intersections ?? []) as { object: THREE.Object3D; instanceId?: number; distance: number }[]) {
        const ids = h.object?.userData?.instanzIds as string[] | undefined
        const id = loeseInstanz(ids, h.instanceId)
        if (id) treffer.push({ id, typ: String(h.object.userData.bauteilTyp ?? ''), abstand: h.distance })
      }
      // Alles, was hinter dem Gebäude liegt, ist verdeckt und nicht wählbar (auch nicht per Alt+Klick)
      let verdecktAb = Infinity
      for (const h of (e.intersections ?? []) as { object: THREE.Object3D; distance: number }[]) {
        for (let o: THREE.Object3D | null = h.object; o; o = o.parent) { if (o.userData?.verdecker) { verdecktAb = Math.min(verdecktAb, h.distance); break } }
      }
      const sichtbar = nurSichtbare(treffer, verdecktAb)
      treffer.length = 0
      treffer.push(...sichtbar)
      if (treffer.length === 0) treffer.push({ id: getroffen.id, typ: type, abstand: e.distance ?? 0 })
      const ne = e.nativeEvent as MouseEvent | undefined
      const canvasEl = ne?.target instanceof HTMLCanvasElement ? ne.target : (typeof document !== 'undefined' ? document.querySelector('canvas') : null)
      // Normaler Klick = immer das vorderste tatsächlich getroffene Teil (auch bei wiederholtem Klick auf dieselbe Stelle).
      // Nur Alt+Klick schaltet gezielt zum nächsten dahinterliegenden Teil weiter.
      const id = waehleTreffer(treffer, { aktuell: selectedComponent, weiter: !!ne?.altKey, huellenZuletzt: !huellenZuerst }) ?? getroffen.id
      protokolliereKlick({
        x: ne?.clientX, y: ne?.clientY,
        zeigerNdc: e.pointer ? { x: Math.round(e.pointer.x * 1000) / 1000, y: Math.round(e.pointer.y * 1000) / 1000 } : null,
        erwartetNdc: ne && canvasEl ? zeigerZuNdcImCanvas(ne.clientX, ne.clientY, canvasEl) : null,
        canvas: canvasEl ? { rect: (({ left, top, width, height }) => ({ left, top, width, height }))(canvasEl.getBoundingClientRect()), layout: [canvasEl.offsetWidth, canvasEl.offsetHeight] } : null,
        zoom: typeof document !== 'undefined' ? getComputedStyle(document.querySelector('.os-shell') ?? document.body).getPropertyValue('zoom') : null,
        dpr: typeof window !== 'undefined' ? window.devicePixelRatio : null,
        alt: !!ne?.altKey, aktuellVorher: selectedComponent ?? null, gewaehlt: id, verdecktAb,
        treffer: ((e.intersections ?? []) as { object: THREE.Object3D; instanceId?: number; distance: number }[]).map((h) => ({
          id: loeseInstanz(h.object?.userData?.instanzIds, h.instanceId), typ: String(h.object?.userData?.bauteilTyp ?? (h.object?.userData?.verdecker ? 'gebaeude' : '')), instanceId: h.instanceId ?? null, abstand: Math.round(h.distance * 1000) / 1000,
        })),
      })
      onSelect(id, !!(e.shiftKey ?? ne?.shiftKey))
    },
    [itemVon, onSelect, measureMode, onMeasurePoint, placementType, onPlacementClick, selectedComponent, type, huellenZuerst]
  )

  const handlePointerOver = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation()
      const it = itemVon(e.instanceId)
      if (it) {
        onHover(it.id)
        const verschiebbar = !placementType && !measureMode && !!zieh?.platzierungIdVon(it.id)
        document.body.style.cursor = zieh?.ziehId ? 'grabbing' : verschiebbar ? 'grab' : placementType ? 'cell' : measureMode ? 'crosshair' : 'pointer'
      }
    },
    [itemVon, onHover, zieh, placementType, measureMode]
  )

  // Ziehen beginnen: linke Maustaste auf einem manuell gesetzten Bauteil.
  const handlePointerDown = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (!zieh || placementType || measureMode) return
      if (e.button !== undefined && e.button !== 0) return
      if (e.shiftKey ?? e.nativeEvent?.shiftKey) return // Shift+Klick = Mehrfachauswahl, nicht ziehen
      const it = itemVon(e.instanceId)
      if (!it) return
      const pid = zieh.platzierungIdVon(it.id)
      if (!pid) return
      e.stopPropagation()
      onSelect(it.id)
      zieh.start(pid)
    },
    [zieh, placementType, measureMode, itemVon, onSelect]
  )

  // Beim Ziehen: Maus über einem anderen Gerüstteil → dorthin verschieben.
  // Treffer auf dem gezogenen Bauteil selbst werden ignoriert (sonst springt es).
  const handlePointerMove = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (!zieh?.ziehId) return
      const item = itemVon(e.instanceId)
      if (!item || !e.point) return
      if (zieh.platzierungIdVon(item.id) === zieh.ziehId) return
      // Teile ohne Feldbezug (Fußplatte, Anker, …) zählen auch als Ziel: Seite/Lage kommen dann vom nächsten Feld
      const parts = item.fieldId ? item.fieldId.split('-') : []
      let side = parts.length >= 3 ? parts[1] : ''
      let levelIndex = parts.length >= 3 ? parseInt(parts[2], 10) : -1
      if (isNaN(levelIndex)) { side = ''; levelIndex = -1 }
      e.stopPropagation()
      zieh.bewegen(zieh.ziehId, [e.point.x, e.point.y, e.point.z], side, levelIndex)
    },
    [zieh, itemVon]
  )

  const handlePointerOut = useCallback(() => {
    onHover(null)
    document.body.style.cursor = 'default'
  }, [onHover])

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, items.length]}
      onClick={handleClick}
      onContextMenu={(e: { instanceId?: number; stopPropagation: () => void; nativeEvent?: MouseEvent }) => { const it = itemVon(e.instanceId); if (!it || !onKontextmenue) return; e.stopPropagation(); e.nativeEvent?.preventDefault?.(); onKontextmenue(it.id, e.nativeEvent?.clientX ?? 0, e.nativeEvent?.clientY ?? 0) }}
      onPointerOver={handlePointerOver}
      onPointerOut={handlePointerOut}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      castShadow
      receiveShadow
    />
  )
}

// Transformationsgriff: sitzt in derselben Gruppe wie die Bauteile (gleiches Koordinatensystem, inkl. Hang-Hebung).
// Nach dem Loslassen wird die neue Lage gemeldet; die Seite legt sie als Überlagerung über das Modell, danach sitzt der Griff wieder am Bauteil.
function BauteilGriff({ model, id, griff }: { model: CADModel; id: string; griff: BauteilGriffProps }) {
  const ref = useRef<THREE.Group>(null)
  const { invalidate } = useThree()
  const comp = model.components3D.find((c) => c.id === id)
  if (!comp) return null
  const dreh = griff.modus === 'drehen'
  const schluessel = `${id}|${comp.position.join(',')}|${comp.rotation.join(',')}|${griff.modus}`
  return (
    <>
      <group key={`g-${schluessel}`} ref={ref} position={comp.position} />
      <TransformControls
        key={`t-${schluessel}`}
        object={ref as unknown as React.RefObject<THREE.Object3D>}
        mode={dreh ? 'rotate' : 'translate'}
        space='world'
        size={0.75}
        showX={!dreh}
        showZ={!dreh}
        translationSnap={griff.einrasten ? 0.05 : null}
        rotationSnap={griff.einrasten ? (15 * Math.PI) / 180 : null}
        onMouseUp={() => {
          const g = ref.current
          if (!g) return
          // Winkel aus der Quaternion: der Euler-Winkel y reicht nur von −90° bis +90° (135° käme als 45° an)
          griff.onAendern(id, [g.position.x, g.position.y, g.position.z], dreh ? hochachsenWinkelGrad(g.quaternion) : 0)
          invalidate()
        }}
      />
    </>
  )
}

// Anschlusspunkte des gewählten Bauteils (orange) und der Bauteile in 3 m Umkreis (grau). Abgeleitete Punkte, keine Herstellerdaten.
function AnschlussMarker({ model, id }: { model: CADModel; id: string }) {
  const { invalidate } = useThree()
  const comp = model.components3D.find((c) => c.id === id)
  const geo = useMemo(() => {
    if (!comp) return null
    const eigene = anschlussPunkte(comp).map((p) => p.pos)
    const nachbarn = model.components3D
      .filter((c) => c.id !== id && Math.hypot(c.position[0] - comp.position[0], c.position[1] - comp.position[1], c.position[2] - comp.position[2]) < 3)
      .flatMap((c) => anschlussPunkte(c).map((p) => p.pos))
    const mk = (l: number[][]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(l.flat()), 3)); return g }
    return { eigene: mk(eigene), nachbarn: mk(nachbarn) }
  }, [model, id, comp])
  useEffect(() => { invalidate() }, [geo, invalidate])
  if (!geo) return null
  return (
    <group userData={{ ohneRahmen: true }}>
      <points geometry={geo.nachbarn}><pointsMaterial color='#6b7280' size={5} sizeAttenuation={false} depthTest={false} /></points>
      <points geometry={geo.eigene}><pointsMaterial color='#f59e0b' size={8} sizeAttenuation={false} depthTest={false} /></points>
    </group>
  )
}

// ═══════════════════════════════════════════════════════════
// ALLE BAUTEILE (Gruppierung nach Typ) – mit memo()
// ═══════════════════════════════════════════════════════════
// ─── Statik-Ansicht: Gerüst als Stabwerk (Linien, Knoten, Dreiecke) ───
// Nur Geometrie aus den Bauteil-Maßen (siehe lib/cad/stabwerk.ts), keine Statik-Aussage.
const Stabwerk3D = memo(function Stabwerk3D({ components, visibleTypes }: { components: ScaffoldComponent3D[]; visibleTypes: Record<string, boolean> }) {
  const { invalidate } = useThree()
  const werk = useMemo(
    () => baueStabwerk(components.filter((c) => visibleTypes[istTreppenstufe(c) ? 'stair' : c.type] !== false)),
    [components, visibleTypes],
  )
  const linien = useMemo(() => {
    const pos = new Float32Array(werk.staebe.length * 6)
    const farbe = new Float32Array(werk.staebe.length * 6)
    const c = new THREE.Color()
    werk.staebe.forEach((st, i) => {
      pos.set([...st.a, ...st.b], i * 6)
      c.set(STAB_FARBEN[st.art as StabArt])
      farbe.set([c.r, c.g, c.b, c.r, c.g, c.b], i * 6)
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.BufferAttribute(farbe, 3))
    return g
  }, [werk])
  const punkte = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(werk.knoten.flat()), 3))
    return g
  }, [werk])
  const flaeche = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(werk.flaechen), 3))
    return g
  }, [werk])
  useEffect(() => { invalidate() }, [werk, invalidate])
  return (
    <group>
      <mesh geometry={flaeche}><meshBasicMaterial color="#f59e0b" transparent opacity={0.22} side={THREE.DoubleSide} depthWrite={false} /></mesh>
      <lineSegments geometry={linien}><lineBasicMaterial vertexColors /></lineSegments>
      <points geometry={punkte}><pointsMaterial color="#374151" size={2} sizeAttenuation={false} /></points>
    </group>
  )
})

const AllScaffoldComponents = memo(function AllScaffoldComponents({
  components,
  visibleTypes,
  selectedComponent,
  onSelectComponent,
  onKontextmenue,
  lodLevel,
  hiddenSides,
  hiddenLevels,
  seitenVonFeld,
  measureMode,
  onMeasurePoint,
  placementType,
  onPlacementClick,
}: {
  components: ScaffoldComponent3D[]
  visibleTypes: Record<string, boolean>
  selectedComponent: string | null
  onSelectComponent: (id: string | null, shift?: boolean) => void
  onKontextmenue?: (id: string, x: number, y: number) => void
  lodLevel: 0 | 1 | 2
  hiddenSides?: Set<string>
  hiddenLevels?: Set<number>
  /** Umriss-Modus: Feld-ID → Kanten-Schlüssel ("k0" …), für das Ausblenden einzelner Kanten */
  seitenVonFeld?: Map<string, string>
  measureMode?: boolean
  onMeasurePoint?: (point: [number, number, number], componentName?: string) => void
  placementType?: string | null
  onPlacementClick?: (type: string, position: [number, number, number], side: string, levelIndex: number) => void
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const optik = useContext(MjOptikKontext)

  // NEU: LOD (Level of Detail) – bei größerer Kameradistanz werden
  // Bauteile mit viel Instanzen, aber wenig visuellem Gewicht aus der
  // Nähe (Kupplungen, Lastverteilplatten, Netze) ausgeblendet. Reine
  // Zeichenlast-Reduktion, keine Geometrie-Vereinfachung nötig, da die
  // Grundformen ohnehin schon einfache Primitive sind (siehe getGeometry).
  const LOD_AUSBLENDEN: Record<number, string[]> = {
    0: [],
    1: ['coupling'],
    2: ['coupling', 'load_plate', 'net', 'safety_net', 'protection_roof'],
  }

  const grouped = useMemo(() => {
    const doppelt = findeDoppelteIds(components)
    if (doppelt.length) console.error(`[CAD] Doppelte Bauteil-IDs – eindeutige Auswahl nicht möglich: ${doppelt.slice(0, 5).join(', ')}`)
    const ausgeblendet = new Set(LOD_AUSBLENDEN[lodLevel] || [])
    // Gruppiert nach Typ UND Bauform (z. B. Geländer 'rail' vs. 'post'),
    // damit jede Gruppe mit EINER Geometrie als InstancedMesh gezeichnet wird.
    const groups: Record<string, { type: string; variant: string; items: ScaffoldComponent3D[] }> = {}
    components.forEach((comp) => {
      const filterTyp = istTreppenstufe(comp) ? 'stair' : comp.type
      if (visibleTypes[filterTyp] === false) return
      // Manuell gesetzte Bauteile nie per LOD ausblenden – sonst „passiert nichts“, sobald die Kamera weit weg ist.
      if (ausgeblendet.has(filterTyp) && !comp.id.startsWith('manual-')) return
      // NEU (Ebenen/Layers): Bauteil nach Seite/Lage filtern.
      // fieldId-Format: "field-{side}-{levelIndex}-{fieldIndex}"
      // Bauteile OHNE fieldId (globale Anker, Dächer etc.) passieren immer.
      if (comp.fieldId && (hiddenSides?.size || hiddenLevels?.size)) {
        const parts = comp.fieldId.split('-') // ["field", side, levelIndex, fieldIndex]
        if (parts.length >= 3) {
          const side = seitenVonFeld?.get(comp.fieldId) ?? parts[1]
          const levelIdx = parseInt(parts[2], 10)
          if (hiddenSides?.has(side)) return
          if (!isNaN(levelIdx) && hiddenLevels?.has(levelIdx)) return
        }
      }
      const variant = getVariant(comp, optik)
      const key = `${comp.type}|${variant}`
      if (!groups[key]) groups[key] = { type: comp.type, variant, items: [] }
      groups[key].items.push(comp)
    })
    return groups
  }, [components, visibleTypes, lodLevel, hiddenSides, hiddenLevels, seitenVonFeld, optik])

  // Kanten-Bauteile (aus denselben gefilterten Gruppen → Ebenen-/Typ-Filter
  // und LOD gelten automatisch auch für die Linien).
  const edgeItems = useMemo(
    () => Object.values(grouped).filter((g) => EDGE_TYPES.has(g.type)).flatMap((g) => g.items),
    [grouped]
  )

  return (
    <group>
      <ScaffoldEdges items={edgeItems} />
      {Object.values(grouped).filter((g) => g.type === 'elevator').flatMap((g) => g.items).map((c) => (
        <Aufzug3D key={c.id} comp={c} />
      ))}
      {Object.entries(grouped).filter(([, g]) => g.type !== 'elevator').map(([key, { type, variant, items }]) => (
        <InstancedBauteile
          key={key}
          type={type}
          variant={variant}
          items={items}
          selectedComponent={selectedComponent}
          hoveredId={hoveredId}
          onSelect={onSelectComponent}
          onKontextmenue={onKontextmenue}
          onHover={setHoveredId}
          measureMode={measureMode}
          onMeasurePoint={onMeasurePoint}
          placementType={placementType}
          onPlacementClick={onPlacementClick}
        />
      ))}
    </group>
  )
})

// ═══════════════════════════════════════════════════════════
// GEBÄUDE – jetzt mit echten Fenstern, Türen, Balkonen (CAD v4)
// Das Gebäude steht mit seiner Vorderseite bei z = -w/2 - 0.5,
// das Gerüst davor. Merkmale werden je Fassadenseite auf die
// jeweilige Außenfläche gesetzt.
// ═══════════════════════════════════════════════════════════

// NEU: echte, pro Dachform unterschiedliche Geometrie (vorher: IMMER
// derselbe Kegel, unabhängig von der gewählten Dachform). Satteldach/
// Pultdach als geneigte Kastenflächen (einfache, robuste Geometrie +
// Rotation statt Extrude – leichter nachvollziehbar korrekt zu bauen).
// Walmdach/Mansardendach bleiben als Kegel-Näherung (für ein Walmdach
// optisch bereits recht plausibel).
function WalmdachMesh({ laengeM, breiteM, roofH }: { laengeM: number; breiteM: number; roofH: number }) {
  const praes = useContext(FarbModusKontext) === 'praesentation'
  const geometrie = useMemo(() => {
    const hl = laengeM / 2, hb = breiteM / 2
    const r = Math.abs(hl - hb) // halbe Firstlänge
    const laengsFirst = hl >= hb
    const fa: [number, number, number] = laengsFirst ? [-r, roofH, 0] : [0, roofH, -r]
    const fb: [number, number, number] = laengsFirst ? [r, roofH, 0] : [0, roofH, r]
    const e1: [number, number, number] = [-hl, 0, -hb], e2: [number, number, number] = [hl, 0, -hb], e3: [number, number, number] = [hl, 0, hb], e4: [number, number, number] = [-hl, 0, hb]
    // Flächen gegen den Uhrzeigersinn von außen gesehen
    const tris: [number, number, number][][] = laengsFirst
      ? [[e4, e3, fb], [e4, fb, fa], [e2, e1, fa], [e2, fa, fb], [e1, e4, fa], [e3, e2, fb]]
      : [[e4, e3, fb], [e4, fb, fa], [e2, e1, fa], [e2, fa, fb], [e1, e4, fa], [e3, e2, fb]]
    const pos: number[] = []
    for (const t of tris) for (const v of t) pos.push(...v)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.computeVertexNormals()
    return g
  }, [laengeM, breiteM, roofH])
  useEffect(() => () => geometrie.dispose(), [geometrie])
  return (
    <mesh geometry={geometrie} castShadow>
      <DachMaterial praes={praes} doubleSide />
    </mesh>
  )
}

// Präsentationsmodus: Wand = Backstein (Weltkoordinaten), Dach = Schiefer; sonst die bisherigen Materialien.
function WandMaterial({ praes, putz = true, doubleSide = false }: { praes: boolean; putz?: boolean; doubleSide?: boolean }) {
  const backstein = useMemo(() => (praes ? baueBacksteinMaterial(doubleSide) : null), [praes, doubleSide])
  useEffect(() => () => { backstein?.dispose() }, [backstein])
  if (backstein) return <primitive object={backstein} attach="material" />
  if (!putz) return <meshStandardMaterial color={GEBAEUDE_FARBEN.wand} roughness={0.9} side={doubleSide ? THREE.DoubleSide : THREE.FrontSide} />
  return <meshStandardMaterial color={GEBAEUDE_FARBEN.wand} roughness={0.9} map={getPutzTex()} bumpMap={getPutzTex()} bumpScale={0.12} side={doubleSide ? THREE.DoubleSide : THREE.FrontSide} />
}

function DachMaterial({ praes, doubleSide = false }: { praes: boolean; doubleSide?: boolean }) {
  if (praes) return <meshStandardMaterial color="#ffffff" map={getSchieferTex()} roughness={0.8} side={doubleSide ? THREE.DoubleSide : THREE.FrontSide} />
  return <meshStandardMaterial color={GEBAEUDE_FARBEN.dach} roughness={0.9} side={doubleSide ? THREE.DoubleSide : THREE.FrontSide} />
}

/** Turmhaube (Zwiebel mit Laterne): Drehkörper aus dem Profil, nur Ansicht */
function HaubeMesh({ form }: { form: keyof typeof HAUBEN_PROFIL }) {
  const praes = useContext(FarbModusKontext) === 'praesentation'
  const geo = useMemo(() => {
    const pts = HAUBEN_PROFIL[form].map(([h, r]) => new THREE.Vector2(r, h))
    return new THREE.LatheGeometry(pts, 32)
  }, [form])
  useEffect(() => () => geo.dispose(), [geo])
  return (
    <mesh geometry={geo} castShadow>
      <DachMaterial praes={praes} doubleSide />
    </mesh>
  )
}

function RoofMesh({ roofForm, laengeM, breiteM, roofH }: { roofForm: string; laengeM: number; breiteM: number; roofH: number }) {
  const praes = useContext(FarbModusKontext) === 'praesentation'
  if (roofForm === 'kein' || roofForm === 'flachdach' || roofH <= 0) return null

  if (roofForm === 'satteldach') {
    const halbeBreite = breiteM / 2
    const hangLaenge = Math.sqrt(halbeBreite * halbeBreite + roofH * roofH)
    const neigungRad = Math.atan2(roofH, halbeBreite)
    const dicke = 0.08
    return (
      <group>
        {[1, -1].map((seite) => (
          <mesh key={seite} position={[0, roofH / 2, (seite * halbeBreite) / 2]} rotation={[seite * neigungRad, 0, 0]} castShadow>
            <boxGeometry args={[laengeM, dicke, hangLaenge]} />
            <DachMaterial praes={praes} />
          </mesh>
        ))}
      </group>
    )
  }

  if (roofForm === 'pultdach') {
    const hangLaenge = Math.sqrt(breiteM * breiteM + roofH * roofH)
    const neigungRad = Math.atan2(roofH, breiteM)
    return (
      <mesh position={[0, roofH / 2, 0]} rotation={[neigungRad, 0, 0]} castShadow>
        <boxGeometry args={[laengeM, 0.08, hangLaenge]} />
        <DachMaterial praes={praes} />
      </mesh>
    )
  }

  // Walmdach: echtes Walmdach (vier gleich geneigte Flächen; bei quadratischer
  // Grundfläche eine Pyramide, z. B. Turmhelm).
  if (roofForm === 'walmdach') return <WalmdachMesh laengeM={laengeM} breiteM={breiteM} roofH={roofH} />

  // Mansardendach / Fallback: Kegel-Näherung (unverändert
  // zum bisherigen Verhalten).
  return (
    <mesh position={[0, roofH / 2, 0]} castShadow>
      <coneGeometry args={[Math.max(laengeM, breiteM) / 2 * 0.95, roofH, 4]} />
      <DachMaterial praes={praes} />
    </mesh>
  )
}

/** Gestuftes Gebäude aus bestätigten Geschossen: jedes Geschoss als Körper von der Talsohle bis zu seiner Oberkante (Rücksprünge bleiben sichtbar). */
/** Untergeschoss aus dem Plan (nur Darstellung): Holzfassade von der Talsohle bis zur Erdgeschoss-Fußbodenhöhe. */
function UntergeschossKoerper({ punkte, untenM }: { punkte: { x: number; z: number }[]; untenM: number }) {
  const geo = useMemo(() => {
    const form = new THREE.Shape(punkte.map((p) => new THREE.Vector2(p.x, -p.z)))
    const g = new THREE.ExtrudeGeometry(form, { depth: untenM, bevelEnabled: false })
    g.rotateX(-Math.PI / 2)
    g.translate(0, -untenM, 0)
    return g
  }, [punkte, untenM])
  useEffect(() => () => geo.dispose(), [geo])
  return (
    <mesh geometry={geo} castShadow receiveShadow>
      <meshStandardMaterial color="#6b4426" roughness={0.85} />
    </mesh>
  )
}

function GeschossKoerper({ geschosse, untenM = 0 }: { geschosse: { name: string; obenM: number; umriss: { x: number; z: number }[] }[]; untenM?: number }) {
  const praes = useContext(FarbModusKontext) === 'praesentation'
  const geometrie = useMemo(() => {
    const teile = geschosse.map((g) => {
      const form = new THREE.Shape(g.umriss.map((p) => new THREE.Vector2(p.x, -p.z)))
      const q = new THREE.ExtrudeGeometry(form, { depth: g.obenM + untenM, bevelEnabled: false })
      q.rotateX(-Math.PI / 2)
      if (untenM) q.translate(0, -untenM, 0)
      const n = q.toNonIndexed(); n.deleteAttribute('uv'); n.deleteAttribute('normal')
      return n
    })
    const alle = mergeGeometries(teile)
    alle?.computeVertexNormals()
    return alle ?? teile[0]
  }, [geschosse, untenM])
  useEffect(() => () => geometrie.dispose(), [geometrie])
  return (
    <mesh geometry={geometrie} castShadow receiveShadow>
      <Edges threshold={15} color="#8f8676" />
      <WandMaterial praes={praes} putz={false} doubleSide />
    </mesh>
  )
}

/** Vieleck um d Meter nach außen versetzt (Gehrung an den Ecken); Orientierung wird erkannt. Nur Darstellung. */
function versetzterUmriss(punkte: { x: number; z: number }[], d: number): { x: number; z: number }[] {
  let a2 = 0
  punkte.forEach((p, i) => { const q = punkte[(i + 1) % punkte.length]; a2 += p.x * q.z - q.x * p.z })
  const s = a2 > 0 ? 1 : -1 // Vorzeichen so, dass die Normale nach außen zeigt
  const n = punkte.length
  return punkte.map((p, i) => {
    const v = punkte[(i - 1 + n) % n], w = punkte[(i + 1) % n]
    const nrm = (a: { x: number; z: number }, b: { x: number; z: number }) => { const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; return { x: s * dz / l, z: -s * dx / l } }
    const n1 = nrm(v, p), n2 = nrm(p, w)
    const bx = n1.x + n2.x, bz = n1.z + n2.z
    const k = 1 + n1.x * n2.x + n1.z * n2.z
    return k < 0.2 ? { x: p.x + n1.x * d, z: p.z + n1.z * d } : { x: p.x + bx * d / k, z: p.z + bz * d / k }
  })
}

/** Sockel und Traufgesims entlang des Umrisses (nur Darstellung, keine Mengen). */
function UmrissGesimse({ punkte, hoeheM }: { punkte: { x: number; z: number }[]; hoeheM: number }) {
  const geo = useMemo(() => {
    if (!(hoeheM > 2.5)) return null
    const ring = (d: number, h: number, y0: number) => {
      const o = versetzterUmriss(punkte, d)
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(o.map((q) => new THREE.Vector2(q.x, -q.z))), { depth: h, bevelEnabled: false })
      g.rotateX(-Math.PI / 2); g.translate(0, y0, 0)
      return g
    }
    const sockelH = Math.min(0.6, hoeheM * 0.08), gesH = Math.min(0.22, hoeheM * 0.03)
    return { sockel: ring(0.06, sockelH, 0), gesims: ring(0.16, gesH, hoeheM - gesH) }
  }, [punkte, hoeheM])
  useEffect(() => () => { geo?.sockel.dispose(); geo?.gesims.dispose() }, [geo])
  if (!geo) return null
  return (
    <group>
      <mesh geometry={geo.sockel} receiveShadow><meshStandardMaterial color="#8d8679" roughness={0.95} side={THREE.DoubleSide} /></mesh>
      <mesh geometry={geo.gesims} castShadow><meshStandardMaterial color="#ddd6c8" roughness={0.85} side={THREE.DoubleSide} /></mesh>
    </group>
  )
}

/**
 * Pultdach über einem Gebäude mit Umriss (nur Darstellung): geneigte Dachplatte mit Überstand über dem Umschließenden des Umrisses,
 * darunter ein Keil in Wandfarbe zwischen Traufe (niedrige Seite) und Dachunterseite. Die Wände enden an der Traufe.
 * Koordinaten wie der Umriss (Szene). niedrig = Seite mit der niedrigen Traufe.
 */
function UmrissPultdach({ punkte, traufeM, firstM, niedrig, ueberstandM = 0.9, dickeM = 0.3 }: {
  punkte: { x: number; z: number }[]; traufeM: number; firstM: number; niedrig: 'front' | 'back' | 'left' | 'right'; ueberstandM?: number; dickeM?: number
}) {
  const praes = useContext(FarbModusKontext) === 'praesentation'
  const geo = useMemo(() => {
    const xs = punkte.map((q) => q.x), zs = punkte.map((q) => q.z)
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs)
    const laengs = niedrig === 'front' || niedrig === 'back' // Gefälle entlang z
    const D = laengs ? z1 - z0 : x1 - x0 // Länge des Gefälles
    const V = laengs ? x1 - x0 : z1 - z0 // Breite quer dazu
    const rise = firstM - traufeM
    const top = (u: number) => traufeM + (rise * u) / D
    // u = 0 an der niedrigen Traufe, wächst zur hohen Seite; v quer dazu
    const abbilden = (u: number, y: number, v: number): [number, number, number] => {
      if (niedrig === 'front') return [x0 + v, y, z1 - u]
      if (niedrig === 'back') return [x0 + v, y, z0 + u]
      if (niedrig === 'right') return [x1 - u, y, z0 + v]
      return [x0 + u, y, z0 + v]
    }
    const prisma = (profil: [number, number][], v0: number, v1: number) => {
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(profil.map(([u, y]) => new THREE.Vector2(u, y))), { depth: v1 - v0, bevelEnabled: false })
      const pos = g.attributes.position
      for (let i = 0; i < pos.count; i++) { const [a, b, c] = abbilden(pos.getX(i), pos.getY(i), v0 + pos.getZ(i)); pos.setXYZ(i, a, b, c) }
      g.computeVertexNormals()
      return g
    }
    const o = ueberstandM
    const platte = prisma([[-o, top(-o) - dickeM], [D + o, top(D + o) - dickeM], [D + o, top(D + o)], [-o, top(-o)]], -o, V + o)
    const keil = prisma([[0, traufeM], [D, traufeM], [D, top(D) - dickeM], [0, top(0) - dickeM]], 0, V)
    return { platte, keil }
  }, [punkte, traufeM, firstM, niedrig, ueberstandM, dickeM])
  useEffect(() => () => { geo.platte.dispose(); geo.keil.dispose() }, [geo])
  return (
    <group>
      <mesh geometry={geo.keil} castShadow receiveShadow><WandMaterial praes={praes} putz={false} doubleSide /></mesh>
      <mesh geometry={geo.platte} castShadow receiveShadow><meshStandardMaterial color="#e4e1da" roughness={0.9} side={THREE.DoubleSide} /></mesh>
    </group>
  )
}

/** Abstand eines Punktes zum Rand eines Vielecks (Umriss), in m */
function abstandZumUmriss(px: number, pz: number, punkte: { x: number; z: number }[]): number {
  let best = Infinity
  punkte.forEach((a, i) => {
    const b = punkte[(i + 1) % punkte.length]
    const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz
    const t = l2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / l2))
    best = Math.min(best, Math.hypot(px - (a.x + t * dx), pz - (a.z + t * dz)))
  })
  return best
}

/** Grundgrenze aus dem Plan (nur Darstellung, eigenes Objekt – keine Gerüstlage): schmale graue Linie am Boden, folgt dem Gelände. */
function Grundgrenze3D({ linien, building, imHang }: { linien: { x1: number; z1: number; x2: number; z2: number }[]; building: CADModel['building']; imHang: boolean }) {
  const hoeheBei = useMemo(() => (imHang ? gelaendeHoeheFn(building) : () => 0), [building, imHang])
  const buehne = useContext(BuehneKontext)
  const geo = useMemo(() => {
    const pos: number[] = []
    const b = GRUNDGRENZE_HALBE_BREITE_M
    for (const l of linien) {
      const dx = l.x2 - l.x1, dz = l.z2 - l.z1, len = Math.hypot(dx, dz)
      if (!(len > 0.01)) continue
      const nx = (-dz / len) * b, nz = (dx / len) * b
      const y1 = hoeheBei(l.x1, l.z1) + 0.06, y2 = hoeheBei(l.x2, l.z2) + 0.06
      const a = [l.x1 + nx, y1, l.z1 + nz], c = [l.x1 - nx, y1, l.z1 - nz], d = [l.x2 - nx, y2, l.z2 - nz], e = [l.x2 + nx, y2, l.z2 + nz]
      pos.push(...a, ...c, ...d, ...a, ...d, ...e)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    return g
  }, [linien, hoeheBei])
  useEffect(() => () => geo.dispose(), [geo])
  return <mesh geometry={geo} renderOrder={2}><meshBasicMaterial color={buehne.grundgrenze} side={THREE.DoubleSide} /></mesh>
}

/** Terrassen und Balkone aus dem Plan (nur Darstellung): Platte auf Geschosshöhe, Geländer (1,0 m) an den Seiten, die nicht an der Gebäudewand liegen. */
function Terrassen3D({ terrassen, umriss }: { terrassen: { ebene: number; x0: number; z0: number; x1: number; z1: number; bottomY: number }[]; umriss: { x: number; z: number }[] }) {
  return (
    <group>
      {terrassen.map((t, i) => {
        const w = t.x1 - t.x0, d = t.z1 - t.z0, cx = (t.x0 + t.x1) / 2, cz = (t.z0 + t.z1) / 2
        const seiten: { mx: number; mz: number; laenge: number; quer: boolean }[] = [
          { mx: cx, mz: t.z0, laenge: w, quer: false }, { mx: cx, mz: t.z1, laenge: w, quer: false },
          { mx: t.x0, mz: cz, laenge: d, quer: true }, { mx: t.x1, mz: cz, laenge: d, quer: true },
        ]
        const frei = seiten.filter((s) => abstandZumUmriss(s.mx, s.mz, umriss) > 0.4)
        return (
          <group key={i}>
            <mesh position={[cx, t.bottomY - 0.17, cz]} castShadow receiveShadow>
              <boxGeometry args={[w, 0.34, d]} />
              <meshStandardMaterial color="#c9a46a" roughness={0.85} />
            </mesh>
            {frei.map((s, j) => {
              const pfosten = Math.max(2, Math.round(s.laenge / 1.1) + 1)
              return (
                <group key={j}>
                  <mesh position={[s.mx, t.bottomY + 1.0, s.mz]} castShadow>
                    <boxGeometry args={s.quer ? [0.06, 0.06, s.laenge] : [s.laenge, 0.06, 0.06]} />
                    <meshStandardMaterial color="#3d4147" roughness={0.5} metalness={0.4} />
                  </mesh>
                  <mesh position={[s.mx, t.bottomY + 0.5, s.mz]}>
                    <boxGeometry args={s.quer ? [0.02, 0.9, s.laenge] : [s.laenge, 0.9, 0.02]} />
                    <meshStandardMaterial color="#6e7378" roughness={0.6} transparent opacity={0.35} />
                  </mesh>
                  {Array.from({ length: pfosten }, (_, k) => {
                    const o = -s.laenge / 2 + (s.laenge * k) / (pfosten - 1)
                    return (
                      <mesh key={k} position={s.quer ? [s.mx, t.bottomY + 0.5, s.mz + o] : [s.mx + o, t.bottomY + 0.5, s.mz]}>
                        <boxGeometry args={[0.05, 1.0, 0.05]} />
                        <meshStandardMaterial color="#3d4147" roughness={0.5} metalness={0.4} />
                      </mesh>
                    )
                  })}
                </group>
              )
            })}
          </group>
        )
      })}
    </group>
  )
}

/**
 * Dach und Giebelwände über der Traufe aus Flächenpolygonen (z. B. amtliches 3D-Gebäudemodell), nur Darstellung.
 * Jede Fläche wird in ihrer Ebene trianguliert (Projektion auf die Achsenebene mit der größten Normalen).
 */
function UmrissOberbau({ flaechen }: { flaechen: { art: 'dach' | 'wand'; p: [number, number, number][] }[] }) {
  const praes = useContext(FarbModusKontext) === 'praesentation'
  const geo = useMemo(() => {
    const bau = (art: 'dach' | 'wand') => {
      const pos: number[] = []
      for (const f of flaechen) {
        if (f.art !== art || f.p.length < 3) continue
        let nx = 0, ny = 0, nz = 0
        for (let i = 0; i < f.p.length; i++) {
          const [x1, y1, z1] = f.p[i], [x2, y2, z2] = f.p[(i + 1) % f.p.length]
          nx += (y1 - y2) * (z1 + z2); ny += (z1 - z2) * (x1 + x2); nz += (x1 - x2) * (y1 + y2)
        }
        const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz)
        const proj = (q: [number, number, number]) => (az >= ax && az >= ay ? new THREE.Vector2(q[0], q[1]) : ax >= ay ? new THREE.Vector2(q[1], q[2]) : new THREE.Vector2(q[0], q[2]))
        const tri = THREE.ShapeUtils.triangulateShape(f.p.map(proj), [])
        for (const t of tri) for (const i of t) pos.push(...f.p[i])
      }
      if (!pos.length) return null
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      g.computeVertexNormals()
      return g
    }
    return { dach: bau('dach'), wand: bau('wand') }
  }, [flaechen])
  useEffect(() => () => { geo.dach?.dispose(); geo.wand?.dispose() }, [geo])
  return (
    <group>
      {geo.dach && <mesh geometry={geo.dach} castShadow receiveShadow><DachMaterial praes={praes} doubleSide /></mesh>}
      {geo.wand && <mesh geometry={geo.wand} castShadow receiveShadow><WandMaterial praes={praes} putz={false} doubleSide /></mesh>}
    </group>
  )
}

/** Gebäude mit Umriss: Vieleck-Grundfläche, nach oben gezogen (flaches Dach). */
function UmrissGebaeude({ punkte, heightM, kantenHoeheM, untenM = 0 }: { punkte: { x: number; z: number }[]; heightM: number; kantenHoeheM?: number[]; untenM?: number }) {
  const praes = useContext(FarbModusKontext) === 'praesentation'
  const geometrie = useMemo(() => {
    // Shape liegt in der x/y-Ebene; nach dem Drehen um -90° um x wird shape-y zu -z.
    // Darum die z-Werte negiert eintragen, dann landen die Punkte bei (x, z).
    const form = new THREE.Shape(punkte.map((p) => new THREE.Vector2(p.x, -p.z)))
    // Eigene Höhe je Kante: Körper bis zur niedrigsten Kante, höhere Kanten bekommen eine Wandfläche darüber
    const hat = !!kantenHoeheM && kantenHoeheM.length === punkte.length && kantenHoeheM.every((h) => h > 0)
    const tief = hat ? Math.min(...kantenHoeheM!) : heightM
    const g = new THREE.ExtrudeGeometry(form, { depth: tief + untenM, bevelEnabled: false })
    g.rotateX(-Math.PI / 2)
    if (untenM) g.translate(0, -untenM, 0) // am Hang bis zur Talsohle hinunter
    if (!hat) return g
    const pos: number[] = []
    punkte.forEach((a, i) => {
      const b = punkte[(i + 1) % punkte.length]
      const h = kantenHoeheM![i]
      if (h <= tief + 1e-6) return
      pos.push(a.x, tief, a.z, b.x, tief, b.z, b.x, h, b.z, a.x, tief, a.z, b.x, h, b.z, a.x, h, a.z)
    })
    if (!pos.length) return g
    const w = new THREE.BufferGeometry()
    w.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    w.computeVertexNormals()
    const alle = mergeGeometries([g.toNonIndexed(), w.toNonIndexed()].map((q) => { q.deleteAttribute('uv'); q.deleteAttribute('normal'); return q }))
    alle?.computeVertexNormals()
    return alle ?? g
  }, [punkte, heightM, kantenHoeheM, untenM])
  useEffect(() => () => geometrie.dispose(), [geometrie])
  return (
    <mesh geometry={geometrie} castShadow receiveShadow>
      <Edges threshold={15} color="#8f8676" />
      <WandMaterial praes={praes} putz={false} doubleSide />
    </mesh>
  )
}

function FassadenMerkmal({ f, pos, rot }: { f: BuildingFeature3D; pos: [number, number, number]; rot: [number, number, number] }) {
  if (f.type === 'balcony') {
    return (
      <group key={f.id} position={pos} rotation={rot}>
        {/* Balkonplatte */}
        <mesh position={[0, -f.heightM / 2 + 0.08, 0]} castShadow>
          <boxGeometry args={[f.widthM, 0.16, f.depthM]} />
          <meshStandardMaterial color={f.modus === 'ausgespart' ? '#d6a5a5' : '#b8b0a4'} roughness={0.9} />
        </mesh>
        {/* Brüstung */}
        <mesh position={[0, 0.05, f.depthM / 2 - 0.03]}>
          <boxGeometry args={[f.widthM, f.heightM - 0.2, 0.06]} />
          <meshStandardMaterial color="#7a8290" roughness={0.6} metalness={0.3} />
        </mesh>
      </group>
    )
  }
  const istTuer = f.type === 'door'
  return (
    <group key={f.id} position={pos} rotation={rot}>
      {/* Scheibe bzw. Türblatt (dunkel, spiegelnd) – vor der Wand, nicht vom Rahmen verdeckt */}
      <mesh position={[0, 0, 0.03]}>
        <boxGeometry args={[f.widthM, f.heightM, 0.04]} />
        <meshStandardMaterial color={istTuer ? '#5a4332' : '#3d5266'} roughness={istTuer ? 0.7 : 0.12} metalness={istTuer ? 0.05 : 0.6} />
      </mesh>
      {/* Rahmen: vier Leisten um die Scheibe, stehen vor der Scheibe */}
      {[
        { p: [0, f.heightM / 2 + 0.04, 0.055], a: [f.widthM + 0.16, 0.08, 0.05] },
        { p: [0, -f.heightM / 2 - 0.04, 0.055], a: [f.widthM + 0.16, 0.08, 0.05] },
        { p: [-f.widthM / 2 - 0.04, 0, 0.055], a: [0.08, f.heightM, 0.05] },
        { p: [f.widthM / 2 + 0.04, 0, 0.055], a: [0.08, f.heightM, 0.05] },
      ].map((r, i) => (
        <mesh key={i} position={r.p as [number, number, number]}>
          <boxGeometry args={r.a as [number, number, number]} />
          <meshStandardMaterial color="#f4f1ea" roughness={0.6} />
        </mesh>
      ))}
      {/* Fensterbank bzw. Türvordach mit Stufe */}
      {!istTuer && (
        <mesh position={[0, -f.heightM / 2 - 0.06, 0.07]} castShadow>
          <boxGeometry args={[f.widthM + 0.22, 0.05, 0.16]} />
          <meshStandardMaterial color="#cfc8ba" roughness={0.8} />
        </mesh>
      )}
      {istTuer && (
        <>
          <mesh position={[0, f.heightM / 2 + 0.12, 0.3]} castShadow>
            <boxGeometry args={[f.widthM + 0.5, 0.07, 0.62]} />
            <meshStandardMaterial color="#6e7378" roughness={0.6} metalness={0.2} />
          </mesh>
          <mesh position={[0, -f.heightM / 2 + 0.05, 0.22]} receiveShadow>
            <boxGeometry args={[f.widthM + 0.3, 0.1, 0.4]} />
            <meshStandardMaterial color="#9a958b" roughness={0.95} />
          </mesh>
        </>
      )}
      {/* Fensterkreuz */}
      {!istTuer && (
        <>
          <mesh position={[0, 0, 0.06]}><boxGeometry args={[0.05, f.heightM, 0.03]} /><meshStandardMaterial color="#f4f1ea" /></mesh>
          <mesh position={[0, 0, 0.06]}><boxGeometry args={[f.widthM, 0.05, 0.03]} /><meshStandardMaterial color="#f4f1ea" /></mesh>
        </>
      )}
    </group>
  )
}

/** Lage einer Tür am gestuften Gebäude (gerade Höhenstufen), in den Koordinaten der Gebäudegruppe. null = liegt in keinem Abschnitt. */
export function tuerPlatzierungGestuft(
  f: { side: 'front' | 'back' | 'left' | 'right'; offsetAlongM: number; bottomY: number; heightM: number },
  segmente: { mitteX: number; mitteZ: number; laengeM: number; tiefeM?: number; versatzM?: number }[],
  gesamtL: number,
  standardTiefeM: number,
): { pos: [number, number, number]; rot: [number, number, number] } | null {
  const y = f.bottomY + f.heightM / 2
  const zMitte = (sg: (typeof segmente)[number]) => sg.mitteZ + (sg.versatzM ?? 0)
  const tiefe = (sg: (typeof segmente)[number]) => sg.tiefeM ?? standardTiefeM
  if (f.side === 'front' || f.side === 'back') {
    const x = f.offsetAlongM + gesamtL / 2
    const sg = segmente.find((q) => Math.abs(x - q.mitteX) <= q.laengeM / 2 + 0.001)
    if (!sg) return null
    return f.side === 'front'
      ? { pos: [x, y, zMitte(sg) + tiefe(sg) / 2 + 0.02], rot: [0, 0, 0] }
      : { pos: [x, y, zMitte(sg) - tiefe(sg) / 2 - 0.02], rot: [0, Math.PI, 0] }
  }
  const sg = f.side === 'left' ? segmente[0] : segmente[segmente.length - 1]
  if (!sg) return null
  return f.side === 'left'
    ? { pos: [sg.mitteX - sg.laengeM / 2 - 0.02, y, zMitte(sg) + f.offsetAlongM], rot: [0, -Math.PI / 2, 0] }
    : { pos: [sg.mitteX + sg.laengeM / 2 + 0.02, y, zMitte(sg) + f.offsetAlongM], rot: [0, Math.PI / 2, 0] }
}


// ─── Echtes Gebäude: GLB mit Texturen oder farbige Punktwolke, auf Meter, Y oben, Mitte bei x/z = 0, Unterkante y = 0 ───
function EchtesGebaeude3D({ aussehen, faktor, oben, versatzX = 0, versatzZ = 0, drehungGrad = 0, anker = null, ziel = { x: 0, z: 0, drehungGrad: 0 } }: EchtesGebaeudeDaten) {
  const { invalidate } = useThree()
  const [glbSzene, setGlbSzene] = useState<THREE.Object3D | null>(null)
  useEffect(() => {
    let aktiv = true
    if (aussehen.art !== 'glb') return
    // Draco-Decoder (aus dem IFC-Import des Workers, Phase 89) liegt unter /draco/gltf/; ohne Draco-Daten wird er nicht geladen.
    const draco = new DRACOLoader().setDecoderPath('/draco/gltf/')
    const lader = new GLTFLoader().setDRACOLoader(draco)
    lader.parse(aussehen.daten.slice(0), '', (g) => {
      if (!aktiv) return
      // Eigenes Gerüst und Sockel des Modells entfernen (unser Gerüst wird gezeichnet und berechnet)
      const weg: THREE.Object3D[] = []
      g.scene.traverse((o) => { if (o.name && sollEntfallen(o.name)) weg.push(o) })
      weg.forEach((o) => o.removeFromParent())
      // Drohnen-Modelle haben oft mehrere 8192er-Texturen: für die Ansicht auf 4096 verkleinern, bevor sie in den Grafikspeicher gehen
      void verkleinereTexturen(g.scene).catch(() => 0).then(() => { if (!aktiv) return; setGlbSzene(g.scene); invalidate() })
    }, () => { if (aktiv) setGlbSzene(null) })
    return () => { aktiv = false; draco.dispose() }
  }, [aussehen, invalidate])
  const punkte = useMemo(() => {
    if (aussehen.art !== 'punkte') return null
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(aussehen.positionen, 3))
    g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(aussehen.farben, (v) => v / 255), 3))
    return g
  }, [aussehen])
  const ausgerichtet = useMemo(() => {
    const inhalt = aussehen.art === 'glb' ? glbSzene : punkte ? new THREE.Points(punkte, new THREE.PointsMaterial({ size: 0.6, sizeAttenuation: true, vertexColors: true })) : null
    if (!inhalt) return null
    const g = new THREE.Group()
    g.add(inhalt)
    g.scale.setScalar(faktor > 0 ? faktor : 1)
    if (oben === 'z') g.rotation.x = -Math.PI / 2
    else if (oben === 'x') g.rotation.z = Math.PI / 2
    g.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(g)
    if (box.isEmpty()) return null
    const mitte = box.getCenter(new THREE.Vector3())
    // GLB mit benanntem Turmkörper: dessen Mitte als Anker (wie beim erkannten Turmschaft in OBJ-Dateien)
    let turm: THREE.Vector3 | null = null
    if (!anker && aussehen.art === 'glb') {
      let tb: THREE.Box3 | null = null
      g.traverse((o) => { if (!tb && o.name && istTurmKoerperKnoten(o.name)) { const b = new THREE.Box3().setFromObject(o); if (!b.isEmpty()) tb = b } })
      if (tb) turm = (tb as THREE.Box3).getCenter(new THREE.Vector3())
    }
    // Mit erkanntem Turmschaft: dessen Mitte in den Ursprung (wie unser Gerüst), sonst die Mitte der Gesamtbox
    // Belegte Gebäudemaße (GLB-Metadaten): Datei-Ursprung = Grundflächenmitte, NICHT an der Sichtbox nachzentrieren
    // (Treppe, Dachüberstand, Rinnen oder Schornstein würden das Haus sonst gegenüber dem Gerüst verschieben)
    const ausDatei = aussehen.art === 'glb' && aussehen.zentriert === 'datei' && !anker && !turm
    const fx = ausDatei ? 0 : anker ? anker.wx * faktor : turm ? turm.x : mitte.x, fz = ausDatei ? 0 : anker ? anker.wz * faktor : turm ? turm.z : mitte.z
    return { g, pos: [-fx, -box.min.y, -fz] as [number, number, number], verankert: !!anker || !!turm }
  }, [aussehen.art, aussehen.art === 'glb' ? aussehen.zentriert : undefined, glbSzene, punkte, faktor, oben, anker])
  useEffect(() => { invalidate() }, [ausgerichtet, invalidate])
  if (!ausgerichtet) return null
  return (
    <group position={[versatzX + (ausgerichtet.verankert ? ziel.x : 0), 0, versatzZ + (ausgerichtet.verankert ? ziel.z : 0)]} rotation={[0, ((drehungGrad + (ausgerichtet.verankert ? (anker ? anker.drehungGrad : 0) + ziel.drehungGrad : 0)) * Math.PI) / 180, 0]}>
      <group position={ausgerichtet.pos}><primitive object={ausgerichtet.g} /></group>
    </group>
  )
}

/** Lage des Turms (höchster Abschnitt) in unserem Gebäude, genau wie Building3D es aufstellt (Weltkoordinaten, Drehung in Grad) */
/**
 * Nordpfeil flach auf dem Boden, links neben dem Gebäude (nur mit Nordrichtung). Dreht das Modell nicht.
 * Szene: vorne = +z, hinten = −z, rechts = +x; Gebäudemitte liegt bei z = −Breite/2 − 0,5 (siehe Building3D).
 */
function Nordpfeil3D({ nordrichtungGrad, lengthM, widthM }: { nordrichtungGrad: number; lengthM: number; widthM: number }) {
  const { x: dx, z: dz } = nordVektor(nordrichtungGrad)
  const laenge = 3
  const spitze: [number, number, number] = [dx * laenge, 0, dz * laenge]
  const quer = { x: -dz, z: dx } // 90° zur Pfeilrichtung
  const widerhaken = (v: number): [number, number, number] => [dx * (laenge - 0.7) + quer.x * 0.35 * v, 0, dz * (laenge - 0.7) + quer.z * 0.35 * v]
  const w = widthM || 6
  return (
    <group position={[-(lengthM / 2) - 3.5, 0.06, -w / 2 - 0.5]} data-testid='nordpfeil-3d'>
      <Line points={[[0, 0, 0], spitze]} color='#c0392b' lineWidth={3} />
      <Line points={[widerhaken(1), spitze, widerhaken(-1)]} color='#c0392b' lineWidth={3} />
      <Text position={[dx * (laenge + 0.8), 0, dz * (laenge + 0.8)]} rotation={[-Math.PI / 2, 0, 0]} fontSize={0.9} color='#c0392b' anchorX='center' anchorY='middle'>N</Text>
    </group>
  )
}

function turmLage(building: CADModel['building']): { x: number; z: number; drehungGrad: number } {
  const w = building.widthM || 6
  const sections = building.sections
  if (!sections || sections.length < 2) return { x: 0, z: -w / 2 - 0.5, drehungGrad: 0 }
  const segmente = berechneGebaeudeSegmente(sections)
  const gerade = hatGeradeAbschnitte(building)
  const gesamtL = sections.reduce((sum, sc) => sum + sc.laengeM, 0)
  const turm = segmente.reduce((b, sg) => (sg.hoeheM > b.hoeheM ? sg : b), segmente[0])
  const ox = gerade ? -gesamtL / 2 : 0, oz = gerade ? -w / 2 - 0.5 : 0
  return { x: ox + turm.mitteX, z: oz + turm.mitteZ + (gerade ? (turm.versatzM ?? 0) : 0), drehungGrad: (turm.rotationYRad * 180) / Math.PI }
}

/** Zeigt das echte Gebäude (falls geladen), sonst den einfachen Baukörper */
function GebaeudeAnzeige({ building, features, visible, onSeiteUmschalten, platziere, onVerdeckt }: { building: CADModel['building']; features: BuildingFeature3D[]; visible: boolean; onSeiteUmschalten?: (side: 'front' | 'back' | 'left' | 'right') => void; platziere?: (punkt: [number, number, number]) => void; onVerdeckt?: () => void }) {
  const echt = useContext(EchtesGebaeudeKontext)
  // Im Platzierungs-Modus zählt auch ein Klick auf die Wand zwischen den Rohren: der Treffpunkt rastet dann auf das nächste Feld ein
  return (
    // Das Gebäude verdeckt, was dahinter liegt: Ein Klick auf die Wand zwischen den Rohren wählt nie ein Gerüstteil auf der
    // abgewandten Seite (der Strahl geht sonst durch die Wand hindurch). Gerüstteile VOR der Wand sind näher und kommen zuerst dran.
    <group userData={{ verdecker: true }} onClick={platziere ? (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); platziere([e.point.x, e.point.y, e.point.z]) } : (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); onVerdeckt?.() }}>
      <Building3D building={building} features={features} visible={visible && !echt} onSeiteUmschalten={echt ? undefined : onSeiteUmschalten} />
      {visible && echt && <EchtesGebaeude3D {...echt} ziel={turmLage(building)} />}
    </group>
  )
}


/**
 * Schräges Hanggelände (nur Darstellung): eine Fläche durch die vier Eckhöhen des Grundstücks, nach außen verbreitert,
 * mit Erdschürze nach unten, so dass das Haus im Hang sitzt. Lokale Koordinaten wie der Baukörper (±0,00 = 0).
 * Die Talseite (tiefste Ecke) bleibt offen und zeigt das Untergeschoss.
 */
function Hanggelaende({ lengthM, widthM, hangM, building }: { lengthM: number; widthM: number; hangM: number; building: CADModel['building'] }) {
  const geo = useMemo(() => baueHangFlaeche(building, lengthM, widthM, hangM), [lengthM, widthM, hangM, building])
  const buehne = useContext(BuehneKontext)
  if (!(hangM > 0.05)) return null
  return (
    <mesh geometry={geo} receiveShadow castShadow>
      <meshStandardMaterial color={buehne.gelaende} roughness={1} side={THREE.DoubleSide} flatShading />
    </mesh>
  )
}

/** Sockel, Traufgesims und Dachrinne um einen Baukörper (nur Darstellung, keine Mengen). Mitte des Körpers bei x/z = 0, Unterkante y = 0. */
function Gesimse({ laengeM, tiefeM, hoeheM }: { laengeM: number; tiefeM: number; hoeheM: number }) {
  if (!(hoeheM > 2.5) || !(laengeM > 0.5) || !(tiefeM > 0.5)) return null
  const sockelH = Math.min(0.6, hoeheM * 0.08), gesH = Math.min(0.22, hoeheM * 0.03)
  return (
    <group>
      {/* Sockel: leicht vorspringend, dunkler */}
      <mesh position={[0, sockelH / 2, 0]} receiveShadow>
        <boxGeometry args={[laengeM + 0.1, sockelH, tiefeM + 0.1]} />
        <meshStandardMaterial color="#8d8679" roughness={0.95} />
      </mesh>
      {/* Traufgesims */}
      <mesh position={[0, hoeheM - gesH / 2, 0]} castShadow>
        <boxGeometry args={[laengeM + 0.3, gesH, tiefeM + 0.3]} />
        <meshStandardMaterial color="#ddd6c8" roughness={0.85} />
      </mesh>
      {/* Dachrinne an den Längsseiten */}
      {[1, -1].map((s) => (
        <mesh key={s} position={[0, hoeheM - gesH - 0.04, s * (tiefeM / 2 + 0.2)]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.05, 0.05, laengeM + 0.2, 8]} />
          <meshStandardMaterial color="#6e7378" roughness={0.5} metalness={0.4} />
        </mesh>
      ))}
    </group>
  )
}

/**
 * Klickbare Gebäudeseiten im 3D: über jede Wand legt sich eine unsichtbare Fläche. Beim Überfahren hebt sie sich
 * leicht hervor, beim Klick öffnet sich ein kleiner Kasten „Einrüsten“ bzw. „Gerüst entfernen“ für genau diese Seite.
 * Koordinaten wie der Baukörper (Mitte x/z = 0, Höhe lokal von −hangM bis heightM).
 */
function SeitenKlick({ lengthM, widthM, heightM, hangM, sides, onToggle }: {
  lengthM: number; widthM: number; heightM: number; hangM: number
  sides: ('front' | 'back' | 'left' | 'right')[]; onToggle: (s: 'front' | 'back' | 'left' | 'right') => void
}) {
  const [offen, setOffen] = useState<'front' | 'back' | 'left' | 'right' | null>(null)
  const [hover, setHover] = useState<'front' | 'back' | 'left' | 'right' | null>(null)
  const gesamt = heightM + hangM
  const yc = heightM / 2 - hangM / 2
  const halbL = lengthM / 2, halbW = widthM / 2
  const flaechen: { s: 'front' | 'back' | 'left' | 'right'; pos: [number, number, number]; rotY: number; breite: number }[] = [
    { s: 'front', pos: [0, yc, halbW + 0.02], rotY: 0, breite: lengthM },
    { s: 'back', pos: [0, yc, -halbW - 0.02], rotY: Math.PI, breite: lengthM },
    { s: 'right', pos: [halbL + 0.02, yc, 0], rotY: Math.PI / 2, breite: widthM },
    { s: 'left', pos: [-halbL - 0.02, yc, 0], rotY: -Math.PI / 2, breite: widthM },
  ]
  const name = (s: string) => (s === 'front' ? 'Vorderseite' : s === 'back' ? 'Rückseite' : s === 'left' ? 'linke Seite' : 'rechte Seite')
  return (
    <group>
      {flaechen.map((f) => {
        const aktiv = sides.includes(f.s)
        return (
          <mesh
            key={f.s}
            position={f.pos}
            rotation={[0, f.rotY, 0]}
            onClick={(e) => { e.stopPropagation(); setOffen((o) => (o === f.s ? null : f.s)) }}
            onPointerOver={(e) => { e.stopPropagation(); setHover(f.s); document.body.style.cursor = 'pointer' }}
            onPointerOut={() => { setHover((h) => (h === f.s ? null : h)); document.body.style.cursor = 'auto' }}
          >
            <planeGeometry args={[f.breite, gesamt]} />
            <meshBasicMaterial color={aktiv ? '#2f7d32' : '#0071e3'} transparent opacity={hover === f.s ? 0.16 : 0.0} depthWrite={false} side={THREE.DoubleSide} />
          </mesh>
        )
      })}
      {offen && (() => {
        const f = flaechen.find((x) => x.s === offen)!
        const aktiv = sides.includes(offen)
        return (
          <Html position={[f.pos[0], heightM + 0.6, f.pos[2]]} center distanceFactor={12} zIndexRange={[100, 0]}>
            <div style={{ background: 'white', border: '1px solid #d2d2d7', borderRadius: 10, padding: 8, boxShadow: '0 4px 14px rgba(0,0,0,0.18)', width: 150, fontFamily: 'system-ui', textAlign: 'center' }}>
              <div style={{ fontSize: 11, color: '#6e6e73', marginBottom: 6 }}>{name(offen)}</div>
              <button
                onClick={() => { onToggle(offen); setOffen(null) }}
                style={{ width: '100%', padding: '7px 10px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 600, color: 'white', background: aktiv ? '#c0392b' : '#0071e3' }}
              >
                {aktiv ? 'Gerüst entfernen' : 'Einrüsten'}
              </button>
            </div>
          </Html>
        )
      })()}
    </group>
  )
}

function Building3D({
  building,
  features,
  visible,
  onSeiteUmschalten,
}: {
  building: CADModel['building']
  features: BuildingFeature3D[]
  visible: boolean
  onSeiteUmschalten?: (side: 'front' | 'back' | 'left' | 'right') => void
}) {
  const praes = useContext(FarbModusKontext) === 'praesentation'
  if (!visible) return null
  const { lengthM, heightM, widthM, roofForm, roofHeightM, sections } = building
  const w = widthM || 6
  const roofH = roofHeightM || 0

  // Umriss-Modus: Gebäude als Vieleck-Körper (Wände nach oben gezogen) in den
  // Szenen-Koordinaten des Umrisses. Fenster und Türen sitzen an den Kanten.
  if (building.umriss && building.umriss.length >= 3) {
    const { hangM } = hangDaten(building)
    const ug = hangM > 0.05 && !!building.untergeschossKoerper && building.untergeschossKoerper.length >= 3
    // Pultdach im Umriss-Modus: Wände bis zur Traufe, darüber geneigte Platte (nur wenn Traufe, First und die niedrige Seite bekannt sind)
    const pult = building.roofForm === 'pultdach' && building.eavesHeightM > 0 && building.eavesHeightM < heightM - 0.3 && building.geruestOptionen?.pultNiedrigeSeite
      ? { traufeM: building.eavesHeightM, firstM: heightM, niedrig: building.geruestOptionen.pultNiedrigeSeite }
      : null
    // Dach und Giebel aus Flächendaten (amtliches 3D-Gebäudemodell): Wände enden an der Traufe, darüber kommen die Flächen
    const oberbau = !pult && building.oberbau && building.oberbau.length > 0 && building.eavesHeightM > 0 && building.eavesHeightM < heightM - 0.3 ? building.oberbau : null
    return (
      <group>
        {/* Geländefläche in Gebäude-Koordinaten (Boxmitte bei 0); der Umriss liegt in Szenen-Koordinaten (Rückseite bei z = −0,5) */}
        {hangM > 0.05 && (
          <group position={[0, 0, -w / 2 - 0.5]}>
            <Hanggelaende lengthM={lengthM} widthM={w} hangM={hangM} building={building} />
          </group>
        )}
        <group>
          {building.geschossKoerper && building.geschossKoerper.length >= 2
            ? <GeschossKoerper geschosse={building.geschossKoerper} untenM={ug ? 0 : hangM} />
            : <UmrissGebaeude punkte={building.umriss} heightM={pult ? pult.traufeM : oberbau ? building.eavesHeightM : heightM} kantenHoeheM={building.umrissKantenHoeheM} untenM={ug ? 0 : hangM} />}
          {oberbau && <UmrissOberbau flaechen={oberbau} />}
          {ug && <UntergeschossKoerper punkte={building.untergeschossKoerper!} untenM={hangM} />}
          {!building.umrissKantenHoeheM && !(building.geschossKoerper && building.geschossKoerper.length >= 2) && !pult && <UmrissGesimse punkte={building.umriss} hoeheM={oberbau ? building.eavesHeightM : heightM} />}
          {building.grundgrenzeLinien && building.grundgrenzeLinien.length > 0 && <Grundgrenze3D linien={building.grundgrenzeLinien} building={building} imHang={hangM > 0.05} />}
          {building.terrassen && building.terrassen.length > 0 && <Terrassen3D terrassen={building.terrassen} umriss={building.umriss} />}
          {pult && <UmrissPultdach punkte={building.umriss} traufeM={pult.traufeM} firstM={pult.firstM} niedrig={pult.niedrig} ueberstandM={Math.max(0, building.overhangM || 0)} />}
          {features.filter((f) => f.umriss).map((f) => {
            const u = f.umriss!
            const y = f.bottomY + f.heightM / 2
            const out = f.type === 'balcony' ? f.depthM / 2 : 0.02
            const pos: [number, number, number] = [u.weltX + Math.sin(u.yaw) * out, y, u.weltZ + Math.cos(u.yaw) * out]
            return <FassadenMerkmal key={f.id} f={f} pos={pos} rot={[0, u.yaw, 0]} />
          })}
        </group>
      </group>
    )
  }

  // NEU: mehrteiliges Gebäude (unterschiedliche Höhen/Ecken) – wenn 2+
  // Abschnitte angegeben sind, wird die Form daraus aufgebaut statt aus
  // der einzelnen lengthM/heightM. Fenster/Türen/Balkone bleiben für
  // diesen ersten Schritt bewusst nur beim Einzelgebäude aktiv (siehe
  // Lieferhinweis) – das Gebäudevolumen selbst ist aber schon korrekt.
  if (sections && sections.length >= 2) {
    const segmente = berechneGebaeudeSegmente(sections)
    // Gerade Abschnitte (Höhenstufen): Gebäude wie das einfache Gebäude
    // ausrichten (x zentriert, Vorderfront bei z = -0,5), damit das Gerüst
    // davor steht. Bei Ecken bleibt die bisherige Lage (Startpunkt im Ursprung).
    const gerade = hatGeradeAbschnitte(building)
    const gesamtL = sections.reduce((sum, s) => sum + s.laengeM, 0)
    return (
      <group position={gerade ? [-gesamtL / 2, 0, -w / 2 - 0.5] : [0, 0, 0]}>
        {segmente.map((seg, i) => (
          <group key={i} position={[seg.mitteX, 0, seg.mitteZ + (gerade ? (seg.versatzM ?? 0) : 0)]} rotation={[0, seg.rotationYRad, 0]}>
            <mesh position={[0, seg.hoeheM / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[seg.laengeM, seg.hoeheM, seg.tiefeM ?? w]} />
              <Edges threshold={15} color="#8f8676" />
              <WandMaterial praes={praes} />
            </mesh>
            <Gesimse laengeM={seg.laengeM} tiefeM={seg.tiefeM ?? w} hoeheM={seg.hoeheM} />
            {/* NEU: Dach je Abschnitt – eigene Dachform, falls angegeben,
                sonst die globale Dachform des Gebäudes. Vorher hatte ein
                mehrteiliges Gebäude überhaupt kein Dach. */}
            <group position={[0, seg.hoeheM, 0]}>
              <RoofMesh roofForm={seg.roofForm || roofForm} laengeM={seg.laengeM} breiteM={seg.tiefeM ?? w} roofH={seg.roofHoeheM ?? roofH} />
              {seg.haube && <HaubeMesh form={seg.haube} />}
            </group>
          </group>
        ))}
        {/* Türen am gestuften Gebäude (nur gerade Höhenstufen): die Tür sitzt an der Wand des Abschnitts,
            in dem sie liegt. Fenster und Balkone werden hier noch nicht gezeichnet. */}
        {gerade && features.filter((f) => f.type === 'door').map((f) => {
          const t = tuerPlatzierungGestuft(f, segmente, gesamtL, w)
          return t ? <FassadenMerkmal key={f.id} f={f} pos={t.pos} rot={t.rot} /> : null
        })}
      </group>
    )
  }

  // Weltposition eines Fassaden-Merkmals aus seiner Seite + Offset
  const featureTransform = (f: BuildingFeature3D): { pos: [number, number, number]; rot: [number, number, number] } => {
    const y = f.bottomY + f.heightM / 2
    const out = f.type === 'balcony' ? f.depthM / 2 : 0.02
    switch (f.side) {
      case 'front':  return { pos: [f.offsetAlongM, y, w / 2 + out], rot: [0, 0, 0] }
      case 'back':   return { pos: [f.offsetAlongM, y, -w / 2 - out], rot: [0, Math.PI, 0] }
      case 'left':   return { pos: [-lengthM / 2 - out, y, f.offsetAlongM], rot: [0, -Math.PI / 2, 0] }
      case 'right':  return { pos: [lengthM / 2 + out, y, f.offsetAlongM], rot: [0, Math.PI / 2, 0] }
    }
  }

  // Hanglage: Baukörper reicht auf der Talseite bis zum freiliegenden Untergeschoss (−hangM) hinunter.
  const { hangM } = hangDaten(building)
  const gesamtHoeheM = heightM + hangM

  return (
    <group position={[0, 0, -w / 2 - 0.5]}>
      {/* Baukörper (bei Hang nach unten bis zur Talsohle verlängert) */}
      <mesh position={[0, heightM / 2 - hangM / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[lengthM, gesamtHoeheM, w]} />
        <Edges threshold={15} color="#8f8676" />
        <WandMaterial praes={praes} />
      </mesh>

      {/* Schräges Hanggelände durch die vier Eckhöhen; Talseite bleibt offen */}
      <Hanggelaende lengthM={lengthM} widthM={w} hangM={hangM} building={building} />

      {/* Klickbare Seiten: Seite anklicken → „Einrüsten“ / „Gerüst entfernen“ */}
      {onSeiteUmschalten && (
        <SeitenKlick lengthM={lengthM} widthM={w} heightM={heightM} hangM={hangM} sides={(building.sides ?? ['front']) as ('front' | 'back' | 'left' | 'right')[]} onToggle={onSeiteUmschalten} />
      )}

      <Gesimse laengeM={lengthM} tiefeM={w} hoeheM={heightM} />

      {/* Vorbauten (nur Ansicht) */}
      {(building.vorbauten ?? []).map((v) => {
        const hf = Math.min(v.hoeheM, heightM)
        const t = (() => {
          switch (v.side) {
            case 'front': return { pos: [v.offsetAlongM, 0, w / 2 + v.tiefeM / 2] as [number, number, number], rot: [0, 0, 0] as [number, number, number] }
            case 'back':  return { pos: [v.offsetAlongM, 0, -w / 2 - v.tiefeM / 2] as [number, number, number], rot: [0, Math.PI, 0] as [number, number, number] }
            case 'left':  return { pos: [-lengthM / 2 - v.tiefeM / 2, 0, v.offsetAlongM] as [number, number, number], rot: [0, -Math.PI / 2, 0] as [number, number, number] }
            case 'right': return { pos: [lengthM / 2 + v.tiefeM / 2, 0, v.offsetAlongM] as [number, number, number], rot: [0, Math.PI / 2, 0] as [number, number, number] }
          }
        })()
        return (
          <group key={`vorbau-${v.id}`} position={t.pos} rotation={t.rot}>
            <mesh position={[0, hf / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[v.breiteM, hf, v.tiefeM]} />
              <Edges threshold={15} color="#8f8676" />
              <WandMaterial praes={praes} />
            </mesh>
            <mesh position={[0, hf + 0.04, 0]} castShadow>
              <boxGeometry args={[v.breiteM + 0.2, 0.08, v.tiefeM + 0.2]} />
              <DachMaterial praes={praes} />
            </mesh>
          </group>
        )
      })}

      {/* Fenster / Türen / Balkone */}
      {features.map((f) => {
        const { pos, rot } = featureTransform(f)
        return <FassadenMerkmal key={f.id} f={f} pos={pos} rot={rot} />
      })}

      {/* Dach */}
      {roofForm !== 'kein' && roofH > 0 && (
        <group position={[0, heightM, 0]}>
          <RoofMesh roofForm={roofForm} laengeM={lengthM} breiteM={w} roofH={roofH} />
        </group>
      )}
    </group>
  )
}

// ═══════════════════════════════════════════════════════════
// BEMAßUNG
// ═══════════════════════════════════════════════════════════
function DimensionLines({ model, visible }: { model: CADModel; visible: boolean }) {
  if (!visible) return null
  const { building, totalHeightM } = model
  const offset = 2.0
  return (
    <group>
      <MeasurementLine
        start={[-building.lengthM / 2 - offset, 0, 0]}
        end={[-building.lengthM / 2 - offset, building.heightM, 0]}
        label={`${building.heightM.toFixed(2)} m`}
      />
      <MeasurementLine
        start={[building.lengthM / 2 + offset, 0, 0]}
        end={[building.lengthM / 2 + offset, totalHeightM, 0]}
        label={`${totalHeightM.toFixed(2)} m`}
      />
      <MeasurementLine
        start={[-building.lengthM / 2, -offset, 0]}
        end={[building.lengthM / 2, -offset, 0]}
        label={`${building.lengthM.toFixed(2)} m`}
      />
    </group>
  )
}

function MeasurementLine({
  start,
  end,
  label,
}: {
  start: [number, number, number]
  end: [number, number, number]
  label: string
}) {
  const mid = useMemo(
    () =>
      new THREE.Vector3()
        .addVectors(new THREE.Vector3(...start), new THREE.Vector3(...end))
        .multiplyScalar(0.5),
    [start, end]
  )
  return (
    <group>
      <mesh position={[mid.x, mid.y, mid.z]}>
        <cylinderGeometry
          args={[
            0.02,
            0.02,
            new THREE.Vector3(...start).distanceTo(new THREE.Vector3(...end)),
            8,
          ]}
        />
        <meshStandardMaterial color="#f59e0b" />
      </mesh>
      <Text
        position={[mid.x, mid.y + 0.4, mid.z]}
        fontSize={0.3}
        color="#f59e0b"
        anchorX="center"
      >
        {label}
      </Text>
    </group>
  )
}

// ═══════════════════════════════════════════════════════════
// FREIE BEMASSUNG: Maßlinie für beliebige Winkel + Marker
// ═══════════════════════════════════════════════════════════
function FreeMeasurementLine({
  start,
  end,
  label,
}: {
  start: [number, number, number]
  end: [number, number, number]
  label: string
}) {
  const startV = useMemo(() => new THREE.Vector3(...start), [start])
  const endV = useMemo(() => new THREE.Vector3(...end), [end])
  const mid = useMemo(() => startV.clone().add(endV).multiplyScalar(0.5), [startV, endV])
  const dir = useMemo(() => endV.clone().sub(startV), [startV, endV])
  const len = useMemo(() => dir.length(), [dir])
  // Quaternion um den Zylinder (Y-Achse) in Richtung start→end zu drehen
  const quat = useMemo(() => {
    const q = new THREE.Quaternion()
    q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize())
    return q
  }, [dir])
  // Euler-Winkel aus dem Quaternion für die group-Rotation
  const euler = useMemo(() => new THREE.Euler().setFromQuaternion(quat), [quat])

  return (
    <group>
      {/* Linie */}
      <mesh position={[mid.x, mid.y, mid.z]} rotation={euler}>
        <cylinderGeometry args={[0.03, 0.03, len, 8]} />
        <meshStandardMaterial color="#f59e0b" />
      </mesh>
      {/* Endkugeln */}
      <mesh position={start}>
        <sphereGeometry args={[0.08, 12, 12]} />
        <meshStandardMaterial color="#f59e0b" />
      </mesh>
      <mesh position={end}>
        <sphereGeometry args={[0.08, 12, 12]} />
        <meshStandardMaterial color="#f59e0b" />
      </mesh>
      {/* Label */}
      <Text
        position={[mid.x, mid.y + 0.5, mid.z]}
        fontSize={0.35}
        color="#f59e0b"
        anchorX="center"
        outlineWidth={0.02}
        outlineColor="#ffffff"
      >
        {label}
      </Text>
    </group>
  )
}

/** Orangener Punkt am ersten angeklickten Messpunkt */
function PendingMeasureMarker({ position }: { position: [number, number, number] }) {
  const meshRef = useRef<THREE.Mesh>(null)
  // Sanftes Pulsieren für visuelles Feedback
  useFrame(({ clock }) => {
    if (meshRef.current) {
      const s = 0.12 + Math.sin(clock.elapsedTime * 3) * 0.03
      meshRef.current.scale.setScalar(s / 0.12)
    }
  })
  return (
    <mesh ref={meshRef} position={position}>
      <sphereGeometry args={[0.12, 16, 16]} />
      <meshStandardMaterial color="#f59e0b" emissive="#f59e0b" emissiveIntensity={0.5} />
    </mesh>
  )
}

/** Rendert alle benutzerdefinierten Maßlinien + optionalen Pending-Marker */
function CustomDimensionLines({
  dimensions,
  pendingPoint,
}: {
  dimensions?: CustomDimension[]
  pendingPoint?: [number, number, number] | null
}) {
  return (
    <group>
      {(dimensions || []).map((dim) => (
        <FreeMeasurementLine
          key={dim.id}
          start={dim.start}
          end={dim.end}
          label={`${dim.distanceM.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`}
        />
      ))}
      {pendingPoint && <PendingMeasureMarker position={pendingPoint} />}
    </group>
  )
}

/** Zeichnet fertige Messungen (Höhe, Winkel, Fläche, Koordinaten) als Linienzug mit Punkten und Ergebnistext im Modell. */
function MessErgebnisLinien({ ergebnisse }: { ergebnisse?: MessErgebnis[] }) {
  const FARBE = '#f59e0b'
  return (
    <group>
      {(ergebnisse || []).filter((e) => e.art !== 'abstand').map((e) => {
        const pts = e.punkte
        const linie = e.art === 'flaeche' && pts.length >= 3 ? [...pts, pts[0]] : e.art === 'koordinaten' ? [] : pts
        const mitte = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length, a[2] + p[2] / pts.length], [0, 0, 0])
        return (
          <group key={e.id}>
            {linie.length >= 2 && <Line points={linie} color={FARBE} lineWidth={2.5} depthTest={false} renderOrder={20} />}
            {pts.map((p, i) => (
              <mesh key={i} position={p}><sphereGeometry args={[0.08, 12, 12]} /><meshStandardMaterial color={FARBE} /></mesh>
            ))}
            <Text position={[mitte[0], mitte[1] + 0.5, mitte[2]]} fontSize={0.35} color={FARBE} anchorX='center' outlineWidth={0.02} outlineColor='#ffffff'>{e.text}</Text>
          </group>
        )
      })}
    </group>
  )
}

// ═══════════════════════════════════════════════════════════
// KAMERA-CONTROLLER (FIX 3: useEffect statt useMemo)
// ═══════════════════════════════════════════════════════════
function CameraController({
  viewMode,
  target,
  abstand,
  mitteZ,
}: {
  viewMode: string
  target: [number, number, number]
  /** Grundabstand der Kamera aus der Größe von Gebäude und Gerüst (ohne Umgebung); ohne Angabe gilt der alte Mindestabstand */
  abstand?: number
  /** z-Mitte des Hauses in der Szene (Rückseite liegt bei z = −0,5, das Haus erstreckt sich nach −z); ohne Angabe 0 */
  mitteZ?: number
}) {
  const { camera } = useThree()
  const mz = mitteZ ?? 0
  const prevViewMode = useRef(viewMode)

  useEffect(() => {
    if (prevViewMode.current === viewMode) return
    prevViewMode.current = viewMode

    const dist = abstand ?? Math.max(25, target[1] * 1.5)
    let pos: [number, number, number] = [dist, dist * 0.6, mz + dist]
    switch (viewMode) {
      // Seitenansichten: gleicher Gesamtabstand wie die Iso-Ansicht (Vektorlänge ≈ 1,54 · dist), sonst ist das Haus
      // angeschnitten und der Geländeblock verdeckt das Gerüst. Mittig auf das Haus (x der Zielmitte), nicht auf x = 0.
      case 'front':
        pos = [target[0], target[1] * 0.5, mz + dist * 1.5]
        break
      case 'back':
        pos = [target[0], target[1] * 0.5, mz - dist * 1.5]
        break
      case 'left':
        pos = [target[0] - dist * 1.5, target[1] * 0.5, mz]
        break
      case 'right':
        pos = [target[0] + dist * 1.5, target[1] * 0.5, mz]
        break
      case 'top': {
        // Von oben: die Perspektiv-Kamera steht schräg im Abstand `dist` (Länge des Vektors ≈ 1,54 · dist) – senkrecht
        // darüber muss sie genauso weit weg, sonst schneidet das Bild das Gebäude ab. Ein exakt senkrechter Blick hat
        // keine definierte „Oben“-Richtung und kippt das Bild: darum minimal nach hinten versetzt (Norden bleibt oben).
        const hoehe = dist * 1.55
        pos = [target[0], target[1] + hoehe, mz + hoehe * 0.02]
        break
      }
      case 'bottom':
        pos = [0, -dist * 0.3, mz]
        break
    }
    camera.position.set(...pos)
    camera.lookAt(target[0], target[1], mz)
  }, [viewMode, camera, target, abstand, mz])

  return null
}

// ═══════════════════════════════════════════════════════════
// SCHATTEN EINFRIEREN (Performance): das Gerüstmodell ist statisch –
// die Schattenkarte muss nur neu berechnet werden, wenn sich das
// Modell ändert, nicht bei jeder Kamerabewegung.
// ═══════════════════════════════════════════════════════════
function ShadowFreeze({ modelKey }: { modelKey: string }) {
  const { gl, invalidate } = useThree()
  useEffect(() => {
    gl.shadowMap.autoUpdate = false
    gl.shadowMap.needsUpdate = true
    invalidate()
  }, [gl, invalidate, modelKey])
  return null
}

// ═══════════════════════════════════════════════════════════
// Phase 70 (CTO Visual-Upgrade):
// 1. AutoFraming – Kamera richtet sich am Modell aus: 5-m-Häuschen
//    und 60-m-Halle fuellen den Ausschnitt gleich gut (vorher: fixe
//    Ecke -> Modell klein in der Bildmitte-ferne).
// 2. GroundingShadow – weicher Kontaktschatten am Boden: Gerüst und
//    Gebäude STEHEN statt zu schweben.
// 3. Putz-Textur – prozedurale Oberfläche (Canvas-Noise, kein Asset)
//    statt einfarbiger Plastik-Wand.
// ═══════════════════════════════════════════════════════════

// Feiner Putz-Noise (Canvas-generiert, lazily, SSR-sicher).
let putzTexCache: THREE.CanvasTexture | null = null
function getPutzTex(): THREE.CanvasTexture | null {
  if (typeof window === 'undefined') return null // SSR: erst clientseitig erzeugen
  if (!putzTexCache) {
    const size = 256
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#e6dfd3'
    ctx.fillRect(0, 0, size, size)
    const img = ctx.getImageData(0, 0, size, size)
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (Math.random() - 0.5) * 16
      img.data[i] += n
      img.data[i + 1] += n
      img.data[i + 2] += n
    }
    ctx.putImageData(img, 0, 0)
    putzTexCache = new THREE.CanvasTexture(canvas)
    putzTexCache.wrapS = putzTexCache.wrapT = THREE.RepeatWrapping
    putzTexCache.repeat.set(3, 2)
  }
  return putzTexCache
}

/** Rahmen des Gerüst-Inhalts ohne Bedien-Hilfen: Der Verschiebe-/Dreh-Griff (TransformControls) enthält riesige
 *  unsichtbare Ebenen – würden sie mitgezählt, springt die Kamera beim Auswählen/Setzen eines Bauteils weit weg
 *  und das Gerüst verschwindet. */
function inhaltBox(target: THREE.Object3D): THREE.Box3 {
  const hilfen: THREE.Object3D[] = []
  target.traverse((o) => {
    const a = o as unknown as Record<string, unknown>
    if (a.isTransformControls || a.isTransformControlsRoot || a.isTransformControlsGizmo || a.isTransformControlsPlane || o.userData?.ohneRahmen) hilfen.push(o)
  })
  const gemerkt = hilfen.filter((h) => h.parent).map((h) => ({ eltern: h.parent as THREE.Object3D, kinder: (h.parent as THREE.Object3D).children }))
  for (const g of gemerkt) g.eltern.children = g.eltern.children.filter((c) => !hilfen.includes(c))
  try { return new THREE.Box3().setFromObject(target, true) }
  finally { for (const g of gemerkt) g.eltern.children = g.kinder }
}

/** Auswahlrahmen: Im Rahmen-Modus zieht man mit der Maus ein Rechteck auf, alle sichtbaren Bauteile darin werden ausgewählt
 *  (Shift gedrückt = zur bisherigen Auswahl hinzufügen). Die Ansichtssteuerung ruht währenddessen. */
function RahmenAuswahl({ model, visibleTypes, hiddenSides, hiddenLevels, onRahmen }: { model: CADModel; visibleTypes: Record<string, boolean>; hiddenSides?: Set<string>; hiddenLevels?: Set<number>; onRahmen: (ids: string[], ergaenzen: boolean) => void }) {
  const { gl, camera, controls, invalidate } = useThree()
  const refModel = useRef(model); refModel.current = model
  // Sichtfilter wie beim Zeichnen: ausgeblendete Bauteilarten, Seiten und Lagen werden vom Rahmen nicht erfasst
  const refSicht = useRef<SichtFilter>({ visibleTypes }); refSicht.current = { visibleTypes, hiddenSides, hiddenLevels, seiteVonFeld: new Map(model.fields.filter((f) => f.kante !== undefined).map((f) => [f.id, kantenSchluessel(f.kante as number)])) }
  const refCb = useRef(onRahmen); refCb.current = onRahmen
  useEffect(() => {
    const el = gl.domElement
    const eltern = el.parentElement
    if (!eltern) return
    const c = controls as unknown as { enabled: boolean } | null
    const vorher = c ? c.enabled : true
    if (c) c.enabled = false
    const box = document.createElement('div')
    box.style.cssText = 'position:absolute;border:1.5px solid #2563eb;background:rgba(37,99,235,.12);pointer-events:none;display:none;z-index:20'
    eltern.appendChild(box)
    const altCursor = el.style.cursor
    el.style.cursor = 'crosshair'
    let start: { x: number; y: number } | null = null
    const lokal = (e: PointerEvent) => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
    // Bildschirmpixel → Layoutpixel des (ggf. per CSS-Zoom skalierten) Elternelements, damit der gezeichnete Rahmen unter dem Mauszeiger liegt
    const zoom = () => { const r = el.getBoundingClientRect(); return el.offsetWidth > 0 && r.width > 0 ? r.width / el.offsetWidth : 1 }
    const down = (e: PointerEvent) => { if (e.button !== 0) return; start = lokal(e); el.setPointerCapture?.(e.pointerId) }
    const move = (e: PointerEvent) => {
      if (!start) return
      const p = lokal(e)
      box.style.display = 'block'
      const z = zoom()
      box.style.left = `${Math.min(start.x, p.x) / z}px`; box.style.top = `${Math.min(start.y, p.y) / z}px`
      box.style.width = `${Math.abs(start.x - p.x) / z}px`; box.style.height = `${Math.abs(start.y - p.y) / z}px`
    }
    const up = (e: PointerEvent) => {
      if (!start) return
      const a = start, b = lokal(e)
      start = null; box.style.display = 'none'
      if (!istEchterRahmen(a, b)) return
      // Rahmengröße in Bildschirmpixeln: dasselbe Koordinatensystem wie die Mauspunkte a und b (siehe zeigerZuNdc)
      const rr = el.getBoundingClientRect(); const breite = rr.width, hoehe = rr.height
      const v = new THREE.Vector3()
      const punkte: { id: string; x: number; y: number }[] = []
      for (const comp of refModel.current.components3D) {
        if (!imBildSichtbar(comp, refSicht.current)) continue
        v.set(comp.position[0], comp.position[1], comp.position[2]).project(camera)
        if (v.z > 1 || v.z < -1) continue // hinter der Kamera
        punkte.push({ id: comp.id, x: ((v.x + 1) / 2) * breite, y: ((1 - v.y) / 2) * hoehe })
      }
      refCb.current(idsImRahmen(punkte, a, b), e.shiftKey)
      invalidate()
    }
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up)
    return () => {
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up)
      box.remove(); el.style.cursor = altCursor
      if (c) c.enabled = vorher
    }
  }, [gl, camera, controls, invalidate])
  return null
}

/** Rahmen aus den Bauteilpositionen des Modells (plus Rand). Unabhängig davon, was sonst noch in der Szene liegt. */
export function modellRahmen(teile: { position: [number, number, number] }[], rand = 1.5): THREE.Box3 | null {
  if (teile.length === 0) return null
  const b = new THREE.Box3()
  for (const t of teile) b.expandByPoint(new THREE.Vector3(t.position[0], t.position[1], t.position[2]))
  b.min.addScalar(-rand); b.max.addScalar(rand)
  b.min.y = Math.min(b.min.y, 0)
  return b
}

function AutoFraming({ targetRef, modelKey, modellBox }: { targetRef: { current: THREE.Group | null }; modelKey: string; modellBox?: THREE.Box3 | null }) {
  const camera = useThree((s) => s.camera)
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update: () => void } | null
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const target = targetRef.current
      if (!target) return
      const box = modellBox && !modellBox.isEmpty() ? modellBox : inhaltBox(target)
      if (box.isEmpty()) return
      const sphere = box.getBoundingSphere(new THREE.Sphere())
      const center = sphere.center
      const radius = Math.max(sphere.radius, 1)
      const cam = camera as THREE.PerspectiveCamera
      const fitDist = (radius / Math.sin((cam.fov * Math.PI) / 360)) * 1.12
      camera.position.set(center.x + fitDist * 0.72, center.y + fitDist * 0.45, center.z + fitDist * 0.72)
      cam.near = Math.max(0.1, radius / 200)
      cam.far = Math.max(400, radius * 60)
      cam.updateProjectionMatrix()
      if (controls) {
        controls.target.copy(center)
        controls.update()
      }
      invalidate()
    })
    return () => cancelAnimationFrame(id)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modelKey, targetRef, camera, controls, invalidate])
  return null
}

function GroundingShadow({ targetRef, modelKey }: { targetRef: { current: THREE.Group | null }; modelKey: string }) {
  const invalidate = useThree((s) => s.invalidate)
  const [cfg, setCfg] = useState<{ pos: [number, number, number]; scale: number; far: number } | null>(null)
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const target = targetRef.current
      if (!target) return
      const box = inhaltBox(target)
      if (box.isEmpty()) return
      const c = box.getCenter(new THREE.Vector3())
      const size = box.getSize(new THREE.Vector3())
      setCfg({
        pos: [c.x, 0.02, c.z],
        scale: Math.max(size.x, size.z) * 1.5 + 8,
        far: Math.max(size.y * 1.4, 6),
      })
      invalidate()
    })
    return () => cancelAnimationFrame(id)
  }, [modelKey, targetRef, invalidate])
  if (!cfg) return null
  return (
    <ContactShadows
      key={modelKey}
      position={cfg.pos}
      scale={cfg.scale}
      far={cfg.far}
      opacity={0.5}
      blur={2.4}
      resolution={512}
      color="#16222e"
      frames={1}
    />
  )
}

// NEU (CP-Pro-Marktvergleich, "Notizen"-Lücke): kleine, eigenständige
// Eingabekomponente mit eigenem lokalem State – wird im Info-Kasten mit
// key={bauteilId} gerendert, damit React den Entwurfstext beim
// Bauteilwechsel durch Neumontage zurücksetzt (kein setState in useEffect
// im Elternteil nötig).
function NoteInput({ onSubmit }: { onSubmit: (text: string) => void }) {
  const [text, setText] = useState('')
  return (
    <>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Notiz zu diesem Bauteil…"
        rows={2}
        className="w-full text-xs border rounded-lg px-2 py-1 resize-none"
      />
      <button
        type="button"
        disabled={!text.trim()}
        onClick={() => {
          if (!text.trim()) return
          onSubmit(text.trim())
          setText('')
        }}
        className="w-full mt-1 py-1 bg-[#e8590c] text-white text-[11px] font-medium rounded-lg hover:bg-[#d14e0a] disabled:bg-gray-300 transition-colors"
      >
        + Notiz hinzufügen
      </button>
    </>
  )
}

// ═══════════════════════════════════════════════════════════
// HAUPT-SZENE
// ═══════════════════════════════════════════════════════════
// NEU: Brücken-Zugangsgerüst (Marktvergleich, "Brücken" – nur das
// Zugangsgerüst AN der Brücke, NICHT das Traggerüst/Lehrgerüst unter
// einer Brücke – das ist eine andere Norm, immer statisch
// einzelnachzuweisen, dafür gibt es bewusst kein CAD-Tool). Ersetzt
// beim Bauwerkstyp "Brücke" den Gebäude-Baukörper durch eine einfache
// Brückendeck-Kante mit Hängekonsolen – das Gerüst selbst (Rahmen,
// Beläge, Geländer) kommt unverändert aus derselben, bereits
// geprüften InstancedBauteile-Pipeline wie beim Gebäude.
function BridgeDeck3D({ building, visible }: { building: CADModel['building']; visible: boolean }) {
  if (!visible) return null
  const { lengthM, heightM, widthM } = building
  const w = widthM || 6
  const deckDicke = 0.6
  const konsolenAbstandM = 3
  const anzahlKonsolen = Math.max(2, Math.round(lengthM / konsolenAbstandM) + 1)

  return (
    <group position={[0, 0, -w / 2 - 0.5]}>
      {/* Brückendeck – eine Platte auf Höhe der Gerüst-Oberkante */}
      <mesh position={[0, heightM + deckDicke / 2, w / 2]} castShadow receiveShadow>
        <boxGeometry args={[lengthM + 1, deckDicke, w * 2]} />
        <meshStandardMaterial color="#8c8f94" roughness={0.85} />
      </mesh>
      {/* Hängekonsolen: verbinden Deck-Unterkante mit dem Gerüst darunter */}
      {Array.from({ length: anzahlKonsolen }).map((_, i) => {
        const x = -lengthM / 2 + (i * lengthM) / (anzahlKonsolen - 1)
        return (
          <mesh key={i} position={[x, heightM - 0.15, w / 4]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.03, 0.03, w / 2, 8]} />
            <meshStandardMaterial color="#3a3f47" roughness={0.5} metalness={0.7} />
          </mesh>
        )
      })}
    </group>
  )
}

// NEU: LOD-Steuerung – prüft die Kameradistanz und meldet nur bei
// tatsächlicher Stufen-Änderung zurück (kein State-Update pro Frame,
// das war genau das Problem, das der frühere useFrame-Killer behoben
// hat – hier wird bewusst nur bei echter Änderung neu gerendert).
function LODController({ target, onLevelChange }: { target: [number, number, number]; onLevelChange: (level: 0 | 1 | 2) => void }) {
  const { camera } = useThree()
  const letzteStufe = useRef<0 | 1 | 2>(0)
  useFrame(() => {
    const dx = camera.position.x - target[0]
    const dy = camera.position.y - target[1]
    const dz = camera.position.z - target[2]
    const distanz = Math.sqrt(dx * dx + dy * dy + dz * dz)
    // Relativ zur nutzbaren Zoom-Spanne (OrbitControls: minDistance=5,
    // maxDistance=150) statt absoluter Meter – so lösen Standard-Ansichten
    // bei GROSSEN Gebäuden (die von Haus aus einen größeren Startabstand
    // brauchen) nicht sofort eine LOD-Reduktion aus. Reduktion greift erst,
    // wenn wirklich nah am Zoom-Limit "rausgezoomt" wird.
    const stufe = lodStufe(distanz)
    if (stufe !== letzteStufe.current) {
      letzteStufe.current = stufe
      onLevelChange(stufe)
    }
  })
  return null
}

// Präsentationsmodus: Rasenfläche rund ums Gebäude auf weißem Grund (schematisch, keine Scan-Daten)
function GrasFlaeche({ model }: { model: CADModel }) {
  const w = model.building.widthM || 6
  const groesse = Math.max(model.building.lengthM, w) + 16
  const tex = useMemo(() => {
    const t = getGrasTex()
    if (!t) return null
    const c = t.clone()
    c.needsUpdate = true
    c.repeat.set(groesse / 3, groesse / 3)
    return c
  }, [groesse])
  useEffect(() => () => { tex?.dispose() }, [tex])
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, -w / 2 - 0.5]} receiveShadow>
      <planeGeometry args={[groesse, groesse]} />
      <meshStandardMaterial color="#ffffff" map={tex} roughness={1} />
    </mesh>
  )
}

function Scene({
  model,
  features,
  showBuilding,
  showScaffold,
  showDimensions,
  selectedComponent,
  onSelectComponent,
  onKontextmenue,
  visibleTypes,
  viewMode,
  bridgeMode,
  hiddenSides,
  hiddenLevels,
  measureMode,
  onMeasurePoint,
  customDimensions,
  messErgebnisse,
  dunklerHintergrund,
  pendingMeasurePoint,
  placementType,
  onPlacementClick,
  showEnvironment,
  removedCount,
  onSeiteUmschalten,
  griff,
}: Props) {
  const praes = useContext(FarbModusKontext) === 'praesentation'
  const statik = useContext(FarbModusKontext) === 'statik'
  const weiss = praes || statik // weißer Studio-Hintergrund ohne Himmel, Umgebung und Nebel
  const nacht = !!dunklerHintergrund && !weiss
  const buehne = buehnenFarben(nacht)
  const licht = weiss ? STUDIO_LICHT : BUEHNEN_LICHT
  // Mit eingeblendeter Umgebung (Nachbarhaus, Bäume) braucht die Szene einen sichtbaren Boden mit Horizont; sonst steht das Modell frei auf der Bühne
  const mitUmgebung = !!showEnvironment && !bridgeMode && !weiss
  const target: [number, number, number] = [0, model.building.heightM / 2, 0]
  // Schatten-Kamera eng ans Modell anpassen (Standardwerte sind viel zu groß
  // und verschwenden Auflösung).
  const extent = Math.max(model.building.lengthM, model.building.widthM || 6, model.totalHeightM) * 0.8 + 5
  const modelKey = `${model.fieldCount}-${model.levelCount}-${model.totalHeightM}-${(features || []).length}-${removedCount || 0}`
  // Hanglage: Gebäude und Gerüst werden um die Tieflage der Talseite angehoben, so dass die Talsohle auf dem Boden (y=0) sitzt.
  const hangHebung = bridgeMode ? 0 : hangDaten(model.building).hangM
  // Klickpunkte kommen in Weltkoordinaten; das Gerüst sitzt um hangHebung höher als seine Modellkoordinaten (Hang) → zurückrechnen,
  // sonst rastet die Treppe/das Bauteil auf eine falsche Lage ein bzw. steht zu hoch
  const platziereLokal = onPlacementClick ? (t: string, p: [number, number, number], sd: string, lv: number) => onPlacementClick(t, [p[0], p[1] - hangHebung, p[2]], sd, lv) : undefined
  const [lodLevel, setLodLevel] = useState<0 | 1 | 2>(0)
  // Umriss-Modus: jedes Feld gehört zu einer Kante (Schlüssel "k0" …); sonst leer
  const seitenVonFeld = useMemo(() => {
    const m = new Map<string, string>()
    for (const f of model.fields) if (f.kante !== undefined) m.set(f.id, kantenSchluessel(f.kante))
    return m.size > 0 ? m : undefined
  }, [model.fields])
  return (
    <group>
      <ShadowFreeze modelKey={modelKey} />
      <CameraController viewMode={viewMode} target={target} mitteZ={-((model.building.widthM || 0) / 2 + 0.5)} abstand={Math.max(6, (Math.hypot(model.building.lengthM + 3, (model.building.widthM || 6) + 3, model.totalHeightM + 2) * 1.35) / 1.536)} />
      <LODController target={target} onLevelChange={setLodLevel} />
      {/* Bühne: Präsentation/Statik weiß; sonst ruhiger Farbverlauf (hell oder dunkel) statt Himmel */}
      {weiss ? <color attach="background" args={[PRAESENTATION_HINTERGRUND]} /> : <BuehnenHintergrund oben={buehne.oben} unten={buehne.unten} />}
      {/* NEU (Optik-Überarbeitung): sorgt für echte Umgebungsreflexionen auf
          dem verzinkten Stahl – ohne das sieht Metall matt/plastikartig aus,
          egal wie gut die Grundfarbe gewählt ist. background={false}: nur
          für Reflexionen/Beleuchtung genutzt, der sichtbare Himmel bleibt <Sky>. */}
      <LokaleUmgebung staerke={licht.umgebung} />
      <ambientLight intensity={licht.grund} />
      <hemisphereLight args={['#dfe9f5', '#8c7a63', licht.himmel]} />
      <directionalLight
        position={[25, 35, 18]}
        intensity={licht.sonne}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-extent}
        shadow-camera-right={extent}
        shadow-camera-top={extent}
        shadow-camera-bottom={-extent}
        shadow-camera-near={1}
        shadow-camera-far={150}
        shadow-bias={-0.0005}
        shadow-normalBias={0.02}
      />
      {/* NEU: sanftes Gegenlicht von der anderen Seite – vermeidet komplett
          schwarze/unlesbare Schattenseiten am Gerüst, wie es bei echten
          Baustellenfotos durch Streulicht ohnehin nie vorkommt. */}
      <directionalLight position={[-20, 15, -15]} intensity={0.35} color="#dce8f5" />
      <BridgeDeck3D building={model.building} visible={showBuilding && !!bridgeMode} />
      <Umgebung3D model={model} visible={!!showEnvironment && !bridgeMode && !weiss} nacht={nacht} />
      {model.building.nordrichtungGrad != null && showBuilding && !bridgeMode && <Nordpfeil3D nordrichtungGrad={model.building.nordrichtungGrad} lengthM={model.building.lengthM} widthM={model.building.widthM} />}
      <group position={[0, hangHebung, 0]}>
        <GebaeudeAnzeige building={model.building} features={features || []} visible={showBuilding && !bridgeMode} onSeiteUmschalten={!measureMode && !placementType ? onSeiteUmschalten : undefined} platziere={placementType && onPlacementClick && !measureMode ? (pt) => platziereLokal?.(placementType, pt, '', -1) : undefined} onVerdeckt={() => { if (selectedComponent) onSelectComponent(null) }} />
        {showScaffold && statik && <Stabwerk3D components={model.components3D} visibleTypes={visibleTypes} />}
        {showScaffold && !statik && (
          <AllScaffoldComponents
            components={model.components3D}
            visibleTypes={visibleTypes}
            selectedComponent={selectedComponent}
            onSelectComponent={onSelectComponent}
            onKontextmenue={onKontextmenue}
            lodLevel={lodLevel}
            hiddenSides={hiddenSides}
            hiddenLevels={hiddenLevels}
            seitenVonFeld={seitenVonFeld}
            measureMode={measureMode}
            onMeasurePoint={onMeasurePoint}
            placementType={placementType}
            onPlacementClick={platziereLokal}
          />
        )}
        {showScaffold && !statik && griff && selectedComponent && !measureMode && !placementType && <><BauteilGriff model={model} id={selectedComponent} griff={griff} />{griff.anschlussMarker && griff.modus === 'verschieben' && <AnschlussMarker model={model} id={selectedComponent} />}</>}
        <DimensionLines model={model} visible={showDimensions} />
      </group>
      <CustomDimensionLines dimensions={customDimensions} pendingPoint={pendingMeasurePoint} />
      <MessErgebnisLinien ergebnisse={messErgebnisse} />
      {/* Boden. Präsentation: nur der Schattenwurf auf dem weißen Hintergrund (eine beleuchtete weiße Platte wird
          grau und hebt sich mit harter Kante vom weißen Hintergrund ab). Sonst: großer Boden, der am Horizont
          über den Nebel in die Himmelsfarbe übergeht statt an einer sichtbaren Kante zu enden. */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow userData={{ ohneRahmen: true }}>
        <planeGeometry args={[mitUmgebung ? 600 : 120, mitUmgebung ? 600 : 120]} />
        {mitUmgebung
          ? <meshStandardMaterial color={nacht ? NACHT_BODEN : '#a3ae9b'} roughness={0.95} />
          : <shadowMaterial transparent opacity={weiss ? 0.22 : buehne.schatten} />}
      </mesh>
      <HorizontNebel an={mitUmgebung} farbe={nacht ? NACHT_HINTERGRUND : HORIZONT_FARBE} />
      {praes && <GrasFlaeche model={model} />}
    </group>
  )
}

// ═══════════════════════════════════════════════════════════
// EXPORT: HAUPTKOMPONENTE – frameloop="demand": es wird nur dann neu
// gezeichnet, wenn sich wirklich etwas ändert (Kamera, Auswahl, Modell),
// nicht dauerhaft mit voller Bildrate. Das ist der wichtigste Schalter
// gegen "3D lässt sich nicht flüssig bewegen".
// ═══════════════════════════════════════════════════════════
function Scaffold3D({
  model,
  features,
  showBuilding,
  showScaffold,
  showDimensions,
  selectedComponent,
  onSelectComponent,
  onKontextmenue,
  visibleTypes,
  viewMode,
  onCanvasReady,
  onBildAufnahmeBereit,
  onInhaltBereit,
  bridgeMode,
  notes,
  onAddNote,
  hiddenSides,
  hiddenLevels,
  placementType,
  onPlacementClick,
  measureMode,
  onMeasurePoint,
  customDimensions,
  messErgebnisse,
  dunklerHintergrund,
  pendingMeasurePoint,
  showEnvironment,
  hoheQualitaet,
  farbModus = 'real',
  abbauMarkiert,
  mehrfachAuswahl,
  gesperrteIds,
  huellenZuerst,
  rahmenModus,
  onRahmen,
  echtesGebaeude,
  onRemoveComponent,
  onTreppeVerschieben,
  onReplaceComponent,
  systemId,
  artikelWahl,
  onArtikelWahl,
  onArtikelWahlGleiche,
  removedCount,
  platzierungIdVon,
  onBauteilZiehen,
  onSeiteUmschalten,
  griff,
}: Props) {
  // Esc schließt den Bauteil-Kasten
  useEffect(() => {
    if (!selectedComponent) return
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onSelectComponent(null) }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [selectedComponent, onSelectComponent])
  // Ziehen: ID der gerade gezogenen Platzierung (null = niemand zieht)
  const [ziehId, setZiehId] = useState<string | null>(null)
  const [treppeHinweis, setTreppeHinweis] = useState<string | null>(null)
  // Die Bauteil-Infobox liegt über dem 3D und verdeckte dort Bauteile (Klicks gingen an die Box). Standard: kleine Kurzzeile; Details auf Wunsch.
  const [infoOffen, setInfoOffen] = useState(false)
  const ziehKontext = useMemo<ZiehKontextWert | null>(
    () =>
      platzierungIdVon && onBauteilZiehen
        ? { ziehId, platzierungIdVon, start: setZiehId, bewegen: (pid: string, pos: [number, number, number], sd: string, lv: number) => onBauteilZiehen(pid, [pos[0], pos[1] - (bridgeMode ? 0 : hangDaten(model.building).hangM), pos[2]], sd, lv) } // Zielpunkt aus der Szene (um die Hang-Hebung höher) in Modellkoordinaten
        : null,
    [ziehId, platzierungIdVon, onBauteilZiehen, bridgeMode, model.building]
  )
  // Loslassen irgendwo (auch außerhalb des Gerüsts oder des Fensters) beendet das Ziehen.
  useEffect(() => {
    if (!ziehId) return
    const ende = () => { setZiehId(null); document.body.style.cursor = 'default' }
    window.addEventListener('pointerup', ende)
    window.addEventListener('pointercancel', ende)
    window.addEventListener('blur', ende)
    return () => {
      window.removeEventListener('pointerup', ende)
      window.removeEventListener('pointercancel', ende)
      window.removeEventListener('blur', ende)
    }
  }, [ziehId])

  const cameraDistance =
    Math.max(model.building.lengthM, model.building.heightM) * 2 + 8

  const contentRef = useRef<THREE.Group>(null)
  useEffect(() => { if (contentRef.current) onInhaltBereit?.(contentRef.current) }, [onInhaltBereit])

  const modelKeyLive = useMemo(
    // Manuell gesetzte Bauteile (id beginnt mit "manual-") zählen nicht mit: Sonst richtet sich die
    // Kamera bei jedem Platzieren neu aus und zoomt auf das ganze Gebäude zurück.
    () => `${model.building.lengthM}x${model.building.widthM}x${model.building.heightM}:${model.components3D.filter((c) => !c.id.startsWith('manual-')).length + (removedCount || 0)}`,
    [model, removedCount],
  )
  // Beim Ziehen bleibt der Rahmen-Schlüssel eingefroren: Ändert sich dabei die
  // Bauteilzahl (z. B. Treppe in eine oberste Lage), würde die Kamera sonst
  // mitten im Ziehen neu ausgerichtet und unter der Maus wegspringen.
  const eingefroren = useRef<string | null>(null)
  if (!ziehId) eingefroren.current = null
  else if (eingefroren.current === null) eingefroren.current = modelKeyLive
  const modelKey = ziehId && eingefroren.current !== null ? eingefroren.current : modelKeyLive
  const modellBox = useMemo(() => modellRahmen(model.components3D.filter((c) => !c.id.startsWith('manual-'))), [model.components3D])
  const cameraConfig = useMemo(
    () => ({
      position: [cameraDistance, cameraDistance * 0.6, cameraDistance] as [number, number, number],
      fov: 45,
    }),
    [cameraDistance]
  )

  // Bühne (Hintergrundverlauf, Raster): dunkel nur außerhalb von Präsentation und Statik
  const buehne = buehnenFarben(!!dunklerHintergrund && farbModus !== 'praesentation' && farbModus !== 'statik')
  return (
    <div className="w-full h-full rounded-xl overflow-hidden border border-black/10 relative" style={{ background: buehne.unten }}>
      <Canvas
        shadows
        onPointerMissed={() => { if (rahmenModus) return; if (selectedComponent || (mehrfachAuswahl && mehrfachAuswahl.size > 0)) onSelectComponent(null) }}
        camera={cameraConfig}
        frameloop="demand"
        events={zeigerEventsOhneZoomFehler}
        // Größe der Zeichenfläche aus der Layoutgröße des Rahmens (offsetWidth), nicht aus getBoundingClientRect: unter CSS-Zoom wäre die
        // Fläche sonst um den Zoomfaktor größer als ihr Rahmen, das Bild rechts und unten abgeschnitten und das Modell nicht mittig.
        resize={{ offsetSize: true }}
        dpr={[1, 2]}
        gl={{ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true }}
        onCreated={({ gl }) => { onCanvasReady?.(gl.domElement) }}
      >
        <AdaptiveDpr pixelated />
        {rahmenModus && onRahmen && <RahmenAuswahl model={model} visibleTypes={visibleTypes} hiddenSides={hiddenSides} hiddenLevels={hiddenLevels} onRahmen={onRahmen} />}
        <AdaptiveEvents />
        <FarbModusKontext.Provider value={farbModus}>
        <BuehneKontext.Provider value={buehne}>
        <AbbauMarkKontext.Provider value={abbauMarkiert ?? null}>
        <HuellenZuerstKontext.Provider value={!!huellenZuerst}>
        <GesperrtKontext.Provider value={gesperrteIds ?? null}>
        <MehrfachKontext.Provider value={mehrfachAuswahl ?? null}>
        <EchtesGebaeudeKontext.Provider value={echtesGebaeude ?? null}>
        <MjOptikKontext.Provider value={mjOptikFuerSystem(systemId)}>
        <ZiehKontext.Provider value={ziehKontext}>
        <group ref={contentRef}>
          <Scene
            model={model}
            onSeiteUmschalten={onSeiteUmschalten}
            features={features}
            showBuilding={showBuilding}
            showScaffold={showScaffold}
            showDimensions={showDimensions}
            selectedComponent={selectedComponent}
            onSelectComponent={onSelectComponent}
            onKontextmenue={onKontextmenue}
            visibleTypes={visibleTypes}
            viewMode={viewMode}
            bridgeMode={bridgeMode}
            hiddenSides={hiddenSides}
            hiddenLevels={hiddenLevels}
            measureMode={measureMode}
            onMeasurePoint={onMeasurePoint}
            customDimensions={customDimensions}
            messErgebnisse={messErgebnisse}
            dunklerHintergrund={dunklerHintergrund}
            pendingMeasurePoint={pendingMeasurePoint}
            placementType={placementType}
            onPlacementClick={onPlacementClick}
            showEnvironment={showEnvironment}
            removedCount={removedCount}
            griff={griff}
          />
        </group>
        </ZiehKontext.Provider>
        </MjOptikKontext.Provider>
        </EchtesGebaeudeKontext.Provider>
        </MehrfachKontext.Provider>
        </GesperrtKontext.Provider>
        </HuellenZuerstKontext.Provider>
        </AbbauMarkKontext.Provider>
        </BuehneKontext.Provider>
        </FarbModusKontext.Provider>
        {hoheQualitaet && (
          <Suspense fallback={null}>
            <Nachbearbeitung3D />
          </Suspense>
        )}
        <AutoFraming targetRef={contentRef} modelKey={modelKey} modellBox={modellBox} />
        <GroundingShadow targetRef={contentRef} modelKey={modelKey} />
        <BildAufnahmeGeber onBereit={onBildAufnahmeBereit} />
        {!(showEnvironment && !bridgeMode) && (
          <group userData={{ nichtImBild: true }}>
          <Grid
          position={[0, -0.01, 0]}
          args={[80, 80]}
          cellSize={1}
          cellThickness={0.4}
          cellColor={buehne.rasterZelle}
          sectionSize={5}
          sectionThickness={0.8}
          sectionColor={buehne.rasterHaupt}
          fadeDistance={45}
          fadeStrength={1}
          infiniteGrid
        />
          </group>
        )}
        <OrbitControls
          makeDefault
          enablePan
          enableZoom
          enableRotate
          enabled={!ziehId}
          enableDamping
          dampingFactor={0.08}
          zoomToCursor
          zoomSpeed={1.2}
          minDistance={ZOOM_NAH_M}
          maxDistance={ZOOM_FERN_M}
          maxPolarAngle={Math.PI / 2 - 0.02}
          target={[0, model.building.heightM / 2, 0]}
        />
      </Canvas>
      <div className="cad-papier absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap bg-white/90 backdrop-blur rounded-xl px-3 py-1.5 text-xs border border-black/10 pointer-events-none shadow-sm">
        <p>
          {placementType
            ? SETZ_HINWEIS
            : ziehId
              ? '✋ Ziehen: an die gewünschte Stelle am Gerüst bewegen, dann loslassen'
              : platzierungIdVon
                ? '🖱️ Links: Drehen | Rechts: Verschieben | Mausrad: Zoomen auf den Zeiger | Gesetzte Bauteile: anklicken und ziehen'
                : '🖱️ Links: Drehen | Rechts: Verschieben | Mausrad: Zoomen auf den Zeiger'}
        </p>
      </div>
      {selectedComponent && (() => {
        const comp = model.components3D.find((c) => c.id === selectedComponent)
        // NEU (CP-Pro-Marktvergleich, "Notizen"-Lücke): Notiz-Eingabe direkt
        // am ausgewählten Bauteil, additiv im bestehenden Info-Kasten –
        // nur sichtbar, wenn die aufrufende Seite notes/onAddNote übergibt.
        const bauteilNotizen = (notes || []).filter((n) => n.componentId === selectedComponent)
        if (!infoOffen) {
          return (
            <div className="cad-papier absolute top-2 right-2 flex items-center gap-1 bg-white/95 backdrop-blur rounded-full pl-3 pr-1 py-0.5 text-xs border border-black/10 shadow z-50 max-w-[260px]" data-testid="bauteil-kurz">
              <span className="truncate font-medium text-[#1d1d1f]" title={selectedComponent}>{comp?.name ?? selectedComponent}</span>
              <button type="button" onClick={() => setInfoOffen(true)} aria-label="Details zum Bauteil anzeigen" data-testid="bauteil-mehr" className="px-2 py-0.5 rounded-full text-[#0071e3] hover:bg-black/5">Details</button>
              <button type="button" onClick={() => onSelectComponent(null)} aria-label="Schließen" title="Schließen (Esc)" className="w-5 h-5 flex items-center justify-center rounded-full text-[#86868b] hover:bg-black/5">✕</button>
            </div>
          )
        }
        return (
          <div className="absolute top-4 right-4 bg-white/95 backdrop-blur rounded-xl px-4 py-3 text-sm border border-black/10 shadow-lg z-50 max-w-[240px]">
            <button
              type="button"
              onClick={() => setInfoOffen(false)}
              aria-label="Details einklappen"
              title="Details einklappen"
              className="absolute top-1.5 right-8 w-6 h-6 flex items-center justify-center rounded-full text-[#86868b] hover:bg-black/5 hover:text-[#1d1d1f]"
            >
              –
            </button>
            <button
              type="button"
              onClick={() => onSelectComponent(null)}
              aria-label="Schließen"
              title="Schließen (Esc)"
              className="absolute top-1.5 right-1.5 w-6 h-6 flex items-center justify-center rounded-full text-[#86868b] hover:bg-black/5 hover:text-[#1d1d1f]"
            >
              ✕
            </button>
            <p className="font-semibold text-[#1d1d1f] pr-6">{comp?.name}</p>
            <p className="text-xs text-[#86868b] mt-1">Art.-Nr.: {comp?.articleNumber}</p>
            <p className="text-[11px] text-[#86868b] mt-0.5 break-all" data-testid="bauteil-id">ID: {selectedComponent}</p>
            <p className="text-[11px] text-[#86868b] mt-0.5">Liegt etwas davor/dahinter? Alt+Klick wählt das nächste Teil.</p>
            {onTreppeVerschieben && comp?.id.startsWith('stair-') && (
              <div className="mt-2 pt-2 border-t border-black/10" data-testid="treppe-versetzen">
                <p className="text-[11px] text-[#86868b] mb-1">Treppe versetzen</p>
                <div className="flex gap-1">
                  <button type="button" data-testid="treppe-links" className="flex-1 px-2 py-1.5 text-xs rounded-lg border border-black/10 hover:bg-black/5" onClick={() => setTreppeHinweis(onTreppeVerschieben(-1))}>◀ nach links</button>
                  <button type="button" data-testid="treppe-rechts" className="flex-1 px-2 py-1.5 text-xs rounded-lg border border-black/10 hover:bg-black/5" onClick={() => setTreppeHinweis(onTreppeVerschieben(1))}>nach rechts ▶</button>
                </div>
                {treppeHinweis && <p className="text-[11px] text-amber-700 mt-1">{treppeHinweis}</p>}
              </div>
            )}
            {onRemoveComponent && comp && (
              <div className="mt-2 pt-2 border-t border-black/10">
                <button
                  onClick={() => onRemoveComponent(comp.id)}
                  className="w-full px-2 py-1.5 text-xs font-medium rounded-lg border border-red-200 text-red-600 hover:bg-red-50 transition-colors"
                  title="Entf-Taste geht auch. Über „Rückgängig“ oben holst du es zurück."
                >
                  {comp.id.startsWith('stair-') || comp.id.startsWith('manual-stair-') ? '🗑 Treppe entfernen' : '🗑 Bauteil entfernen'}
                </button>
              </div>
            )}
            {onArtikelWahl && comp && systemId && katalogListeFuerSystem(systemId) && (() => {
              const artikel = passendeArtikel(systemId, comp.type)
              return (
                <div className="mt-2 pt-2 border-t border-black/10">
                  <label className="block text-[10px] text-[#86868b] mb-1">Katalog-Artikel (Hersteller)</label>
                  {artikel.length === 0 ? (
                    <p className="text-[11px] text-[#86868b]">Keine Zuordnung im Katalog für diesen Bauteiltyp.</p>
                  ) : (
                    <select
                      key={comp.id}
                      value={artikelWahl?.[comp.id] ?? ''}
                      onChange={(e) => onArtikelWahl(comp.id, e.target.value || null)}
                      className="w-full px-2 py-1.5 text-xs rounded-lg border border-black/10 bg-white text-[#1d1d1f]"
                    >
                      <option value="">Kein Artikel gewählt</option>
                      {artikel.map((a) => (<option key={a.nr} value={a.nr}>{artikelLabel(a)}</option>))}
                    </select>
                  )}
                  {artikel.length > 0 && onArtikelWahlGleiche && (() => {
                    const gleiche = model.components3D.filter((c) => c.type === comp.type && c.articleNumber === comp.articleNumber).length
                    if (gleiche < 2) return null
                    const nr = artikelWahl?.[comp.id] ?? null
                    return (
                      <button
                        type="button"
                        onClick={() => onArtikelWahlGleiche(comp.id, nr)}
                        className="mt-1.5 w-full px-2 py-1.5 text-xs font-medium rounded-lg border border-black/10 text-[#1d1d1f] hover:bg-black/5 transition-colors"
                        title={`Gleicher Typ und gleicher Standard-Artikel (${comp.articleNumber})`}
                      >
                        {nr ? `Für alle ${gleiche} gleichen übernehmen` : `Wahl bei allen ${gleiche} gleichen entfernen`}
                      </button>
                    )
                  })()}
                </div>
              )
            })()}
            {onReplaceComponent && comp && (
              <div className="mt-2 pt-2 border-t border-black/10">
                <label className="block text-[10px] text-[#86868b] mb-1">Ersetzen durch …</label>
                <select
                  key={comp.id}
                  defaultValue=""
                  onChange={(e) => { if (e.target.value) onReplaceComponent(comp.id, e.target.value) }}
                  className="w-full px-2 py-1.5 text-xs rounded-lg border border-black/10 bg-white text-[#1d1d1f]"
                >
                  <option value="" disabled>Bauteil wählen …</option>
                  {CATALOG_ITEMS.map((it) => (
                    <option key={it.type} value={it.type}>{it.icon} {it.label}</option>
                  ))}
                </select>
              </div>
            )}
            {onAddNote && comp && (
              <div className="mt-2 pt-2 border-t border-black/10">
                {bauteilNotizen.length > 0 && (
                  <div className="space-y-1 mb-2 max-h-24 overflow-y-auto">
                    {bauteilNotizen.map((n) => (
                      <p key={n.id} className="text-[11px] text-[#424245] bg-[#f5f5f7] rounded-lg px-2 py-1 whitespace-pre-wrap">{n.text}</p>
                    ))}
                  </div>
                )}
                {/* key=comp.id: eigener State pro Bauteil, React setzt ihn beim
                    Bauteilwechsel durch Neumontage automatisch zurück – ohne
                    einen zusätzlichen setState-in-useEffect. */}
                <NoteInput key={comp.id} onSubmit={(text) => onAddNote(comp.id, comp.name, comp.type, text)} />
              </div>
            )}
          </div>
        )
      })()}
    </div>
  )
}

export default memo(Scaffold3D)
