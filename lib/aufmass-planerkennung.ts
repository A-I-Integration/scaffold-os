// ============================================================
// SCAFFOLD OS – Aufmaß-Cockpit: Planerkennung aus einer DXF-Zeichnung (reine Logik)
//
// Die Zeichnung wird mit demselben Leser wie im CAD gelesen (lib/cad/dxf-umriss.ts): ohne KI, ohne Netz, die Datei
// verlässt den Browser nicht. Hier wird das Ergebnis für das Aufmaß aufbereitet:
//   1. Prüfliste: Was wurde erkannt, was ist zu prüfen, was fehlt (Kontur, Maßstab, Höhe, Fenster/Türen, Dach).
//   2. Fassaden: aus einem rechteckigen Grundriss die vier Gebäudeseiten mit Länge, Höhe und ihren Öffnungen;
//      aus jeder anderen Form eine Fassade je Außenkante (ohne Öffnungen, weil die Seite nicht eindeutig ist).
//   3. Übernahme in Schritt 2. Übernommene Fassaden tragen das Kennzeichen „aus dem Plan“, bis sie von Hand
//      gespeichert (bestätigt) wurden – das Cockpit zeigt sie bis dahin orange.
// Nichts wird ergänzt: fehlt die Höhe im Plan, bleibt sie offen.
// ============================================================
import type { DxfLeseErgebnis, DxfUmrissErgebnis } from '@/lib/cad/dxf-umriss'
import { DXF_FORM_NAME } from '@/lib/cad/dxf-umriss'
import type { DxfSeite } from '@/lib/cad/dxf-oeffnungen'
import { umrissKanten } from '@/lib/calculations/cad-umriss'
import type { Oeffnung } from '@/lib/aufmass-oeffnungen'

export type PlanStatus = 'erkannt' | 'pruefen' | 'fehlt'
export interface PlanPunkt { id: 'kontur' | 'massstab' | 'hoehe' | 'oeffnungen' | 'dach'; name: string; status: PlanStatus; text: string }
export interface PlanFassade { name: string; seite: DxfSeite | null; laengeM: number; hoeheM: number | null; oeffnungen: Omit<Oeffnung, 'id'>[] }

const m = (v: number) => v.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const k = (v: number) => (Math.round(v * 100) / 100).toFixed(2).replace('.', ',')
const r2 = (v: number) => Math.round(v * 100) / 100
const EINHEIT: Record<string, string> = { m: 'Meter', cm: 'Zentimeter', mm: 'Millimeter', inch: 'Zoll', in: 'Zoll' }

const hoeheVon = (e: DxfUmrissErgebnis): number | null => {
  const h = e.teile && e.teile.length > 0 && e.teile.every((t) => t.hoeheM > 0 && Math.abs(t.hoeheM - e.teile![0].hoeheM) < 0.005) ? e.teile[0].hoeheM : null
  return h ?? e.ansicht?.wandhoeheM ?? e.textAngaben.traufhoeheM ?? null
}
const istRechteck = (e: DxfUmrissErgebnis) => e.form === 'rechteck' && e.rechtwinklig

/** Prüfliste zur gelesenen Zeichnung. */
export function planPunkte(e: DxfLeseErgebnis): PlanPunkt[] {
  if (!e.ok) return [{ id: 'kontur', name: 'Gebäudekontur', status: 'fehlt', text: e.hinweise.join(' ') || 'Kein geschlossener Umriss gefunden.' }]
  const h = hoeheVon(e)
  const o = e.oeffnungen
  const fenster = o?.liste.filter((x) => x.art === 'fenster').length ?? 0, tueren = o?.liste.filter((x) => x.art === 'tuer').length ?? 0
  const dach = e.textAngaben.dachform, first = e.textAngaben.hoeheM ?? e.ansicht?.firstM ?? null
  return [
    { id: 'kontur', name: 'Gebäudekontur', status: e.rechtwinklig ? 'erkannt' : 'pruefen', text: `${DXF_FORM_NAME[e.form]}, ${m(e.laengeM)} × ${m(e.breiteM)} m${e.rechtwinklig ? '' : ' – schräge Wände, bitte prüfen'}` },
    { id: 'massstab', name: 'Maßstab', status: e.einheitQuelle === 'geschaetzt' ? 'pruefen' : 'erkannt', text: e.einheitQuelle === 'geschaetzt' ? `Einheit nicht in der Datei genannt, angenommen: ${EINHEIT[e.einheit ?? ''] ?? 'unbekannt'}` : `${EINHEIT[e.einheit ?? ''] ?? 'Einheit'} laut Zeichnung` },
    { id: 'hoehe', name: 'Wandhöhe', status: h !== null ? 'erkannt' : 'fehlt', text: h !== null ? `${m(h)} m (${e.teile?.[0]?.hinweis?.includes('Ansicht') ? 'aus der Ansicht gemessen' : 'aus der Beschriftung'})` : 'Im Plan nicht gefunden – bitte je Fassade eintragen' },
    { id: 'oeffnungen', name: 'Fenster und Türen', status: !o || o.liste.length === 0 ? 'fehlt' : o.hinweise.length > 0 || !istRechteck(e) ? 'pruefen' : 'erkannt',
      text: !o || o.liste.length === 0 ? 'Keine Ansicht mit Öffnungen gefunden' : `${fenster} Fenster, ${tueren} ${tueren === 1 ? 'Tür' : 'Türen'} an ${o.seiten.length} ${o.seiten.length === 1 ? 'Seite' : 'Seiten'}${o.hinweise.length ? ' – ' + o.hinweise.join(' ') : ''}` },
    { id: 'dach', name: 'Dach', status: dach ? 'erkannt' : first !== null && h !== null && first > h + 0.3 ? 'pruefen' : 'fehlt',
      text: dach ? `${dach}${first !== null ? `, First ${m(first)} m` : ''}` : first !== null && h !== null && first > h + 0.3 ? `Dachform nicht genannt; eine Ansicht reicht bis ${m(first)} m` : 'Keine Angabe im Plan' },
  ]
}

