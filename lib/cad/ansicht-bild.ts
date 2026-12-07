// Dateiname für das gespeicherte Bild der 3D-Ansicht, z. B. „CAD-Ansicht-Praesentation-2026-10-23.png“.
export function ansichtDateiname(farbModus: string, datum: Date): string {
  const modus = farbModus === 'praesentation' ? 'Praesentation' : farbModus === 'bauteil' ? 'Nach-Bauteil' : farbModus === 'statik' ? 'Statik' : 'Real'
  const tag = `${datum.getFullYear()}-${String(datum.getMonth() + 1).padStart(2, '0')}-${String(datum.getDate()).padStart(2, '0')}`
  return `CAD-Ansicht-${modus}-${tag}.png`
}

/** Zielbreite des gespeicherten 3D-Bildes in Bildpunkten (gut für A3-Präsentationsbogen und Angebotsanlage) */
export const BILD_ZIELBREITE_PX = 3200
/** Obergrenze je Bildkante: darüber verweigern manche Grafikkarten die Zeichenfläche oder der Speicher reicht nicht */
export const BILD_MAX_KANTE_PX = 4096

/**
 * Pixelverhältnis, mit dem die 3D-Ansicht für ein gespeichertes Bild einmalig gezeichnet wird.
 * Ziel: `zielBreitePx` in der Breite, ohne dass eine Kante `maxKantePx` überschreitet; nie kleiner als das aktuelle Verhältnis
 * (ein gespeichertes Bild ist nie unschärfer als die Anzeige).
 */
export function aufnahmePixelVerhaeltnis(breiteCss: number, hoeheCss: number, aktuell: number, zielBreitePx = BILD_ZIELBREITE_PX, maxKantePx = BILD_MAX_KANTE_PX): number {
  if (!(breiteCss > 0) || !(hoeheCss > 0)) return aktuell > 0 ? aktuell : 1
  const ziel = zielBreitePx / breiteCss
  const grenze = Math.min(maxKantePx / breiteCss, maxKantePx / hoeheCss)
  const basis = aktuell > 0 ? aktuell : 1
  return Math.max(Math.min(ziel, grenze), Math.min(basis, grenze))
}

/** Aufnahme der 3D-Ansicht in hoher Auflösung; liefert null, wenn kein Bild erzeugt werden konnte */
export type BildAufnahme = (typ?: 'image/png' | 'image/jpeg', qualitaet?: number) => Promise<Blob | null>

/** Blob als Daten-URL (für PDF-Einbettung) */
export function blobAlsDatenUrl(blob: Blob): Promise<string | undefined> {
  return new Promise((resolve) => {
    const r = new FileReader()
    r.onload = () => resolve(typeof r.result === 'string' ? r.result : undefined)
    r.onerror = () => resolve(undefined)
    r.readAsDataURL(blob)
  })
}
