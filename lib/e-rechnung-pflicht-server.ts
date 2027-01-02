import { bewertePdfVersand, erechnungSpalteFehlt, zustimmungSpalteFehlt, grenzeAusWert, heuteBerlin, type PflichtErgebnis } from '@/lib/e-rechnung-pflicht'

// ============================================================
// SCAFFOLD OS – E-Rechnung: Bewertung „nur PDF“ für eine bestehende Rechnung (serverseitig)
// Liest Rechnung (Leistungs-/Rechnungsdatum, Kunde), Kundentyp und Land sowie die Betriebsangabe zur Umsatzgrenze.
// Bei jedem Lesefehler gilt „unbekannt“ (also gesperrt): Rechtssicherheit vor Verfügbarkeit. ZUGFeRD und XRechnung bleiben immer möglich.
// ============================================================

const SINGLETON_ID = '00000000-0000-0000-0000-000000000001'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const NICHT_PRUEFBAR: PflichtErgebnis = { fall: 'unbekannt', text: 'Die Angaben zur E-Rechnungspflicht konnten gerade nicht gelesen werden. „Nur PDF“ ist deshalb gesperrt. Bitte ZUGFeRD oder XRechnung senden oder es später erneut versuchen.' }

function zugang(): { url: string; headers: Record<string, string> } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return { url, headers: { apikey: key, Authorization: `Bearer ${key}` } }
}

/** Gespeicherte Angabe: true/false, oder null = nicht festgelegt (auch bei fehlender Spalte). Wirft bei anderen Lesefehlern. */
export async function ladeUmsatzgrenze(): Promise<boolean | null> {
  const z = zugang()
  if (!z) throw new Error('Keine Datenbankverbindung')
  const res = await fetch(`${z.url}/rest/v1/company_settings?id=eq.${SINGLETON_ID}&select=erechnung_ueber_grenze`, { headers: z.headers })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    if (erechnungSpalteFehlt(text)) return null
    throw new Error('company_settings nicht lesbar')
  }
  const zeilen = await res.json()
  return grenzeAusWert(Array.isArray(zeilen) && zeilen[0] ? zeilen[0].erechnung_ueber_grenze : null)
}

/** Bewertung für eine Rechnung anhand der Rechnungsnummer. Ohne Nummer gilt: Geschäftskunde, Inland, Leistung heute. */
export async function bewertePdfVersandFuerRechnung(rechnungsnummer: string | null, jetzt: Date = new Date()): Promise<PflichtErgebnis> {
  try {
    const z = zugang()
    if (!z) return NICHT_PRUEFBAR
    const ueberGrenze = await ladeUmsatzgrenze()
    let kundentyp: string | null = null
    let land: string | null = null
    let stichtag: string | null = null
    let zustimmungAm: string | null = null
    if (rechnungsnummer) {
      const r = await fetch(`${z.url}/rest/v1/invoices?invoice_number=eq.${encodeURIComponent(rechnungsnummer)}&select=customer_id,leistungsdatum,invoice_date&limit=1`, { headers: z.headers })
      if (!r.ok) return NICHT_PRUEFBAR
      const inv = ((await r.json()) as { customer_id: string | null; leistungsdatum: string | null; invoice_date: string | null }[])[0]
      if (inv) {
        stichtag = inv.leistungsdatum || inv.invoice_date || null
        if (inv.customer_id && UUID.test(inv.customer_id)) {
          let k = await fetch(`${z.url}/rest/v1/customers?id=eq.${inv.customer_id}&select=kundentyp,land,pdf_zustimmung_am&limit=1`, { headers: z.headers })
          if (!k.ok) {
            // phase-246 noch nicht eingespielt: ohne Zustimmungsdatum weiterlesen (dann gilt keine gespeicherte Zustimmung)
            const t = await k.text().catch(() => '')
            if (!zustimmungSpalteFehlt(t)) return NICHT_PRUEFBAR
            k = await fetch(`${z.url}/rest/v1/customers?id=eq.${inv.customer_id}&select=kundentyp,land&limit=1`, { headers: z.headers })
            if (!k.ok) return NICHT_PRUEFBAR
          }
          const kunde = ((await k.json()) as { kundentyp: string | null; land: string | null; pdf_zustimmung_am?: string | null }[])[0]
          kundentyp = kunde?.kundentyp ?? null
          land = kunde?.land ?? null
          zustimmungAm = typeof kunde?.pdf_zustimmung_am === 'string' && /^\d{4}-\d{2}-\d{2}/.test(kunde.pdf_zustimmung_am) ? kunde.pdf_zustimmung_am.slice(0, 10) : null
        }
      }
    }
    const erg = bewertePdfVersand({ ueberGrenze, kundentyp, land, stichtag, heute: heuteBerlin(jetzt) })
    return erg.fall === 'zustimmung' ? { ...erg, zustimmungAm } : erg
  } catch {
    return NICHT_PRUEFBAR
  }
}

/**
 * Hinweise zu Angaben, die für eine vollständige E-Rechnung wichtig sind, aber den Versand nicht sperren (derzeit: IBAN).
 * Bei jedem Lesefehler: keine Hinweise (ein Hinweis ist keine Sperre).
 */
export async function ladeZahlungshinweise(): Promise<string[]> {
  try {
    const z = zugang()
    if (!z) return []
    const res = await fetch(`${z.url}/rest/v1/company_settings?id=eq.${SINGLETON_ID}&select=iban,bank2_iban`, { headers: z.headers })
    if (!res.ok) return []
    const zeile = ((await res.json()) as { iban: string | null; bank2_iban: string | null }[])[0]
    if (!zeile) return []
    const hat = (v: string | null | undefined) => !!String(v ?? '').replace(/\s+/g, '')
    return hat(zeile.iban) || hat(zeile.bank2_iban) ? [] : ['Im Firmenprofil ist keine IBAN hinterlegt. Die E-Rechnung enthält dann keine Bankverbindung, der Kunde weiß nicht, wohin er überweisen soll (Einstellungen → Firmenprofil).']
  } catch {
    return []
  }
}
