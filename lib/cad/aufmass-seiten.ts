// ============================================================
// SCAFFOLD OS – Aufmaß → CAD: vier Gebäudeseiten aus dem Aufmaß-Cockpit (reine Logik)
//
// Im Cockpit heißen die Fassaden Hauptfassade (= Vorderseite), „Rückseite“, „Linke Seite“, „Rechte Seite“.
// Sind ALLE weiteren Fassaden so benannt und passen ihre Maße zu einem Rechteck, ist das Aufmaß ein Gebäude mit
// Länge (Hauptfassade) und Breite (linke/rechte Seite) – nicht mehrere Abschnitte in einer Reihe. Dann bekommt das CAD:
//   • Länge und Breite, die erfassten Seiten als einzurüstende Seiten,
//   • Fenster und Türen an der Stelle, an der sie in der Fassadenansicht stehen.
// Passt etwas nicht (andere Namen, Rückseite anders lang als die Vorderseite, unterschiedliche Höhen), kommt null zurück
// und der bisherige Weg gilt (Abschnitte in einer Reihe) – mit dem Grund als Hinweis.
//
// Lage im CAD: Mitte der Öffnung ab Fassadenmitte in Modellkoordinaten. Von außen gesehen läuft „nach rechts“ bei
// vorne und links in +, bei hinten und rechts in − (wie in lib/cad/dxf-oeffnungen.ts).
// ============================================================
import type { CadFenster, CadTuer } from '@/lib/calculations/cad-engine'
import { leseOeffnungen } from '@/lib/aufmass-oeffnungen'

type Seite = 'front' | 'back' | 'left' | 'right'
const NAME_ZU_SEITE: Record<string, Seite> = { 'rückseite': 'back', 'rueckseite': 'back', 'linke seite': 'left', 'rechte seite': 'right' }
const zahl = (v: unknown): number => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : 0 }
const r3 = (v: number) => Math.round(v * 1000) / 1000
const de = (v: number) => String(v).replace('.', ',')
const passt = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.05, b * 0.02)

export interface SeitenGebaeude {
  lengthM: number
  widthM: number
  hoeheM: number
  sides: Seite[]
  fensterFest: CadFenster[]
  tueren: CadTuer[]
  /** Fensterreihen übereinander (mindestens 1) */
  reihen: number
}

/** Rechteck-Gebäude aus den benannten Seiten; `grund` nennt, warum es keines ist (leer = es gibt keine weiteren Fassaden). */
export function seitenGebaeude(step2: unknown): { gebaeude: SeitenGebaeude } | { gebaeude: null; grund: string } {
  const s = (step2 && typeof step2 === 'object' ? step2 : {}) as Record<string, unknown>
  const ab = (Array.isArray(s.abschnitte) ? s.abschnitte : []).map((a) => (a && typeof a === 'object' ? a : {}) as Record<string, unknown>)
  if (ab.length === 0) return { gebaeude: null, grund: '' }
  const laenge = zahl(s.laenge), hoehe = zahl(s.hoehe)
  if (!laenge || !hoehe) return { gebaeude: null, grund: '' }
  const seiten = new Map<Seite, { index: number; laenge: number; hoehe: number }>([['front', { index: 0, laenge, hoehe }]])
  for (let i = 0; i < ab.length; i++) {
    const seite = NAME_ZU_SEITE[String(ab[i].bezeichnung ?? '').trim().toLowerCase()]
    if (!seite) return { gebaeude: null, grund: `„${String(ab[i].bezeichnung ?? '').trim() || `Abschnitt ${i + 2}`}“ ist keine der vier Gebäudeseiten` }
    if (seiten.has(seite)) return { gebaeude: null, grund: 'eine Gebäudeseite ist doppelt angelegt' }
    const l = zahl(ab[i].laenge), h = zahl(ab[i].hoehe)
    if (!l || !h) continue   // noch ohne Maß: zählt nicht mit
    seiten.set(seite, { index: i + 1, laenge: l, hoehe: h })
  }
  const back = seiten.get('back'), left = seiten.get('left'), right = seiten.get('right')
  if (back && !passt(back.laenge, laenge)) return { gebaeude: null, grund: `die Rückseite ist ${de(back.laenge)} m lang, die Hauptfassade ${de(laenge)} m` }
  if (left && right && !passt(left.laenge, right.laenge)) return { gebaeude: null, grund: `linke und rechte Seite sind unterschiedlich lang (${de(left.laenge)} m und ${de(right.laenge)} m)` }
  if (!left && !right) return { gebaeude: null, grund: 'die Gebäudebreite fehlt (linke oder rechte Seite ohne Maß)' }
  if ([...seiten.values()].some((x) => Math.abs(x.hoehe - hoehe) > 0.05)) return { gebaeude: null, grund: 'die Seiten sind unterschiedlich hoch' }
  const widthM = (left ?? right)!.laenge

  const fensterFest: CadFenster[] = [], tueren: CadTuer[] = []
  const unterkanten: number[] = []
  const roh: { seite: Seite; mitte: number; o: ReturnType<typeof leseOeffnungen>[number] }[] = []
  for (const [seite, f] of seiten) {
    const len = seite === 'front' || seite === 'back' ? laenge : widthM
    for (const o of leseOeffnungen(step2, f.index)) {
      const u = o.abstandM + o.breiteM / 2 - len / 2          // von außen gesehen, ab Fassadenmitte
      roh.push({ seite, mitte: r3(seite === 'front' || seite === 'left' ? u : -u), o })
      if (o.art === 'fenster') unterkanten.push(o.bruestungM)
    }
  }
  const reihen: number[] = []
  for (const u of unterkanten.sort((a, b) => a - b)) if (reihen.length === 0 || u - reihen[reihen.length - 1] > 0.4) reihen.push(u)
  for (const { seite, mitte, o } of roh) {
    if (o.art === 'tuer') tueren.push({ id: `aufmass-${tueren.length}`, side: seite, offsetAlongM: mitte, widthM: o.breiteM, heightM: o.hoeheM })
    else fensterFest.push({ id: `aufmass-${fensterFest.length}`, side: seite, offsetAlongM: mitte, bottomY: o.bruestungM, widthM: o.breiteM, heightM: o.hoeheM, floorIndex: Math.max(0, reihen.findIndex((r) => Math.abs(o.bruestungM - r) <= 0.4)) })
  }
  const sides = (['front', 'back', 'left', 'right'] as Seite[]).filter((x) => seiten.has(x))
  return { gebaeude: { lengthM: laenge, widthM, hoeheM: hoehe, sides, fensterFest, tueren, reihen: Math.max(1, reihen.length) } }
}
