// ============================================================
// SCAFFOLD OS – Baustellenkarte (reine Logik, ohne Netz)
//
// Die Karte ist die eingebettete OpenStreetMap-Ansicht (export/embed) mit einer Markierung an der Baustelle.
// Sie läuft unter den „OpenStreetMap-Diensten“ (Einstellungen → Sicherheit & Daten): ist der Dienst aus, wird nichts geladen.
// Quellenangabe nach ODbL: „© OpenStreetMap-Mitwirkende“ (steht immer unter der Karte).
// ============================================================

export interface Koordinaten { lat: number; lng: number }

/** Koordinaten aus Datenbankwerten (Zahl oder Text) – nur gültige Werte im Wertebereich, sonst null. */
export function koordinaten(lat: unknown, lng: unknown): Koordinaten | null {
  const a = typeof lat === 'string' ? Number(lat.replace(',', '.')) : Number(lat)
  const o = typeof lng === 'string' ? Number(lng.replace(',', '.')) : Number(lng)
  if (lat === null || lat === undefined || lat === '' || lng === null || lng === undefined || lng === '') return null
  if (!Number.isFinite(a) || !Number.isFinite(o)) return null
  if (Math.abs(a) > 90 || Math.abs(o) > 180) return null
  if (a === 0 && o === 0) return null
  return { lat: a, lng: o }
}

const fix = (n: number) => n.toFixed(6)

/** Adresse der eingebetteten Karte (Ausschnitt ca. 600 m um die Baustelle, Markierung in der Mitte). */
export function karteEinbettungUrl(k: Koordinaten, halbeBreiteGrad = 0.004): string {
  const d = halbeBreiteGrad
  const bbox = [k.lng - d * 1.6, k.lat - d, k.lng + d * 1.6, k.lat + d].map(fix).join('%2C')
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${fix(k.lat)}%2C${fix(k.lng)}`
}

/** Link zur großen Karte bei OpenStreetMap. */
export function karteGrossUrl(k: Koordinaten): string {
  return `https://www.openstreetmap.org/?mlat=${fix(k.lat)}&mlon=${fix(k.lng)}#map=17/${fix(k.lat)}/${fix(k.lng)}`
}

export const KARTE_QUELLE = '© OpenStreetMap-Mitwirkende'
