import { berlinDatum } from './zeit-abschnitte'

// ============================================================
// SCAFFOLD OS – Fotoarchiv über alle Baustellen (reine Logik)
// Sammelt die Fotos aus drei Quellen: Dateien der Baustelle (Bucket „project-media“, nur Bilder, ohne Unterschriften),
// Fotos der Baustellendokumentation (project_events) und Fotos im Bautagebuch (als eingebettete Bilder, über eine eigene Bild-Adresse).
// ============================================================

export type FotoQuelle = 'dokumentation' | 'ereignis' | 'bautagebuch'
export const QUELLEN: FotoQuelle[] = ['dokumentation', 'ereignis', 'bautagebuch']
export const QUELLE_LABEL: Record<FotoQuelle, string> = { dokumentation: 'Baustellendateien', ereignis: 'Baustellendokumentation', bautagebuch: 'Bautagebuch' }
export const quelleOk = (v: unknown): v is FotoQuelle => typeof v === 'string' && (QUELLEN as string[]).includes(v)

const EREIGNIS_LABEL: Record<string, string> = {
  pruefung_freigabe: 'Prüfung/Freigabe', standzeit: 'Standzeit', geruest_aenderung: 'Gerüständerung', demontage: 'Demontage',
  ruecktransport: 'Rücktransport', ereignis: 'Ereignis', sonstiges: 'Sonstiges',
}

export interface MediaZeile { id: string; project_id: string | null; file_name?: string | null; file_type?: string | null; storage_path: string; created_at: string; metadata?: unknown }
export interface EreignisZeile { id: string; project_id: string | null; type?: string | null; photos?: unknown; created_at: string }
export interface BautagebuchZeile { id: string; project_id: string | null; datum: string; foto_anzahl?: number | null }

export interface Foto { key: string; quelle: FotoQuelle; project_id: string | null; projekt: string; datum: string; titel: string; url: string }

export const MAX_BAUTAGEBUCH_FOTOS = 25

/** Grundrisse und Pläne aus dem Aufmaß (Ordner „grundrisse“, Dateiname „plan-…“) sind keine Baustellenfotos. */
export const istPlan = (m: { file_name?: string | null; storage_path: string }): boolean => /\/grundrisse\//i.test(m.storage_path) || /^plan[-_ ]/i.test(String(m.file_name || ''))

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

export function baueFotoliste(e: {
  media: MediaZeile[]; ereignisse: EreignisZeile[]; bautagebuch: BautagebuchZeile[]
  projekte: Record<string, string>; bucketUrl: string; quellen?: FotoQuelle[]; limit?: number; mitPlaenen?: boolean
}): { fotos: Foto[]; gesamt: number } {
  const wanted = new Set(e.quellen && e.quellen.length ? e.quellen : QUELLEN)
  const name = (id: string | null) => (id && e.projekte[id]) || 'Ohne Baustelle'
  const fotos: Foto[] = []
  if (wanted.has('dokumentation')) {
    for (const m of e.media) {
      if (!String(m.file_type || '').startsWith('image/')) continue
      const meta = obj(m.metadata)
      if (meta.type === 'unterschrift' || /^unterschrift/i.test(String(m.file_name || ''))) continue
      if (!e.mitPlaenen && istPlan(m)) continue
      fotos.push({ key: `d-${m.id}`, quelle: 'dokumentation', project_id: m.project_id, projekt: name(m.project_id), datum: berlinDatum(m.created_at), titel: String(m.file_name || 'Foto'), url: e.bucketUrl + m.storage_path })
    }
  }
  if (wanted.has('ereignis')) {
    for (const ev of e.ereignisse) {
      if (!Array.isArray(ev.photos)) continue
      ev.photos.forEach((p, i) => {
        const o = obj(p)
        const u = typeof o.url === 'string' && /^https?:\/\//.test(o.url) ? o.url : typeof o.path === 'string' ? e.bucketUrl + o.path : null
        if (!u) return
        fotos.push({ key: `e-${ev.id}-${i}`, quelle: 'ereignis', project_id: ev.project_id, projekt: name(ev.project_id), datum: berlinDatum(ev.created_at), titel: EREIGNIS_LABEL[String(ev.type)] || 'Dokumentation', url: u })
      })
    }
  }
  if (wanted.has('bautagebuch')) {
    for (const b of e.bautagebuch) {
      const n = Math.min(Math.max(0, Math.floor(Number(b.foto_anzahl) || 0)), MAX_BAUTAGEBUCH_FOTOS)
      for (let i = 0; i < n; i++) fotos.push({ key: `b-${b.id}-${i}`, quelle: 'bautagebuch', project_id: b.project_id, projekt: name(b.project_id), datum: b.datum, titel: 'Bautagebuch', url: `/api/fotoarchiv/bild?id=${b.id}&i=${i}` })
    }
  }
  fotos.sort((a, b) => (a.datum < b.datum ? 1 : a.datum > b.datum ? -1 : a.key < b.key ? -1 : 1))
  const limit = e.limit ?? 200
  return { fotos: fotos.slice(0, limit), gesamt: fotos.length }
}

/** data:image/…;base64,… → Bytes und Typ; null, wenn es kein erlaubtes Bild ist. */
export function dekodiereBild(dataUrl: unknown): { typ: string; bytes: Buffer } | null {
  if (typeof dataUrl !== 'string') return null
  const m = /^data:(image\/(?:png|jpe?g|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl)
  if (!m) return null
  const bytes = Buffer.from(m[2], 'base64')
  return bytes.length ? { typ: m[1], bytes } : null
}
