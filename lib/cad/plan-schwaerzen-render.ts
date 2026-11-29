// ============================================================
// SCAFFOLD OS – Plan im Browser schwärzen und als Bild ausgeben (nur im Browser aufrufen).
// Das Original bleibt auf dem Rechner der Person; hochgeladen wird nur die geschwärzte Bildfassung (keine Textebene, keine
// Metadaten, neutraler Dateiname). Schwärzung und Bild werden hier gemeinsam erzeugt: das schwarze Rechteck ist Teil der Bildpunkte.
// ============================================================

import { ladePlanQuelle, type PlanQuelle } from './plan-rendern'
import { findeSchwaerzBereiche, type SchwaerzRechteck } from './plan-schwaerzen'

export const MAX_SEITEN = 5
const MAX_KANTE_AUSGABE_PX = 4500

export interface SchwaerzSeite {
  nr: number
  /** Vorschau (ungeschwärztes Bild, nur im Browser; die Rechtecke werden darübergelegt) */
  url: string
  breitePt: number
  hoehePt: number
  bereiche: SchwaerzRechteck[]
}

export interface SchwaerzVorschau {
  seiten: SchwaerzSeite[]
  /** true, wenn der Plan eine Textebene hat und Bereiche automatisch gefunden werden konnten */
  automatischGelesen: boolean
  ueberzaehligeSeiten: number
  freigeben: () => void
}

/** Pläne und Bilder werden geschwärzt; 3D-Modelle und DXF laufen nicht über die Bild-KI. */
export function schwaerzbar(datei: File): boolean {
  return datei.type === 'application/pdf' || datei.type.startsWith('image/') || /\.(pdf|png|jpe?g|webp)$/i.test(datei.name)
}

export async function schwaerzVorschau(datei: File): Promise<SchwaerzVorschau> {
  const q: PlanQuelle = await ladePlanQuelle(datei)
  const n = Math.min(q.seiten, MAX_SEITEN)
  const seiten: SchwaerzSeite[] = []
  let automatisch = false
  for (let nr = 1; nr <= n; nr++) {
    const bild = await q.zeige(nr, 0)
    const texte = await q.texte(nr, 0)
    const r = texte.length ? findeSchwaerzBereiche(texte, bild.breitePt) : { bereiche: [] as SchwaerzRechteck[] }
    if (texte.length) automatisch = true
    seiten.push({ nr, url: bild.url, breitePt: bild.breitePt, hoehePt: bild.hoehePt, bereiche: r.bereiche })
  }
  return { seiten, automatischGelesen: automatisch, ueberzaehligeSeiten: Math.max(0, q.seiten - n), freigeben: () => q.freigeben() }
}

/** Geschwärzte Bildfassungen (JPEG) – ein File je Seite, neutral benannt. */
export async function schwaerzAusgeben(seiten: SchwaerzSeite[]): Promise<File[]> {
  const out: File[] = []
  for (const s of seiten) {
    const img = new Image()
    await new Promise<void>((ok, fehl) => { img.onload = () => ok(); img.onerror = () => fehl(new Error('Die Plan-Seite konnte nicht gelesen werden.')); img.src = s.url })
    const skala = Math.min(1, MAX_KANTE_AUSGABE_PX / Math.max(img.naturalWidth, img.naturalHeight))
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * skala); c.height = Math.round(img.naturalHeight * skala)
    const g = c.getContext('2d')!
    g.drawImage(img, 0, 0, c.width, c.height)
    g.fillStyle = '#000000'
    const fx = c.width / s.breitePt, fy = c.height / s.hoehePt
    for (const r of s.bereiche) g.fillRect(Math.floor(r.x * fx), Math.floor(r.y * fy), Math.ceil(r.w * fx) + 1, Math.ceil(r.h * fy) + 1)
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.88))
    if (!blob) throw new Error('Das geschwärzte Bild konnte nicht erzeugt werden.')
    out.push(new File([blob], seiten.length > 1 ? `plan-geschwaerzt-seite-${s.nr}.jpg` : 'plan-geschwaerzt.jpg', { type: 'image/jpeg' }))
  }
  return out
}
