// ============================================================
// SCAFFOLD OS – Gerüst per Text beschreiben („Vorderseite: 3 Felder à 3 m, dann 1 Feld à 1 m, Anker an Anfang und Ende“)
//
// Die KI liest den Satz nur in eine strukturierte Beschreibung (Seite, Feldfolge mit Längen, Lagen, Anker). Hier wird sie lokal geprüft und
// gegen das Modell geplant. Die Geometrie entsteht ausschließlich durch die vorhandene Gerüstfeld-Erzeugung (geruestfeldErzeugen) –
// dieselbe wie beim Setzen per Klick. Nichts wird geraten: fehlende Lagen/Breiten kommen aus dem vorhandenen Gerüst dieser Seite.
// Verankerung (Annahme, in der Vorschau benannt): Anker in der Mitte des ersten und/oder letzten Feldes, in jeder 2. Lage ab Lage 2 –
// so setzt auch die automatische Verankerung (Fassadenanker, ab Gebäudehöhe > 6 m).
// ============================================================

import type { CADModel, ManualPlacement } from '@/lib/calculations/cad-engine'
import { geruestfeldErzeugen, seitenStelle } from '@/lib/cad/geruestfeld'

export type BauSeite = 'front' | 'back' | 'left' | 'right'
export interface FeldGruppe { laengeM: number; anzahl: number }
export interface GeruestBauBefehl {
  seite: BauSeite
  /** Reihenfolge entlang der Seite, wie im Satz genannt */
  gruppen: FeldGruppe[]
  /** null = Lagenzahl des vorhandenen Gerüsts dieser Seite */
  lagen: number | null
  /** null = Breite des vorhandenen Gerüsts dieser Seite */
  breiteM: number | null
  anker: { anfang: boolean; ende: boolean } | null
}

export type BauAktion = { felder: Omit<ManualPlacement, 'id'>[]; anker: Omit<ManualPlacement, 'id'>[] }
export type BauPlan = { ok: true; aktion: BauAktion; vorschau: string } | { ok: false; grund: string }

const NAME: Record<BauSeite, string> = { front: 'Vorderseite', back: 'Rückseite', left: 'linke Seite', right: 'rechte Seite' }
const r2 = (v: number) => Math.round(v * 100) / 100
const m = (v: number) => r2(v).toLocaleString('de-DE', { maximumFractionDigits: 2 })

export const MAX_GRUPPEN = 8
export const MAX_FELDER = 60

/** Prüft die Rohbeschreibung der KI. Nur plausible Werte; alles andere wird mit klarem Grund abgelehnt. */
export function pruefeBauBeschreibung(r: Record<string, unknown>, seiteVon: (v: unknown) => BauSeite | null, zahlVon: (v: unknown) => number | null):
  { ok: true; befehl: GeruestBauBefehl } | { ok: false; grund: string } {
  const seite = seiteVon(r.seite)
  if (!seite) return { ok: false, grund: 'Die Seite fehlt oder ist unklar. Erlaubt: vorne, hinten, links, rechts.' }
  const roh = Array.isArray(r.felder) ? r.felder : []
  if (roh.length === 0) return { ok: false, grund: 'Es fehlt die Feldfolge (zum Beispiel „3 Felder à 3 m, dann 1 Feld à 1 m“).' }
  if (roh.length > MAX_GRUPPEN) return { ok: false, grund: `Zu viele Abschnitte (höchstens ${MAX_GRUPPEN}).` }
  const gruppen: FeldGruppe[] = []
  for (const g of roh) {
    const o = (g && typeof g === 'object' ? g : {}) as Record<string, unknown>
    const l = zahlVon(o.laenge_m)
    const a = o.anzahl === undefined || o.anzahl === null ? 1 : zahlVon(o.anzahl)
    if (l === null || !(l > 0.3 && l <= 4)) return { ok: false, grund: 'Eine Feldlänge fehlt oder liegt nicht zwischen 0,3 und 4 m.' }
    if (a === null || !Number.isInteger(a) || a < 1 || a > MAX_FELDER) return { ok: false, grund: 'Die Anzahl der Felder muss eine ganze Zahl von 1 bis 60 sein.' }
    gruppen.push({ laengeM: r2(l), anzahl: a })
  }
  if (gruppen.reduce((s, g) => s + g.anzahl, 0) > MAX_FELDER) return { ok: false, grund: `Zu viele Felder insgesamt (höchstens ${MAX_FELDER}).` }
  let lagen: number | null = null
  if (r.lagen !== null && r.lagen !== undefined) {
    const l = zahlVon(r.lagen)
    if (l === null || !Number.isInteger(l) || l < 1 || l > 30) return { ok: false, grund: 'Die Anzahl Lagen muss eine ganze Zahl von 1 bis 30 sein.' }
    lagen = l
  }
  let breiteM: number | null = null
  if (r.breite_m !== null && r.breite_m !== undefined) {
    const b = zahlVon(r.breite_m)
    if (b === null || !(b >= 0.3 && b <= 2)) return { ok: false, grund: 'Die Gerüstbreite muss zwischen 0,3 und 2 m liegen.' }
    breiteM = r2(b)
  }
  const ar = r.anker && typeof r.anker === 'object' ? (r.anker as Record<string, unknown>) : null
  const anker = ar && (ar.anfang === true || ar.ende === true) ? { anfang: ar.anfang === true, ende: ar.ende === true } : null
  return { ok: true, befehl: { seite, gruppen, lagen, breiteM, anker } }
}

