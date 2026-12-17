import type { Vermittler } from '@/lib/vermittler'

// Suche in „Wer fragt an?“: gespeicherte Architekten/Behörden und – als Vorschlag zum Übernehmen – Kunden mit passendem Namen.
export interface KundeFuerVermittler { id: string; name: string; contact_person?: string | null; email?: string | null; phone?: string | null }

const norm = (t: string) => t.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/\s+/g, ' ').trim()

export function sucheVermittlerUndKunden(vermittler: Vermittler[], kunden: KundeFuerVermittler[], text: string, max = 8): { vermittler: Vermittler[]; kunden: KundeFuerVermittler[] } {
  const q = norm(text)
  if (!q) return { vermittler: [], kunden: [] }
  const woerter = q.split(' ')
  const passt = (s: string) => { const n = norm(s); return woerter.every((w) => n.includes(w)) }
  const v = vermittler.filter((x) => passt([x.name, x.ansprechpartner, x.email, x.city].filter(Boolean).join(' '))).slice(0, max)
  const schonDa = new Set(vermittler.map((x) => norm(x.name)))
  // Ein Kunde, der schon als Vermittler gleichen Namens existiert, wird nicht noch einmal vorgeschlagen
  const k = kunden.filter((x) => !schonDa.has(norm(x.name)) && passt([x.name, x.contact_person].filter(Boolean).join(' '))).slice(0, max)
  return { vermittler: v, kunden: k }
}
