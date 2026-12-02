// ============================================================
// SCAFFOLD OS – Gerüst-Maker: aus wenigen Eingaben ein einfaches Gebäude für die vorhandene CAD-Berechnung.
// Keine eigene Rechnung: das Ergebnis geht unverändert durch generateCADModel (dieselben Regeln wie im CAD).
// Grundriss: Seite für Seite (jede Wand mit eigener Länge, Ecke danach außen oder innen, rechtwinklig), Flachdach.
// Schematisch, kein Standsicherheitsnachweis.
// ============================================================

import type { BuildingParams } from '@/lib/calculations/cad-engine'
import { findeSystem } from '@/lib/calculations/geruest-systeme'
import { pruefeUmriss, umrissBox, umrissFlaecheSigned, rundUmriss, vornRundUmriss, VORNRUND_MIN_KANTEN, VORNRUND_MAX_KANTEN, type UmrissPunkt } from '@/lib/calculations/cad-umriss'

export interface MakerWand {
  /** Länge der Wand in m */
  laengeM: number
  /** Ecke am Ende der Wand: außen (nach innen abbiegend, Standard) oder innen (einspringende Ecke) */
  ecke: 'aussen' | 'innen'
  /** Gerüst an dieser Wand */
  geruest: boolean
  /** Feldlängen in m in Zählrichtung (beliebige Längen, kein Katalogzwang); ohne Angabe teilt die Berechnung selbst */
  feldfolgeM?: number[]
  /** Felder, die am Ende der Seite stehen (der Rest wird dazwischen automatisch aufgeteilt) */
  feldfolgeEndeM?: number[]
}

export type MakerForm = 'eckig' | 'rund' | 'vornrund'

export interface MakerRund { durchmesserM: number; kanten: number }
export interface MakerVornRund { breiteM: number; geradeM: number; kanten: number; geruest: { bogen: boolean; rueck: boolean; links: boolean; rechts: boolean } }
export const MAKER_RUND_START: MakerRund = { durchmesserM: 10, kanten: 12 }
export const MAKER_VORNRUND_START: MakerVornRund = { breiteM: 8, geradeM: 6, kanten: 8, geruest: { bogen: true, rueck: true, links: true, rechts: true } }

export interface MakerEingabe {
  systemId: string
  /** Grundform; ohne Angabe eckig (Seite für Seite) */
  form?: MakerForm
  rund?: MakerRund
  vornrund?: MakerVornRund
  waende: MakerWand[]
  hoeheM: number
  breiteM: number
  treppe: boolean
  /** Ein Anker pro Ecke (Endfeld jeder Kante, jede 2. Lage), nur eckige Grundrisse */
  eckAnker?: boolean
}

export const MAKER_GRENZEN = { laengeM: [0.5, 100], hoeheM: [2, 60] } as const
export const MAKER_MAX_WAENDE = 16
const SCHLIESS_TOLERANZ_M = 0.011

export type MakerVorlageId = 'rechteck' | 'l-form' | 'u-form' | 't-form'
export const MAKER_VORLAGEN: { id: MakerVorlageId; label: string }[] = [
  { id: 'rechteck', label: 'Rechteck' }, { id: 'l-form', label: 'L-Form' }, { id: 'u-form', label: 'U-Form' }, { id: 't-form', label: 'T-Form' },
]

const w = (laengeM: number, ecke: 'a' | 'i' = 'a'): MakerWand => ({ laengeM, ecke: ecke === 'a' ? 'aussen' : 'innen', geruest: true })
/** Vorlagen sind geschlossene Grundrisse (Seite 1 = Vorderseite). Längen sind Startwerte zum Ändern. */
export function makerVorlage(id: MakerVorlageId): MakerWand[] {
  switch (id) {
    case 'rechteck': return [w(10), w(8), w(10), w(8)]
    case 'l-form': return [w(10), w(5), w(4, 'i'), w(3), w(6), w(8)]
    case 'u-form': return [w(12), w(9), w(4), w(5, 'i'), w(4, 'i'), w(5), w(4), w(9)]
    case 't-form': return [w(12), w(4), w(4, 'i'), w(5), w(4), w(5, 'i'), w(4), w(4)]
  }
}

