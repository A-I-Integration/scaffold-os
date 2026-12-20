import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { baueExportZip, tabellenFuer, type TabellenErgebnis } from '@/lib/datenexport'

// ============================================================
// SCAFFOLD OS – Datenexport als ZIP (Phase 224)
// GET /api/datenexport?bereich=kunden|angebote|rechnungen|projekte|cad|material|fahrzeuge|personal|organisation|alles
// Nur für Admins. Liest mit dem Service-Schlüssel (nach der Admin-Prüfung), damit nichts durch
// Zeilenschutz-Regeln stillschweigend fehlt.
// ============================================================

export const runtime = 'nodejs'
export const maxDuration = 120

const SEITE = 1000
const MAX_ZEILEN = 200_000

async function ladeTabelle(tabelle: string): Promise<TabellenErgebnis> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return { status: 'fehler', meldung: 'Serverkonfiguration unvollständig' }
  const headers = { apikey: key, Authorization: `Bearer ${key}` }
  const zeilen: Record<string, unknown>[] = []
  for (let von = 0; von < MAX_ZEILEN; von += SEITE) {
    const r = await fetch(`${url}/rest/v1/${encodeURIComponent(tabelle)}?select=*`, {
      headers: { ...headers, Range: `${von}-${von + SEITE - 1}`, 'Range-Unit': 'items' },
      cache: 'no-store',
    })
    if (r.status === 404) return { status: 'fehlt' }
    if (!r.ok && r.status !== 206) {
      const t = await r.text().catch(() => '')
      // Tabelle gibt es in dieser Datenbank nicht
      if (/PGRST205|42P01|does not exist|Could not find the table/i.test(t)) return { status: 'fehlt' }
      return { status: 'fehler', meldung: `HTTP ${r.status}` }
    }
    const seite = (await r.json()) as Record<string, unknown>[]
    zeilen.push(...seite)
    if (seite.length < SEITE) return { status: 'ok', zeilen }
  }
  return { status: 'ok', zeilen, gekuerzt: true }
}

export async function GET(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 })
  const { data: profil } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (profil?.role !== 'admin') return NextResponse.json({ success: false, error: 'Nur für Administratoren.' }, { status: 403 })

  const bereich = req.nextUrl.searchParams.get('bereich') || ''
  if (!tabellenFuer(bereich)) return NextResponse.json({ success: false, error: 'Unbekannter Bereich.' }, { status: 400 })

  const ergebnis = await baueExportZip(bereich, ladeTabelle)
  if (!ergebnis) return NextResponse.json({ success: false, error: 'Unbekannter Bereich.' }, { status: 400 })

  const datum = new Date().toISOString().slice(0, 10)
  return new NextResponse(Buffer.from(ergebnis.zip), {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="scaffold-os-export-${bereich}-${datum}.zip"`,
      'Cache-Control': 'no-store',
    },
  })
}
