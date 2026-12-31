import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { sperreFuerBereich } from '@/lib/sichtbarkeit-server'
import { UUID_MUSTER } from '@/lib/baustellenmappe'
import { berechneAuftragsstand, type StandRechnung } from '@/lib/auftragsstand'
import { ladePersonalJeBaustelle } from '@/lib/baustellen-personal-server'
import { berechneKundenDeckungsbeitrag, type KundenBaustelle } from '@/lib/kunden-deckungsbeitrag'
import { KEINE_KOSTENSAETZE, normalisiereKostensaetze } from '@/lib/kostensaetze'
import { summiereEingang } from '@/lib/eingangsrechnung'

// Deckungsbeitrag je Kunde (nur Admin/Disposition, enthält Stundensätze):
// GET ?customer_id=…  → je Baustelle des Kunden und in Summe, mit den hinterlegten Kostensätzen
// Erlös, Personal und externe Rechnungen kommen aus denselben Quellen wie „Ergebnis der Baustelle“.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const SINGLETON_ID = '00000000-0000-0000-0000-000000000001'
const MAX_BAUSTELLEN = 200

async function holeJson<T>(pfad: string): Promise<T> {
  const r = await fetch(`${url}/rest/v1/${pfad}`, { headers, cache: 'no-store' })
  if (!r.ok) throw new Error(await r.text())
  return r.json() as Promise<T>
}

export async function GET(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  const sperre = await sperreFuerBereich('loehne_kosten', r.role)
  if (sperre) return sperre
  try {
    const kundeId = req.nextUrl.searchParams.get('customer_id') || ''
    if (!UUID_MUSTER.test(kundeId)) return NextResponse.json({ success: false, error: 'customer_id fehlt oder ist ungültig.' }, { status: 400 })

    const projekte = await holeJson<{ id: string; name: string | null; adresse?: string | null }[]>(`projects?customer_id=eq.${kundeId}&select=id,name,adresse&limit=${MAX_BAUSTELLEN + 1}`)
    const gekappt = projekte.length > MAX_BAUSTELLEN
    const liste = projekte.slice(0, MAX_BAUSTELLEN).filter((p) => UUID_MUSTER.test(p.id))

    let saetze = KEINE_KOSTENSAETZE
    let spalteFehlt = false
    try {
      const rows = await holeJson<{ kostensaetze?: unknown }[]>(`company_settings?id=eq.${SINGLETON_ID}&select=kostensaetze`)
      saetze = normalisiereKostensaetze(rows[0]?.kostensaetze)
    } catch { spalteFehlt = true } // Spalte fehlt in älteren Datenbanken → keine Sätze, Hinweis in der Maske

    if (liste.length === 0) {
      const leer = berechneKundenDeckungsbeitrag([], saetze)
      return NextResponse.json({ success: true, saetze, spalteFehlt, gekappt, ...leer }, { headers: { 'Cache-Control': 'no-store' } })
    }

    const ids = liste.map((p) => p.id).join(',')
    const rechnungen = await holeJson<(StandRechnung & { project_id: string })[]>(`invoices?project_id=in.(${ids})&select=id,project_id,invoice_number,invoice_type,status,invoice_date,due_date,net_amount,gross_amount,paid_amount,reference_invoice_number,positions&limit=20000`)
    let eingang: { project_id: string; art: string; netto: number; brutto: number; status: string }[] = []
    try { eingang = await holeJson(`eingangsrechnungen?project_id=in.(${ids})&select=project_id,art,netto,brutto,status&limit=20000`) } catch { /* Tabelle fehlt → keine Fremdkosten */ }

    const baustellen: KundenBaustelle[] = []
    for (const p of liste) {
      const stand = berechneAuftragsstand({ angebotNetto: 0, nachtraege: [], rechnungen: rechnungen.filter((x) => x.project_id === p.id) })
      const personal = await ladePersonalJeBaustelle(p.id)
      const fremd = summiereEingang(eingang.filter((e) => e.project_id === p.id) as never[])
      baustellen.push({ id: p.id, name: p.name || 'Unbenannte Baustelle', erloesNetto: stand.abgerechnet, zeilen: personal.zeilen, fremdkostenNetto: fremd.netto })
    }
    const ergebnis = berechneKundenDeckungsbeitrag(baustellen, saetze)
    return NextResponse.json({ success: true, saetze, spalteFehlt, gekappt, ...ergebnis }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) { return serverErrorResponse(err, 'kunden-deckungsbeitrag GET') }
}