export interface MakerGrundriss {
  /** Eckpunkte in der Reihenfolge der Wände (Wand i läuft von Punkt i zu Punkt i+1) */
  punkte: UmrissPunkt[]
  /** Endpunkt der letzten Wand (bei geschlossenem Grundriss = Startpunkt) */
  ende: UmrissPunkt
  /** Abstand des Endpunkts der letzten Wand zum Startpunkt in m (0 = geschlossen) */
  schlussLuecke: { dx: number; dz: number } | null
  /** Wände, deren Länge allein den Grundriss schließen würde (Seite ab 1, neue Länge in m); leer = nicht mit einer Länge lösbar */
  vorschlaege: { seite: number; laengeM: number }[]
}

/** Wände → Eckpunkte. Start oben links, erste Wand nach rechts (Vorderseite, z = 0), danach jeweils 90° abbiegen. */
export function makerGrundriss(waende: MakerWand[]): MakerGrundriss {
  let x = 0, z = 0, dx = 1, dz = 0
  const punkte: UmrissPunkt[] = [{ x, z }]
  const richtungen: [number, number][] = []
  waende.forEach((wd, i) => {
    richtungen.push([dx, dz])
    x += dx * wd.laengeM; z += dz * wd.laengeM
    punkte.push({ x, z })
    // Außenecke: Drehung nach rechts (dx,dz) → (-dz,dx) ; Innenecke: nach links
    ;[dx, dz] = wd.ecke === 'aussen' ? [-dz, dx] : [dz, -dx]
    void i
  })
  const ende = punkte[punkte.length - 1]
  const luecke = { dx: Math.round(ende.x * 100) / 100, dz: Math.round(ende.z * 100) / 100 }
  const zu = Math.abs(luecke.dx) <= SCHLIESS_TOLERANZ_M && Math.abs(luecke.dz) <= SCHLIESS_TOLERANZ_M
  const vorschlaege: { seite: number; laengeM: number }[] = []
  if (!zu) {
    // Verlängert man Wand i um d, verschiebt sich der Endpunkt um d·Richtung(i). Schließt sich der Grundriss, wenn Endpunkt − d·r = Start.
    waende.forEach((wd, i) => {
      const [rx, rz] = richtungen[i]
      const d = luecke.dx * rx + luecke.dz * rz
      const quer = luecke.dx * -rz + luecke.dz * rx
      const neu = Math.round((wd.laengeM - d) * 100) / 100
      if (Math.abs(quer) <= SCHLIESS_TOLERANZ_M && neu >= MAKER_GRENZEN.laengeM[0]) vorschlaege.push({ seite: i + 1, laengeM: neu })
    })
    vorschlaege.sort((p, q) => Math.abs(p.laengeM - waende[p.seite - 1].laengeM) - Math.abs(q.laengeM - waende[q.seite - 1].laengeM))
  }
  punkte.pop() // letzter Punkt = Startpunkt (bei geschlossenem Grundriss)
  return { punkte, ende: { x: ende.x, z: ende.z }, schlussLuecke: zu ? null : luecke, vorschlaege }
}

const de = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 2 })

/** Eckpunkte (so, wie die Engine sie führt) und Gerüst-Flag je Kante für Rund und Vorn rund; null bei eckig. */
export function makerFormGrundriss(e: MakerEingabe): { punkte: UmrissPunkt[]; geruest: boolean[]; gruppen: string[] } | null {
  if (e.form === 'rund') {
    const r = e.rund ?? MAKER_RUND_START
    const punkte = rundUmriss(r.durchmesserM, r.kanten)
    return { punkte, geruest: punkte.map(() => true), gruppen: punkte.map(() => 'Bogen') }
  }
  if (e.form === 'vornrund') {
    const v = e.vornrund ?? MAKER_VORNRUND_START
    const punkte = vornRundUmriss(v.breiteM, v.geradeM, v.kanten)
    const eps = 0.02
    const gruppen = punkte.map((p, i) => {
      const q = punkte[(i + 1) % punkte.length]
      if (Math.abs(p.z - q.z) < eps && Math.abs(p.z) < eps) return 'rueck'
      if (Math.abs(p.x - q.x) < eps && Math.abs(p.x) < eps) return 'links'
      if (Math.abs(p.x - q.x) < eps && Math.abs(p.x - v.breiteM) < eps) return 'rechts'
      return 'bogen'
    })
    return { punkte, geruest: gruppen.map((g) => v.geruest[g as keyof MakerVornRund['geruest']]), gruppen }
  }
  return null
}

