// ============================================================
// SCAFFOLD OS – Kennzahlen eines Kunden aus seinen Rechnungen (reine Logik)
//
// • Rechnungsumsatz netto = Summe der Nettobeträge aller nicht stornierten Belege (Gutschriften sind negativ gespeichert und mindern ihn).
//   Das ist der Umsatz laut Rechnungen, NICHT der Deckungsbeitrag (der kommt aus den Baustellen und steht in der Karte darunter).
// • Offen / überfällig: zentrale Berechnung aus lib/forderung.ts (brutto, nach Zahlungen und Gutschriften).
// • Mahnungen: Anzahl nicht stornierter Rechnungen mit Mahnstufe über 0.
// • Ø Zahlungsdauer: nur bezahlte Rechnungen mit gebuchter Zahlung; Tage von Rechnungsdatum bis zur letzten Zahlung. Ohne Zahlungsdaten: null.
// ============================================================
import { berechneForderung, type ForderungRechnung } from './forderung'

export interface KennzahlRechnung extends ForderungRechnung {
  invoice_date?: string | null
  net_amount?: number | string | null
  reminder_level?: number | null
}
export interface Zahlung { invoice_id: string; payment_date: string }
export interface Kennzahlen {
  rechnungen: number
  umsatzNetto: number
  jahre: { jahr: string; netto: number }[]
  offen: number
  ueberfaellig: number
  mahnungen: number
  /** Durchschnitt in Tagen (ganze Zahl) oder null, wenn keine auswertbare Zahlung vorliegt */
  zahlungsdauerTage: number | null
  /** Anzahl Rechnungen, aus denen die Zahlungsdauer berechnet wurde */
  zahlungsdauerBasis: number
}

const runde2 = (n: number) => Math.round(n * 100) / 100
const zahl = (x: unknown) => { const n = Number(x); return Number.isFinite(n) ? n : 0 }
const tag = (iso: string | null | undefined) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : null)
const tageZwischen = (von: string, bis: string) => Math.round((Date.UTC(+bis.slice(0, 4), +bis.slice(5, 7) - 1, +bis.slice(8, 10)) - Date.UTC(+von.slice(0, 4), +von.slice(5, 7) - 1, +von.slice(8, 10))) / 86400000)

export function berechneKundenKennzahlen(rechnungen: KennzahlRechnung[], zahlungen: Zahlung[] | null, opt: { heute?: string } = {}): Kennzahlen {
  const gueltig = rechnungen.filter((r) => r.status !== 'storniert')
  const nurRechnungen = gueltig.filter((r) => r.invoice_type !== 'gutschrift')
  const proJahr = new Map<string, number>()
  let umsatz = 0
  for (const r of gueltig) {
    const n = zahl(r.net_amount)
    umsatz += n
    const jahr = (tag(r.invoice_date) ?? '').slice(0, 4)
    if (jahr) proJahr.set(jahr, (proJahr.get(jahr) ?? 0) + n)
  }
  const f = berechneForderung(rechnungen, { heute: opt.heute })
  const mahnungen = nurRechnungen.filter((r) => zahl(r.reminder_level) > 0).length

  let summe = 0, basis = 0
  if (zahlungen) {
    const letzte = new Map<string, string>()
    for (const z of zahlungen) {
      const d = tag(z.payment_date)
      if (d && (!letzte.has(z.invoice_id) || d > letzte.get(z.invoice_id)!)) letzte.set(z.invoice_id, d)
    }
    for (const r of nurRechnungen) {
      if (r.status !== 'bezahlt' || !r.id) continue
      const von = tag(r.invoice_date), bis = letzte.get(r.id)
      if (!von || !bis) continue
      summe += Math.max(0, tageZwischen(von, bis)); basis++
    }
  }
  return {
    rechnungen: nurRechnungen.length,
    umsatzNetto: runde2(umsatz),
    jahre: [...proJahr.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([jahr, netto]) => ({ jahr, netto: runde2(netto) })),
    offen: f.offen,
    ueberfaellig: f.ueberfaellig,
    mahnungen,
    zahlungsdauerTage: basis > 0 ? Math.round(summe / basis) : null,
    zahlungsdauerBasis: basis,
  }
}
