// ============================================================
// SCAFFOLD OS – Technisch längste Abwicklung des GERÜSTS (aus dem berechneten CAD-Modell, nichts geschätzt)
//
// Gerüstseiten, die an einer Ecke aneinanderstoßen, bilden einen zusammenhängenden Gerüstzug.
//  • Breite: Länge des längsten Zuges (Summe der Feldlängen der untersten Lage je Seite).
//  • Höhe: Gerüsthöhe wie in der Gerüstfläche (totalHeightM), mindestens die Oberkante der obersten Lage; die oberste Lage steht dabei.
//  • Gesamtabwicklung: alle eingerüsteten Seiten zusammen. Größte zusammenhängende Gerüstfläche: Zug mit der größten Fläche.
// Rechteck-Gebäude: Seiten Vorderseite → Rechts → Rückseite → Links im Umlauf. Umriss-Modus: Kanten in Reihenfolge.
// Für die Wände eines Scans/Fotogrammetrie-Modells (vor dem Gerüst) gilt lib/cad/abwicklung.ts.
// ============================================================
import type { CADModel, ScaffoldField } from '@/lib/calculations/cad-engine'

export interface GeruestSeite { key: string; name: string; laengeM: number; hoeheM: number; flaecheM2: number }
export interface GeruestZugModell { seiten: GeruestSeite[]; laengeM: number; hoeheM: number; flaecheM2: number; ecken: number; geschlossen: boolean }
export interface GeruestAbwicklung {
  seiten: GeruestSeite[]
  zuege: GeruestZugModell[]
  laengsterZug: GeruestZugModell
  groessterZug: GeruestZugModell
  /** Technisch längste Abwicklung in der Höhe: Gerüsthöhe, wie sie in die Gerüstfläche eingeht (mindestens Oberkante der obersten Lage) */
  hoeheMaxM: number
  /** Oberkante der obersten Lage über dem tiefsten Gerüstfuß */
  obersteLageM: number
  gesamtLaengeM: number
  gesamtFlaecheM2: number
}

const SEITEN_NAME: Record<ScaffoldField['side'], string> = { front: 'Vorderseite', right: 'Rechts', back: 'Rückseite', left: 'Links' }
const RING: ScaffoldField['side'][] = ['front', 'right', 'back', 'left']
const r2 = (v: number) => Math.round(v * 100) / 100