/** Plant die Felder (und Anker) gegen das Modell. Baut noch nichts – liefert Platzierungen und die Vorschau. */
export function planeGeruestBauen(b: GeruestBauBefehl, model: CADModel | null): BauPlan {
  if (!model || model.fields.length === 0) return { ok: false, grund: 'Es gibt noch kein Gerüstmodell. Bitte zuerst das Gerüst berechnen lassen.' }
  const system = model.system
  if (!system) return { ok: false, grund: 'Kein Gerüstsystem gewählt.' }
  const seitenFelder = model.fields.filter((f) => f.side === b.seite)
  if (seitenFelder.length === 0) return { ok: false, grund: `An der ${NAME[b.seite]} gibt es kein Gerüst, an dem die Felder ausgerichtet werden können.` }
  if (new Set(seitenFelder.map((f) => f.kante ?? 0)).size > 1) return { ok: false, grund: `An der ${NAME[b.seite]} gibt es mehrere Kanten. Bitte das Gerüstfeld-Werkzeug mit Klick im Modell nutzen.` }

  const unterste = Math.min(...seitenFelder.map((f) => f.levelIndex))
  const vorlage = seitenFelder.find((f) => f.levelIndex === unterste) ?? seitenFelder[0]
  const lagenVorhanden = new Set(seitenFelder.map((f) => f.levelIndex)).size
  const lagen = b.lagen ?? lagenVorhanden
  const breite = b.breiteM ?? vorlage.widthM
  const lage0 = model.levels.find((l) => l.index === unterste)
  const geschossH = lage0?.heightM ?? system.rasterHoeheM
  const aufstand = vorlage.positionY

  const gesamt = r2(b.gruppen.reduce((s, g) => s + g.laengeM * g.anzahl, 0))
  const seitenLaenge = r2(seitenFelder.filter((f) => f.levelIndex === unterste).reduce((s, f) => s + f.lengthM, 0))
  if (gesamt > seitenLaenge + 0.01) return { ok: false, grund: `Die Felder ergeben ${m(gesamt)} m, die ${NAME[b.seite]} hat aber nur ${m(seitenLaenge)} m Gerüstlänge.` }

  // Jedes Feld einzeln gegen die vorhandene Erzeugung prüfen und platzieren
  const felder: Omit<ManualPlacement, 'id'>[] = []
  const stellen: { x: number; z: number }[] = []
  const hinweise = new Set<string>()
  let abstand = 0
  for (const g of b.gruppen) {
    for (let i = 0; i < g.anzahl; i++) {
      const st = seitenStelle(model, b.seite, abstand, g.laengeM)
      if (!st) return { ok: false, grund: `Die Stelle an der ${NAME[b.seite]} lässt sich nicht bestimmen.` }
      const angaben = { feldlaengeM: g.laengeM, breiteM: breite, lagen, geschosshoeheM: geschossH, aufstandM: aufstand, systemId: system.id }
      const probe = geruestfeldErzeugen(model, { ...angaben, side: b.seite, klickX: st[0], klickZ: st[1], id: 'text-probe' })
      if (!probe.ok) return { ok: false, grund: probe.fehler ?? 'Das Feld lässt sich so nicht erzeugen.' }
      probe.hinweise.forEach((h) => hinweise.add(h))
      felder.push({ type: 'geruestfeld', side: b.seite, levelIndex: 0, positionX: st[0], positionY: aufstand, positionZ: st[1], feld: angaben })
      stellen.push({ x: st[0], z: st[1] })
      abstand = r2(abstand + g.laengeM)
    }
  }

  const anker: Omit<ManualPlacement, 'id'>[] = []
  if (b.anker) {
    const orte = [...(b.anker.anfang ? [stellen[0]] : []), ...(b.anker.ende && stellen.length > 1 ? [stellen[stellen.length - 1]] : [])]
    for (const o of orte) {
      for (let al = 0; (al * 2 + 2) <= lagen; al++) {
        anker.push({ type: 'anchor', side: b.seite, levelIndex: al * 2 + 1, positionX: o.x, positionY: aufstand + (al * 2 + 2) * geschossH, positionZ: o.z })
      }
    }
  }

  const folge = b.gruppen.map((g) => `${g.anzahl} × ${m(g.laengeM)} m`).join(' + ')
  const ankerText = b.anker
    ? ` Anker (Annahme: in Lage 2, 4, … je ${b.anker.anfang && b.anker.ende ? 'am ersten und letzten Feld' : b.anker.anfang ? 'am ersten Feld' : 'am letzten Feld'}): ${anker.length}.`
    : ''
  const rest = gesamt < seitenLaenge - 0.01 ? ` Die ${NAME[b.seite]} hat ${m(seitenLaenge)} m Gerüstlänge; ${m(seitenLaenge - gesamt)} m bleiben ohne neue Felder.` : ''
  const hin = hinweise.size ? ` ${[...hinweise].join(' ')}` : ''
  return {
    ok: true,
    aktion: { felder, anker },
    vorschau: `${NAME[b.seite]}: ${felder.length} Felder (${folge} = ${m(gesamt)} m), ${lagen} Lage${lagen === 1 ? '' : 'n'}, Breite ${m(breite)} m.${ankerText}${rest}${hin}`,
  }
}
