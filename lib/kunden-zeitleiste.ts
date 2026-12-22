// ============================================================
// SCAFFOLD OS – Zeitleiste je Kunde („Anfrage bis Zahlung“)
//
// Baut aus den Daten, die die Kundenakte ohnehin lädt, eine Liste von
// Vorgängen nach Datum (neueste zuerst). Reine Funktion, ohne Netzwerk.
// ============================================================

import { leseAbgelaufenAm } from '@/lib/angebot-haltefrist'
import { nbText, nichtBeauftragtAusData } from '@/lib/nicht-beauftragt'

export type ZeitArt = 'anfrage' | 'angebot' | 'rechnung' | 'zahlung' | 'mail'

export interface ZeitEintrag {
  id: string
  /** ISO-Tag oder ISO-Zeitstempel; nur für Sortierung und Anzeige */
  zeit: string
  art: ZeitArt
  titel: string
  detail: string
  baustelle: string
}

export const ZEIT_ART_LABEL: Record<ZeitArt, string> = {
  anfrage: 'Anfrage', angebot: 'Angebot', rechnung: 'Rechnung', zahlung: 'Zahlung', mail: 'Mail',
}

export interface ZeitProjekt { id: string; name: string | null; adresse: string | null; data: unknown; created_at: string }
export interface ZeitRechnung {
  id: string; invoice_number: string; project_id: string | null; status: string; invoice_date: string
  gross_amount: number; invoice_type?: string | null; reminder_level?: number
}
export interface ZeitMail { id: string; project_id?: string | null; type: string; subject: string; invoice_number: string | null; sent_at: string; to_email?: string }
export interface ZeitZahlung { id?: string; invoice_id: string; amount: number; payment_date: string; note?: string | null }

const euro = (n: number) => `${(Math.round(n * 100) / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
const tag = (z: string) => (typeof z === 'string' ? z.slice(0, 10) : '')
const istTag = (z: unknown): z is string => typeof z === 'string' && /^\d{4}-\d{2}-\d{2}/.test(z)

export function baustellenName(p: Pick<ZeitProjekt, 'name' | 'adresse'> | undefined): string {
  if (!p) return ''
  return [p.name || 'Unbenannte Baustelle', p.adresse].filter(Boolean).join(' · ')
}

export function baueZeitleiste(
  projekte: ZeitProjekt[], rechnungen: ZeitRechnung[], mails: ZeitMail[], zahlungen: ZeitZahlung[],
): ZeitEintrag[] {
  const proj = new Map(projekte.map((p) => [p.id, p]))
  const rech = new Map(rechnungen.map((r) => [r.id, r]))
  const nrZuProjekt = new Map(rechnungen.map((r) => [r.invoice_number, r.project_id]))
  const aus: ZeitEintrag[] = []

  for (const p of projekte) {
    const n = baustellenName(p)
    if (istTag(p.created_at)) aus.push({ id: `p-${p.id}`, zeit: p.created_at, art: 'anfrage', titel: 'Anfrage / Baustelle angelegt', detail: '', baustelle: n })
    const data = (p.data ?? {}) as Record<string, unknown>
    const abg = leseAbgelaufenAm(data)
    if (abg) aus.push({ id: `abg-${p.id}`, zeit: abg, art: 'angebot', titel: 'Angebot als abgelaufen gekennzeichnet', detail: '', baustelle: n })
    const nb = nichtBeauftragtAusData(data)
    if (nb && istTag(nb.am)) aus.push({ id: `nb-${p.id}`, zeit: nb.am, art: 'angebot', titel: 'Nicht beauftragt', detail: nbText(nb), baustelle: n })
  }

  for (const r of rechnungen) {
    if (!istTag(r.invoice_date)) continue
    const gs = r.invoice_type === 'gutschrift'
    const bez = gs ? 'Gutschrift' : r.invoice_type === 'abschlag' ? 'Abschlagsrechnung' : r.invoice_type === 'schluss' ? 'Schlussrechnung' : 'Rechnung'
    const extra = [euro(Number(r.gross_amount) || 0), r.status === 'storniert' ? 'storniert' : ''].filter(Boolean).join(' · ')
    aus.push({ id: `r-${r.id}`, zeit: r.invoice_date, art: 'rechnung', titel: `${bez} ${r.invoice_number}`, detail: extra, baustelle: baustellenName(proj.get(r.project_id ?? '')) })
  }

  for (const z of zahlungen) {
    if (!istTag(z.payment_date)) continue
    const r = rech.get(z.invoice_id)
    aus.push({
      id: `z-${z.id ?? `${z.invoice_id}-${z.payment_date}-${z.amount}`}`, zeit: z.payment_date, art: 'zahlung',
      titel: `Zahlung ${euro(Number(z.amount) || 0)}${r ? ` zu ${r.invoice_number}` : ''}`,
      detail: z.note ? String(z.note) : '', baustelle: baustellenName(proj.get(r?.project_id ?? '')),
    })
  }

  for (const m of mails) {
    if (!istTag(m.sent_at)) continue
    const pid = m.project_id ?? (m.invoice_number ? nrZuProjekt.get(m.invoice_number) : null) ?? ''
    const titel = m.type === 'angebot' ? 'Angebot versendet' : m.type === 'mahnung' ? 'Mahnung versendet' : m.type === 'rechnung' ? 'Rechnung versendet' : 'Mail'
    aus.push({
      id: `m-${m.id}`, zeit: m.sent_at, art: m.type === 'angebot' ? 'angebot' : m.type === 'mahnung' ? 'rechnung' : 'mail',
      titel, detail: m.subject || '', baustelle: baustellenName(proj.get(pid)),
    })
  }

  return aus.sort((a, b) => (a.zeit < b.zeit ? 1 : a.zeit > b.zeit ? -1 : a.id < b.id ? 1 : -1))
}

export type ZeitFilter = 'alle' | ZeitArt

export function filtereZeitleiste(liste: ZeitEintrag[], filter: ZeitFilter, baustelle: string): ZeitEintrag[] {
  return liste.filter((e) => (filter === 'alle' || e.art === filter) && (!baustelle || e.baustelle === baustelle))
}

export const zeitTag = tag