/** Meldungen zu unbrauchbaren Eingaben; leer = berechenbar. */
export function pruefeMakerEingabe(e: MakerEingabe): string[] {
  const m: string[] = []
  const bereich = (wert: number, [von, bis]: readonly [number, number], name: string) => {
    if (!Number.isFinite(wert) || wert < von || wert > bis) m.push(`${name} bitte zwischen ${de(von)} und ${de(bis)} m eingeben.`)
  }
  const form = e.form ?? 'eckig'
  if (form === 'eckig') e.waende.forEach((wd, i) => bereich(wd.laengeM, MAKER_GRENZEN.laengeM, `Länge Seite ${i + 1}:`))
  if (form === 'rund') {
    const r = e.rund ?? MAKER_RUND_START
    bereich(r.durchmesserM, [2.5, 100], 'Durchmesser')
    if (!Number.isFinite(r.kanten) || r.kanten < 6 || r.kanten > 60) m.push('Kanten bitte zwischen 6 und 60 eingeben.')
  }
  if (form === 'vornrund') {
    const v = e.vornrund ?? MAKER_VORNRUND_START
    bereich(v.breiteM, [2.5, 100], 'Breite')
    bereich(v.geradeM, [0.5, 100], 'Tiefe des geraden Teils')
    if (!Number.isFinite(v.kanten) || v.kanten < VORNRUND_MIN_KANTEN || v.kanten > VORNRUND_MAX_KANTEN) m.push(`Kanten im Bogen bitte zwischen ${VORNRUND_MIN_KANTEN} und ${VORNRUND_MAX_KANTEN} eingeben.`)
  }
  bereich(e.hoeheM, MAKER_GRENZEN.hoeheM, 'Höhe')
  const sys = findeSystem(e.systemId)
  if (!sys) m.push('Bitte ein System wählen.')
  else if (!sys.rahmenBreitenM.some((b) => Math.abs(b - e.breiteM) < 1e-6)) m.push('Diese Breite gibt es im gewählten System nicht.')
  if (form === 'eckig') {
    if (e.waende.length < 4) m.push('Ein Grundriss braucht mindestens 4 Seiten.')
    if (e.waende.length > MAKER_MAX_WAENDE) m.push(`Höchstens ${MAKER_MAX_WAENDE} Seiten möglich.`)
    if (!e.waende.some((wd) => wd.geruest)) m.push('Bitte mindestens eine Seite mit Gerüst wählen.')
  } else if (m.length === 0) {
    const fg = makerFormGrundriss(e)
    if (fg && !fg.geruest.some(Boolean)) m.push('Bitte mindestens eine Seite mit Gerüst wählen.')
  }
  if (m.length > 0) return m
  if (form !== 'eckig') {
    // Kantennummern der Fehlertexte entsprechen der Reihenfolge im Grundriss
    return pruefeUmriss(makerFormGrundriss(e)!.punkte)
  }
  const g = makerGrundriss(e.waende)
  if (g.schlussLuecke) {
    const tipps = g.vorschlaege.slice(0, 2).map((v) => `Seite ${v.seite} ${de(v.laengeM)} m`)
    m.push(`Der Grundriss schließt sich nicht (Abweichung ${de(g.schlussLuecke.dx)} m nach rechts, ${de(g.schlussLuecke.dz)} m nach unten).${tipps.length ? ` Mit einer Änderung ginge es zum Beispiel so: ${tipps.join(' oder ')}.` : ' Bitte Längen und Ecken prüfen.'}`)
    return m
  }
  // Kantennummern der Fehlertexte entsprechen den Seitennummern
  for (const f of pruefeUmriss(g.punkte)) m.push(f.replace(/Kante (\d+)/g, 'Seite $1'))
  return m
}

