import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { baueExportStrom, bucketGehoert, tabellenFuer, type SpeicherDatei, type TabellenErgebnis, type ZusatzErgebnis } from '@/lib/datenexport'
import { ergaenzeRechnungskopf } from '@/lib/rechnung-kopf-server'
import { generateInvoicePdfCompliant } from '@/lib/invoice-pdf-server'

// ============================================================
// SCAFFOLD OS – Datenexport als ZIP (Phase 224)
// GET /api/datenexport?bereich=kunden|angebote|rechnungen|projekte|cad|material|fahrzeuge|personal|organisation|alles
// Nur für Admins. Liest mit dem Service-Schlüssel (nach der Admin-Prüfung), damit nichts durch
// Zeilenschutz-Regeln stillschweigend fehlt.
// ============================================================

export const runtime = 'nodejs'
export const maxDuration = 300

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

const MAX_RECHNUNGS_PDFS = 2000

/** Rechnungs-PDFs (gleiche PDF wie bei der E-Rechnung). Fehler je Rechnung stoppen den Export nicht, sie stehen in der LIESMICH. */
async function rechnungsPdfs(bereich: string): Promise<ZusatzErgebnis> {
  if (bereich !== 'rechnungen' && bereich !== 'alles') return { dateien: {}, hinweise: [] }
  const r = await ladeTabelle('invoices')
  if (r.status !== 'ok') return { dateien: {}, hinweise: [] }
  const dateien: Record<string, Uint8Array> = {}
  const fehler: string[] = []
  const rechnungen = r.zeilen.slice(0, MAX_RECHNUNGS_PDFS)
  const benutzt = new Set<string>()
  for (let i = 0; i < rechnungen.length; i += 20) {
    const teil = rechnungen.slice(i, i + 20) as Record<string, unknown>[]
    let mitKopf: Record<string, unknown>[]
    try { mitKopf = (await ergaenzeRechnungskopf(teil as never)) as unknown as Record<string, unknown>[] } catch { mitKopf = teil }
    for (const inv of mitKopf) {
      const nr = String(inv.invoice_number || inv.id)
      try {
        const pdf = await generateInvoicePdfCompliant(inv as never)
        let name = nr.replace(/[^\w.-]+/g, '_')
        if (benutzt.has(name)) name = `${name}_${String(inv.id).slice(0, 8)}`
        benutzt.add(name)
        dateien[`rechnungen-pdf/${name}.pdf`] = pdf
      } catch { fehler.push(nr) }
    }
  }
  const hinweise = [`Rechnungs-PDFs: ${Object.keys(dateien).length} von ${r.zeilen.length} Rechnungen.`]
  if (r.zeilen.length > MAX_RECHNUNGS_PDFS) hinweise.push(`Nur die ersten ${MAX_RECHNUNGS_PDFS} Rechnungen als PDF (Grenze). Der Rest steht in invoices.csv.`)
  if (fehler.length) hinweise.push(`Kein PDF möglich für: ${fehler.join(', ')}`)
  return { dateien, hinweise }
}

const MAX_DATEI_BYTES = 150 * 1024 * 1024

/** Alle Dateien der passenden Ablagen (Buckets) des Dateispeichers, nacheinander. Fehler je Datei stoppen den Export nicht. */
async function* speicherDateien(bereich: string): AsyncGenerator<SpeicherDatei> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) { yield { pfad: 'Dateispeicher', daten: null, grund: 'Serverkonfiguration unvollständig' }; return }
  const headers = { apikey: key, Authorization: `Bearer ${key}` }
  const enc = (p: string) => p.split('/').map(encodeURIComponent).join('/')

  let buckets: string[] = []
  try {
    const r = await fetch(`${url}/storage/v1/bucket`, { headers, cache: 'no-store' })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    buckets = ((await r.json()) as { id: string }[]).map(b => b.id).filter(id => bucketGehoert(id, bereich))
  } catch (e) {
    yield { pfad: 'Dateispeicher', daten: null, grund: `Ablagen nicht lesbar: ${e instanceof Error ? e.message : 'Fehler'}` }
    return
  }

  for (const bucket of buckets) {
    const ordner: string[] = ['']
    while (ordner.length) {
      const prefix = ordner.shift() as string
      for (let offset = 0; ; offset += 1000) {
        let seite: { name: string; id: string | null; metadata?: { size?: number } | null }[]
        try {
          const r = await fetch(`${url}/storage/v1/object/list/${encodeURIComponent(bucket)}`, {
            method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, cache: 'no-store',
            body: JSON.stringify({ prefix, limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } }),
          })
          if (!r.ok) throw new Error(`HTTP ${r.status}`)
          seite = await r.json()
        } catch (e) {
          yield { pfad: `${bucket}/${prefix}`, daten: null, grund: `Ordner nicht lesbar: ${e instanceof Error ? e.message : 'Fehler'}` }
          break
        }
        for (const o of seite) {
          const pfad = prefix ? `${prefix}/${o.name}` : o.name
          if (o.id === null) { ordner.push(pfad); continue }
          const groesse = o.metadata?.size
          if (typeof groesse === 'number' && groesse > MAX_DATEI_BYTES) { yield { pfad: `${bucket}/${pfad}`, daten: null, grund: 'Datei zu groß (über 150 MB)' }; continue }
          try {
            const r = await fetch(`${url}/storage/v1/object/${encodeURIComponent(bucket)}/${enc(pfad)}`, { headers, cache: 'no-store' })
            if (!r.ok) throw new Error(`HTTP ${r.status}`)
            yield { pfad: `${bucket}/${pfad}`, daten: new Uint8Array(await r.arrayBuffer()) }
          } catch (e) {
            yield { pfad: `${bucket}/${pfad}`, daten: null, grund: e instanceof Error ? e.message : 'Fehler' }
          }
        }
        if (seite.length < 1000) break
      }
    }
  }
}

export async function GET(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 })
  const { data: profil } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (profil?.role !== 'admin') return NextResponse.json({ success: false, error: 'Nur für Administratoren.' }, { status: 403 })

  const bereich = req.nextUrl.searchParams.get('bereich') || ''
  if (!tabellenFuer(bereich)) return NextResponse.json({ success: false, error: 'Unbekannter Bereich.' }, { status: 400 })

  const strom = await baueExportStrom(bereich, ladeTabelle, () => speicherDateien(bereich), new Date(), rechnungsPdfs)
  if (!strom) return NextResponse.json({ success: false, error: 'Unbekannter Bereich.' }, { status: 400 })

  const datum = new Date().toISOString().slice(0, 10)
  return new NextResponse(strom, {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="scaffold-os-export-${bereich}-${datum}.zip"`,
      'Cache-Control': 'no-store',
    },
  })
}
