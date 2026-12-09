// ============================================================
// SCAFFOLD OS – Dokumenten-Maker (Browser): Layout, Logo und AGB-PDF vom Server holen und für die PDF-Erzeugung bereitstellen.
// Wird einmal beim Start der App aufgerufen (AppShell). Fehler lassen das bisherige Aussehen bestehen, nichts bricht ab.
// ============================================================
import { normalisiereLayout, STANDARD_LAYOUT } from '@/lib/dokument-layout'
import { setzeAktivesLayout, type LogoAsset } from '@/lib/dokument-layout-pdf'

let laufend: Promise<void> | null = null
let geladen = false

async function ladeLogo(): Promise<LogoAsset | null> {
  const res = await fetch('/api/dokument-layout/datei?art=logo', { cache: 'no-store' })
  if (!res.ok) return null
  const blob = await res.blob()
  const dataUrl: string = await new Promise((ok, fehler) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => fehler(r.error); r.readAsDataURL(blob) })
  const mass: { w: number; h: number } = await new Promise((ok, fehler) => { const i = new Image(); i.onload = () => ok({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = () => fehler(new Error('Logo nicht lesbar')); i.src = dataUrl })
  if (!mass.w || !mass.h) return null
  return { dataUrl, format: blob.type === 'image/png' ? 'PNG' : 'JPEG', breite: mass.w, hoehe: mass.h }
}
async function ladeAgb(): Promise<ArrayBuffer | null> {
  const res = await fetch('/api/dokument-layout/datei?art=agb', { cache: 'no-store' })
  return res.ok ? res.arrayBuffer() : null
}

/** Lädt das Layout neu (z. B. nach Speichern im Maker). Mehrfache gleichzeitige Aufrufe teilen sich eine Anfrage. */
export function ladeDokumentLayout(): Promise<void> {
  if (laufend) return laufend
  laufend = (async () => {
    try {
      const j = await (await fetch('/api/dokument-layout', { cache: 'no-store' })).json()
      // Noch kein eigenes Layout gespeichert: der Briefbogen ist der Standard (ohne Logo)
      if (!j?.success || !j.layout) { setzeAktivesLayout({ layout: STANDARD_LAYOUT, logo: null, agbPdf: null }); return }
      const layout = normalisiereLayout(j.layout)
      const [logo, agbPdf] = await Promise.all([
        layout.logo.pfad ? ladeLogo().catch(() => null) : Promise.resolve(null),
        layout.agb.modus === 'pdf' && layout.agb.pdfPfad ? ladeAgb().catch(() => null) : Promise.resolve(null),
      ])
      setzeAktivesLayout({ layout, logo, agbPdf })
    } catch { /* bisheriges Aussehen bleibt */ } finally { laufend = null; geladen = true }
  })()
  return laufend
}

/** Stellt sicher, dass das Layout mindestens einmal geladen wurde (für Wege, die sofort ein PDF erzeugen, z. B. Versand). */
export const stelleLayoutSicher = (): Promise<void> => (geladen ? Promise.resolve() : ladeDokumentLayout())
