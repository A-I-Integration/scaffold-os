import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { serverErrorResponse } from '@/lib/auth'
import { SUCH_MAX_TREFFER, SUCH_SPALTEN, bereicheFuerRolle, bereinigeSuchbegriff, oderFilter, trefferAus, type SuchBereich, type SuchTreffer } from '@/lib/globale-suche'

// ============================================================
// SCAFFOLD OS – Suche über alle Bereiche
// GET /api/suche?q=<Begriff> → Treffer aus Kunden, Baustellen, Rechnungen.
// Jeder Bereich wird nur durchsucht, wenn die Rolle die zugehörige Seite sehen darf
// (lib/globale-suche.ts). Nur lesen; keine Preise, keine Datenfelder.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}` }

const TABELLE: Record<SuchBereich, { tabelle: string; felder: string; sortierung: string }> = {
  kunden: { tabelle: 'customers', felder: 'id,name,kundennummer,city', sortierung: 'name.asc' },
  baustellen: { tabelle: 'projects', felder: 'id,name,adresse', sortierung: 'created_at.desc' },
  rechnungen: { tabelle: 'invoices', felder: 'id,invoice_number,customer_name', sortierung: 'created_at.desc' },
}

async function rolleLaden(): Promise<string | null> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return null
    const { data: profil } = await supabase.from('profiles').select('role').eq('id', user.id).single()
    return profil?.role || null
  } catch { return null }
}

export async function GET(req: NextRequest) {
  const rolle = await rolleLaden()
  if (!rolle) return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 })
  try {
    const begriff = bereinigeSuchbegriff(req.nextUrl.searchParams.get('q'))
    const bereiche = bereicheFuerRolle(rolle)
    if (!begriff || bereiche.length === 0) return NextResponse.json({ success: true, treffer: [] as SuchTreffer[] })
    const listen = await Promise.all(bereiche.map(async (b) => {
      const t = TABELLE[b]
      const r = await fetch(`${url}/rest/v1/${t.tabelle}?select=${t.felder}&or=${oderFilter(SUCH_SPALTEN[b], begriff)}&order=${t.sortierung}&limit=${SUCH_MAX_TREFFER}`, { headers, cache: 'no-store' })
      if (!r.ok) return [] as SuchTreffer[] // ein Bereich fällt aus (z. B. Tabelle fehlt in dieser Instanz): die anderen zählen weiter
      const zeilen = (await r.json()) as Record<string, unknown>[]
      return zeilen.map((z) => trefferAus(b, z)).filter((x): x is SuchTreffer => !!x)
    }))
    return NextResponse.json({ success: true, treffer: listen.flat() })
  } catch (err: any) {
    return serverErrorResponse(err)
  }
}