/** Abwicklung des Gerüsts aus den Feldern des Modells. Ohne Felder: null. */
export function geruestAbwicklung(model: CADModel): GeruestAbwicklung | null {
  const felder = model.fields.filter((f) => f.lengthM > 0)
  if (felder.length === 0) return null
  const umriss = felder.some((f) => typeof f.kante === 'number')
  const key = (f: ScaffoldField) => (umriss && typeof f.kante === 'number' ? `k${f.kante}` : f.side)
  const gruppen = new Map<string, ScaffoldField[]>()
  for (const f of felder) gruppen.set(key(f), [...(gruppen.get(key(f)) ?? []), f])
  const topVon = (f: ScaffoldField) => model.levels.find((l) => l.index === f.levelIndex)?.topY ?? f.positionY
  const bottomVon = (f: ScaffoldField) => model.levels.find((l) => l.index === f.levelIndex)?.bottomY ?? f.positionY
  const seiten: GeruestSeite[] = []
  for (const [k, fs] of gruppen) {
    const unterste = Math.min(...fs.map((f) => f.levelIndex))
    const laenge = fs.filter((f) => f.levelIndex === unterste).reduce((s, f) => s + f.lengthM, 0)
    const hoehe = Math.max(...fs.map(topVon)) - Math.min(0, ...fs.map(bottomVon))
    const name = k.startsWith('k') ? `Kante ${Number(k.slice(1)) + 1}` : SEITEN_NAME[k as ScaffoldField['side']]
    seiten.push({ key: k, name, laengeM: r2(laenge), hoeheM: r2(hoehe), flaecheM2: r2(laenge * hoehe) })
  }
  // Nachbarschaft: Rechteck im Umlauf, Umriss Kante i → i+1 (zyklisch)
  const nachbarn = new Map<string, Set<string>>()
  const verbinde = (a: string, b: string) => {
    if (a === b || !gruppen.has(a) || !gruppen.has(b)) return
    nachbarn.set(a, (nachbarn.get(a) ?? new Set()).add(b)); nachbarn.set(b, (nachbarn.get(b) ?? new Set()).add(a))
  }
  if (umriss) {
    const n = model.umrissEcken?.length ?? Math.max(...felder.map((f) => (f.kante ?? 0) + 1))
    for (let i = 0; i < n; i++) verbinde(`k${i}`, `k${(i + 1) % n}`)
  } else for (let i = 0; i < 4; i++) verbinde(RING[i], RING[(i + 1) % 4])
  const ordnung = (k: string) => (k.startsWith('k') ? Number(k.slice(1)) : RING.indexOf(k as ScaffoldField['side']))
  seiten.sort((a, b) => ordnung(a.key) - ordnung(b.key))
  const besucht = new Set<string>()
  const zuege: GeruestZugModell[] = []
  for (const s of seiten) {
    if (besucht.has(s.key)) continue
    const stapel = [s.key]; const teil: GeruestSeite[] = []
    besucht.add(s.key)
    while (stapel.length) {
      const k = stapel.pop()!
      teil.push(seiten.find((x) => x.key === k)!)
      for (const n of nachbarn.get(k) ?? []) if (!besucht.has(n)) { besucht.add(n); stapel.push(n) }
    }
    teil.sort((a, b) => ordnung(a.key) - ordnung(b.key))
    let ecken = 0
    for (const t of teil) ecken += [...(nachbarn.get(t.key) ?? [])].filter((n) => teil.some((x) => x.key === n)).length
    ecken /= 2
    zuege.push({ seiten: teil, laengeM: r2(teil.reduce((a, x) => a + x.laengeM, 0)), hoeheM: Math.max(...teil.map((x) => x.hoeheM)), flaecheM2: r2(teil.reduce((a, x) => a + x.flaecheM2, 0)), ecken, geschlossen: teil.length >= 3 && ecken >= teil.length })
  }
  zuege.sort((a, b) => b.laengeM - a.laengeM)
  return {
    seiten, zuege,
    laengsterZug: zuege[0],
    groessterZug: [...zuege].sort((a, b) => b.flaecheM2 - a.flaecheM2)[0],
    hoeheMaxM: r2(Math.max(model.totalHeightM || 0, ...seiten.map((x) => x.hoeheM))),
    obersteLageM: r2(Math.max(...seiten.map((x) => x.hoeheM))),
    gesamtLaengeM: r2(seiten.reduce((a, x) => a + x.laengeM, 0)),
    gesamtFlaecheM2: r2(seiten.reduce((a, x) => a + x.flaecheM2, 0)),
  }
}

const de = (v: number, d = 2) => v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d })
/** Kurztext für Analyse und LV-Kopf, z. B. „62,40 m (Vorderseite, Rechts, Rückseite, Links, geschlossener Umlauf) · Höhe 10,00 m“ */
export function abwicklungText(a: GeruestAbwicklung): { breite: string; hoehe: string; gesamt: string; flaeche: string } {
  const z = a.laengsterZug
  const wie = z.geschlossen ? 'geschlossener Umlauf' : z.ecken === 0 ? 'eine Seite' : `${z.ecken} Ecke${z.ecken === 1 ? '' : 'n'}`
  return {
    breite: `${de(z.laengeM)} m (${z.seiten.map((s) => s.name).join(', ')}; ${wie})`,
    hoehe: `${de(a.hoeheMaxM)} m (Gerüsthöhe wie in der Gerüstfläche; oberste Lage ${de(a.obersteLageM)} m)`,
    gesamt: `${de(a.gesamtLaengeM)} m${a.zuege.length > 1 ? ` in ${a.zuege.length} getrennten Gerüstzügen` : ''}`,
    flaeche: `${de(a.groessterZug.flaecheM2)} m² (${a.groessterZug.seiten.map((s) => s.name).join(', ')})`,
  }
}