/** Lage einer Öffnung als Abstand von der linken Fassadenkante, von außen gesehen (Umkehrung der Modell-Lage aus dxf-oeffnungen). */
function abstandVonLinks(seite: DxfSeite, mitteM: number, breiteM: number, fassadeM: number): number {
  const u = seite === 'front' || seite === 'left' ? mitteM : -mitteM
  return r2(fassadeM / 2 + u - breiteM / 2)
}

/** Fassaden aus der Zeichnung; die erste ist die Hauptfassade (Vorderseite). */
export function fassadenAusPlan(e: DxfUmrissErgebnis): PlanFassade[] {
  const h = hoeheVon(e)
  if (istRechteck(e)) {
    const seiten: [DxfSeite, string, number][] = [['front', 'Hauptfassade', e.laengeM], ['back', 'Rückseite', e.laengeM], ['left', 'Linke Seite', e.breiteM], ['right', 'Rechte Seite', e.breiteM]]
    return seiten.map(([seite, name, laenge]) => ({
      name, seite, laengeM: laenge, hoeheM: h,
      oeffnungen: (e.oeffnungen?.liste ?? []).filter((o) => o.seite === seite).map((o) => ({ art: o.art, breiteM: o.breiteM, hoeheM: o.hoeheM, abstandM: abstandVonLinks(seite, o.mitteM, o.breiteM, laenge), bruestungM: o.untenM })).sort((a, b) => a.abstandM - b.abstandM),
    }))
  }
  return umrissKanten(e.umriss).map((kante, i) => ({ name: i === 0 ? 'Hauptfassade' : `Fassade ${i + 1}`, seite: null, laengeM: r2(kante.laengeM), hoeheM: h, oeffnungen: [] }))
}

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? { ...(v as Obj) } : {})

/** Sind in Schritt 2 schon Maße eingetragen, die eine Übernahme ersetzen würde? */
export function hatVorhandeneFassaden(step2: unknown): boolean {
  const s = obj(step2)
  const voll = (v: unknown) => typeof v === 'string' ? v.trim() !== '' : typeof v === 'number'
  return voll(s.laenge) || voll(s.hoehe) || (Array.isArray(s.abschnitte) && s.abschnitte.length > 0)
}

/**
 * Übernimmt die Fassaden der Zeichnung in Schritt 2. Vorhandene Fassaden und ihre Öffnungen werden ersetzt; Balkone bleiben
 * nur an der Hauptfassade. Alle übrigen Angaben von Schritt 2 bleiben. Die Dachform wird nur gesetzt, wenn der Plan sie nennt.
 */
export function uebernimmPlan(step2: unknown, e: DxfUmrissErgebnis, neueId: () => string): { step2: Obj; fassaden: number; oeffnungen: number } {
  const s = obj(step2)
  const fassaden = fassadenAusPlan(e)
  const oeff = (f: PlanFassade) => f.oeffnungen.map((o) => ({ id: neueId(), art: o.art, breite: k(o.breiteM), hoehe: k(o.hoeheM), abstand: k(o.abstandM), bruestung: k(o.bruestungM) }))
  const [haupt, ...weitere] = fassaden
  const first = e.textAngaben.hoeheM ?? e.ansicht?.firstM ?? null
  const balkone = Array.isArray(s.balkone) ? s.balkone.filter((b) => obj(b).abschnitt === '0' || obj(b).abschnitt === 0) : undefined
  return {
    step2: {
      ...s,
      laenge: k(haupt.laengeM), hoehe: haupt.hoeheM !== null ? k(haupt.hoeheM) : '', oeffnungenHaupt: oeff(haupt), hauptAusPlan: true,
      abschnitte: weitere.map((f) => ({ bezeichnung: f.name, laenge: k(f.laengeM), hoehe: f.hoeheM !== null ? k(f.hoeheM) : '', oeffnungen: oeff(f), ausPlan: true })),
      ...(balkone ? { balkone } : {}),
      ...(e.textAngaben.dachform ? { dachform: e.textAngaben.dachform } : {}),
      // First nur, wenn der Plan ihn nennt oder eine Ansicht ihn zeigt und er über der Wandhöhe liegt
      ...(first !== null && haupt.hoeheM !== null && first > haupt.hoeheM + 0.3 ? { firsthoehe: k(first) } : {}),
    },
    fassaden: fassaden.length, oeffnungen: fassaden.reduce((n, f) => n + f.oeffnungen.length, 0),
  }
}
