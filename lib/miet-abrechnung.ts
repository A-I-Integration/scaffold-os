// ============================================================
// SCAFFOLD OS – Mietrechnung zur Materialvermietung (reine Logik, Beträge in Cent)
// Je Abrechnungszeitraum (von – bis) eine Rechnung. Das Bis-Datum ist frei wählbar (z. B. 21.12.2026, später 31.01.2027).
// Der nächste Zeitraum beginnt am Tag nach dem zuletzt abgerechneten Bis-Datum. Jede angefangene Woche je Zeitraum zählt voll.
// Pauschalpositionen werden nur in der ersten Rechnung berechnet.
// ============================================================

import { mietTage, mietWochen, positionNettoCent, centZuEuro, type VermietungPosition } from '@/lib/materialvermietung'

const ISO = /^\d{4}-\d{2}-\d{2}$/
const istIso = (v: unknown): v is string => typeof v === 'string' && ISO.test(v)
const tagPlus = (d: string, n: number) => { const t = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) + n)); return t.toISOString().slice(0, 10) }
const dt = (d: string) => d.split('-').reverse().join('.')
const zahl = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 3 })

export interface AbrechnungsZeile { bezeichnung: string; menge: 1; einheit: 'Pos.'; einzelpreis: number; nettoCent: number }
export interface Abrechnungsvorschau { von: string; bis: string; tage: number; wochen: number; zeilen: AbrechnungsZeile[]; nettoCent: number }

/** Beginn des nächsten Zeitraums: Tag nach dem letzten abgerechneten Bis, sonst der Mietbeginn. */
export const naechsterBeginn = (mietbeginn: string, letztesBis: string | null) => (letztesBis ? tagPlus(letztesBis, 1) : mietbeginn)

/** Fehlermeldungen zum gewählten Zeitraum (leer = in Ordnung). */
export function pruefeZeitraum(von: string, bis: string, mietbeginn: string, letztesBis: string | null): string[] {
  const f: string[] = []
  if (!istIso(von) || !istIso(bis)) return ['Bitte Von- und Bis-Datum eintragen.']
  if (von < mietbeginn) f.push('Der Zeitraum beginnt vor dem Mietbeginn.')
  if (letztesBis && von <= letztesBis) f.push(`Der Zeitraum überschneidet sich mit einer früheren Rechnung (bis ${dt(letztesBis)}).`)
  if (bis < von) f.push('Das Bis-Datum liegt vor dem Von-Datum.')
  return f
}

/** Positionen und Summe für einen Zeitraum. `erste` = noch keine Rechnung vorhanden (Pauschalen zählen nur dann). */
export function abrechnungsvorschau(positionen: VermietungPosition[], von: string, bis: string, erste: boolean): Abrechnungsvorschau {
  const tage = mietTage(von, bis) ?? 0
  const wochen = mietWochen(tage)
  const zeilen: AbrechnungsZeile[] = []
  for (const p of positionen) {
    if (!(p.menge > 0) || !p.bezeichnung.trim()) continue
    if (p.preismodell === 'pauschale' && !erste) continue
    // Eigener Mietzeitraum der Position: abgerechnet wird nur, was sich mit dem Rechnungszeitraum überschneidet
    const pVon = p.von && p.von > von ? p.von : von
    const pBis = p.bis && p.bis < bis ? p.bis : bis
    if (pBis < pVon) continue
    const pTage = mietTage(pVon, pBis) ?? 0
    const pWochen = mietWochen(pTage)
    const c = positionNettoCent(p, pTage)
    if (c === null) continue
    const zeit = p.preismodell === 'pauschale' ? '' : `, Miete ${dt(pVon)} – ${dt(pBis)}`
    const wo = p.preismodell === 'listenanteil' || p.preismodell === 'woche' ? ` (${pWochen} ${pWochen === 1 ? 'Woche' : 'Wochen'})` : ''
    zeilen.push({ bezeichnung: `${zahl(p.menge)} ${p.einheit || 'Stk.'} ${p.sku ? p.sku + ' ' : ''}${p.bezeichnung}${zeit}${wo}`.replace(/\s+/g, ' ').trim(), menge: 1, einheit: 'Pos.', einzelpreis: centZuEuro(c), nettoCent: c })
  }
  return { von, bis, tage, wochen, zeilen, nettoCent: zeilen.reduce((a, z) => a + z.nettoCent, 0) }
}

export interface AbrechnungKurz { id: string; bis: string; invoice_id: string | null; invoice_number: string | null }

/**
 * Eine Mietrechnung zurücknehmen, damit ihr Zeitraum wieder frei ist (z. B. um einen früheren Stichtag abzurechnen).
 * Erlaubt ist das nur für den letzten Zeitraum und nur, wenn die Rechnung storniert ist; so entstehen keine Lücken und nichts wird doppelt abgerechnet.
 * `rechnungStatus` = Status der Rechnung ('' = Rechnung existiert nicht mehr).
 */
export function pruefeZuruecknehmen(liste: AbrechnungKurz[], abrechnungId: string, rechnungStatus: string): { ok: true } | { ok: false; fehler: string } {
  const sortiert = [...liste].sort((a, b) => (a.bis < b.bis ? -1 : a.bis > b.bis ? 1 : 0))
  const letzte = sortiert[sortiert.length - 1]
  const ziel = liste.find((a) => a.id === abrechnungId)
  if (!ziel || !letzte) return { ok: false, fehler: 'Diesen Abrechnungszeitraum gibt es nicht.' }
  if (letzte.id !== ziel.id) return { ok: false, fehler: 'Es kann nur der letzte Zeitraum zurückgenommen werden.' }
  if (rechnungStatus && rechnungStatus !== 'storniert') return { ok: false, fehler: `Die Rechnung${ziel.invoice_number ? ' ' + ziel.invoice_number : ''} ist noch nicht storniert. Bitte zuerst unter Faktura → Rechnungen stornieren.` }
  return { ok: true }
}
