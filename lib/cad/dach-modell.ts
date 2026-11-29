// Dachmodell: EINE Stelle, die sagt, wie hoch das Dach an einem Punkt oder an einer Wand liegt.
// Der Gerüst-Rechner fragt hier nach der Dachkante und rechnet die Gerüstregeln (z. B. oberster Belag mindestens 1 m darunter) selbst.
// Koordinaten wie im Umriss-Modus der Szene: Außennormale front = +z, back = −z, right = +x, left = −x.
import type { UmrissPunkt } from '@/lib/calculations/cad-umriss'

export type DachSeite = 'front' | 'back' | 'left' | 'right'

export interface DachModell {
  form: 'pultdach' | 'andere'
  /** Höhe der Dachkante an der niedrigen Seite (Traufe), Meter über ±0,00 */
  traufeM: number
  /** Höhe der Dachkante an der hohen Seite (First), Meter über ±0,00 */
  firstM: number
  /** Niedrige Seite des Pultdachs; unbekannt = null (dann gilt überall vorsichtig die Traufe) */
  niedrigeSeite: DachSeite | null
  box: { minX: number; maxX: number; minZ: number; maxZ: number }
}

export function dachModellAus(
  form: string | undefined,
  traufeM: number,
  firstM: number,
  niedrigeSeite: DachSeite | null | undefined,
  umriss: UmrissPunkt[],
): DachModell {
  const xs = umriss.map((p) => p.x), zs = umriss.map((p) => p.z)
  return {
    form: form === 'pultdach' ? 'pultdach' : 'andere',
    traufeM, firstM,
    niedrigeSeite: niedrigeSeite ?? null,
    box: { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) },
  }
}

/** Dachhöhe an einem Punkt: Pultdach = geneigte Ebene zwischen niedriger und hoher Seite; ohne bekannte niedrige Seite oder bei anderen Formen die Traufe (vorsichtig). */
export function dachHoeheAn(m: DachModell, x: number, z: number): number {
  if (m.form !== 'pultdach' || !m.niedrigeSeite) return m.traufeM
  const { minX, maxX, minZ, maxZ } = m.box
  const anteil = (v: number, a: number, b: number) => (b - a < 1e-9 ? 0 : Math.min(1, Math.max(0, (v - a) / (b - a))))
  // t = 0 an der niedrigen Seite, 1 an der hohen Seite
  const t =
    m.niedrigeSeite === 'front' ? 1 - anteil(z, minZ, maxZ)
    : m.niedrigeSeite === 'back' ? anteil(z, minZ, maxZ)
    : m.niedrigeSeite === 'right' ? 1 - anteil(x, minX, maxX)
    : anteil(x, minX, maxX)
  return m.traufeM + (m.firstM - m.traufeM) * t
}

/** Tiefster und höchster Dachpunkt über einer Wand (die Dachebene ist linear, daher reichen die Endpunkte). */
export function dachkanteAnWand(m: DachModell, von: UmrissPunkt, bis: UmrissPunkt): { tiefsteM: number; hoechsteM: number } {
  const a = dachHoeheAn(m, von.x, von.z), b = dachHoeheAn(m, bis.x, bis.z)
  return { tiefsteM: Math.min(a, b), hoechsteM: Math.max(a, b) }
}