/**
 * Index der Wand i in der Reihenfolge, in der die Engine die Kanten führt (sie dreht den Umlauf so, dass die Normalen nach außen zeigen).
 * Ergebnis passend zu normalisiereUmriss / kantenHoehenNormalisiert in cad-umriss.ts.
 */
export function makerKantenIndex(punkte: UmrissPunkt[]): (i: number) => number {
  const n = punkte.length
  const gedreht = umrissFlaecheSigned(punkte.map((q) => ({ x: Math.round(q.x * 100) / 100, z: Math.round(q.z * 100) / 100 }))) > 0
  return (i) => (gedreht ? (n - 2 - i + 2 * n) % n : i)
}

/** Eingabe → Gebäude für die CAD-Berechnung. */
export function makerZuGebaeude(e: MakerEingabe): BuildingParams {
  const fg = makerFormGrundriss(e)
  let punkte: UmrissPunkt[]
  let nurKanten: number[] | undefined
  let feldFolge: Record<number, number[]> | undefined
  let feldFolgeEnde: Record<number, number[]> | undefined
  if (fg) {
    // Rund / vorn rund: Punkte liegen schon so, wie die Engine sie führt (Vorderseite = größtes z)
    punkte = fg.punkte
    nurKanten = fg.geruest.every(Boolean) ? undefined : fg.geruest.map((g, i) => (g ? i : -1)).filter((i) => i >= 0)
  } else {
    const g = makerGrundriss(e.waende)
    // Plan-z wächst nach unten; die Engine hat die Vorderseite bei größtem z → Spiegelung, damit Seite 1 vorne liegt
    punkte = g.punkte.map((p) => ({ x: p.x, z: -p.z }))
    nurKanten = e.waende.every((wd) => wd.geruest) ? undefined : (() => {
      const idx = makerKantenIndex(punkte)
      return e.waende.map((wd, i) => (wd.geruest ? idx(i) : -1)).filter((i) => i >= 0)
    })()
    if (e.waende.some((wd) => (wd.feldfolgeM && wd.feldfolgeM.length > 0) || (wd.feldfolgeEndeM && wd.feldfolgeEndeM.length > 0))) {
      const idx = makerKantenIndex(punkte)
      feldFolge = {}; feldFolgeEnde = {}
      e.waende.forEach((wd, i) => {
        if (!wd.geruest) return
        if (wd.feldfolgeM && wd.feldfolgeM.length > 0) feldFolge![idx(i)] = wd.feldfolgeM
        if (wd.feldfolgeEndeM && wd.feldfolgeEndeM.length > 0) feldFolgeEnde![idx(i)] = wd.feldfolgeEndeM
      })
    }
  }
  const box = umrissBox(punkte)
  return {
    lengthM: box.lengthM, widthM: box.widthM, heightM: e.hoeheM, eavesHeightM: e.hoeheM, roofHeightM: 0,
    roofForm: 'flachdach', floors: Math.max(1, Math.round(e.hoeheM / 3)), floorHeightsM: [],
    windowCount: 0, doorCount: 0, balconyCount: 0, overhangM: 0, setbackM: 0,
    sides: ['front', 'back', 'left', 'right'],
    umriss: punkte,
    ...(nurKanten ? { geruestNurKanten: nurKanten } : {}),
    ...(feldFolge ? { feldFolgeKanten: feldFolge, feldFolgeEndeKanten: feldFolgeEnde } : {}),
    ...(e.eckAnker && !fg ? { eckAnker: true } : {}),
    geruestOptionen: { breiteM: e.breiteM, treppe: e.treppe },
  } as BuildingParams
}

/** Gesamtgewicht aus Stückliste; Positionen ohne hinterlegtes Gewicht zählen nicht mit und werden gemeldet. */
export function makerGewicht(positionen: { quantity: number; weightKg: number }[]): { kg: number; ohneGewicht: number } {
  let kg = 0, ohne = 0
  for (const p of positionen) { if (p.weightKg > 0) kg += p.quantity * p.weightKg; else ohne++ }
  return { kg, ohneGewicht: ohne }
}
