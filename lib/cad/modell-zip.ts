// ============================================================
// SCAFFOLD OS – Modelle aus einer ZIP-Datei für das CAD (Drohnen-/Fotogrammetrie-Exporte, WeTransfer)
// Die ZIP wird im Browser entpackt (nichts wird hochgeladen). Übernommen werden nur Modell-, Scan- und Bilddateien;
// Mac-Ballast (__MACOSX, ._Dateien) und alles andere wird ignoriert. Gesamtgröße nach dem Entpacken ist begrenzt (ZIP-Bombe).
// ============================================================
import { unzipSync } from 'fflate'

export const ZIP_ENTPACKT_MAX_BYTES = 600 * 1024 * 1024
const NUETZLICH = /\.(glb|obj|mtl|ply|e57|ptx|las|xyz|pts|jpe?g|png|webp)$/i

export const istZip = (name: string): boolean => /\.zip$/i.test(name)

function kurzname(pfad: string): string {
  const n = pfad.replace(/\\/g, '/')
  return n.slice(n.lastIndexOf('/') + 1)
}

export function istNuetzlicherEintrag(pfad: string): boolean {
  const p = pfad.replace(/\\/g, '/')
  if (p.endsWith('/') || p.split('/').some((t) => t === '__MACOSX')) return false
  const k = kurzname(p)
  return !k.startsWith('._') && NUETZLICH.test(k)
}

/** Nützliche Dateien aus ZIP-Bytes; Modelle (GLB, OBJ, …) stehen vor Bildern. Wirft mit verständlicher Meldung. */
export function dateienAusZipBytes(bytes: Uint8Array): { name: string; daten: Uint8Array }[] {
  let gesamt = 0
  let eintraege: Record<string, Uint8Array>
  try {
    eintraege = unzipSync(bytes, {
      filter: (f) => {
        if (!istNuetzlicherEintrag(f.name)) return false
        gesamt += f.originalSize
        if (gesamt > ZIP_ENTPACKT_MAX_BYTES) throw new Error('Die ZIP-Datei ist entpackt größer als 600 MB. Bitte nur das Modell packen.')
        return true
      },
    })
  } catch (e) {
    throw new Error(e instanceof Error && /600 MB/.test(e.message) ? e.message : 'Die ZIP-Datei konnte nicht entpackt werden (beschädigt oder mit Passwort?).')
  }
  const liste = Object.entries(eintraege).map(([pfad, daten]) => ({ name: kurzname(pfad), daten }))
  if (liste.length === 0) throw new Error('In der ZIP-Datei wurde kein Modell gefunden (erwartet: GLB, OBJ, PLY oder Scan-Datei).')
  const rang = (n: string) => (/\.glb$/i.test(n) ? 0 : /\.(obj|mtl|ply)$/i.test(n) ? 1 : /\.(e57|ptx|las|xyz|pts)$/i.test(n) ? 2 : 3)
  return liste.sort((a, b) => rang(a.name) - rang(b.name) || a.name.localeCompare(b.name))
}

export async function dateienAusZip(zip: File): Promise<File[]> {
  const liste = dateienAusZipBytes(new Uint8Array(await zip.arrayBuffer()))
  return liste.map((d) => new File([d.daten as BlobPart], d.name))
}
