// ============================================================
// SCAFFOLD OS – Foto oder PDF eines Feldmaß-Blatts in verkleinerte JPEG-Bilder umwandeln (nur im Browser)
// PDF-Seiten werden über die vorhandene Plan-Darstellung (pdf.js) gezeichnet. Höchstens 3 Seiten.
// ============================================================
import { ladePlanQuelle } from '@/lib/cad/plan-rendern'

const MAX_KANTE = 2400
const MAX_SEITEN = 3

async function alsJpeg(url: string): Promise<string> {
  const img = new Image()
  await new Promise<void>((ok, fehl) => { img.onload = () => ok(); img.onerror = () => fehl(new Error('Das Bild konnte nicht gelesen werden.')); img.src = url })
  const f = Math.min(1, MAX_KANTE / Math.max(img.naturalWidth, img.naturalHeight))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(img.naturalWidth * f)); c.height = Math.max(1, Math.round(img.naturalHeight * f))
  const g = c.getContext('2d')!
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height)
  g.drawImage(img, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.85)
}

/** Liefert je Seite ein JPEG als Data-URL (Foto: 1 Bild; PDF: bis zu 3 Seiten). */
export async function dateiAlsBilder(datei: File): Promise<{ bilder: string[]; seitenGesamt: number }> {
  const q = await ladePlanQuelle(datei)
  try {
    const n = Math.min(q.seiten, MAX_SEITEN)
    const bilder: string[] = []
    for (let i = 1; i <= n; i++) bilder.push(await alsJpeg((await q.zeige(i, 0)).url))
    return { bilder, seitenGesamt: q.seiten }
  } finally { q.freigeben() }
}
