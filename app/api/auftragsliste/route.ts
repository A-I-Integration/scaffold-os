import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { serverErrorResponse } from '@/lib/auth'
import { ladeAlleRechnungen, ListeZuGross } from '@/lib/forderung-server'
import { baueAuftragsZeilen } from '@/lib/auftragsliste'
import { berechneAngebot } from '@/lib/fremdangebot'
import type { FremdPosition } from '@/lib/fremdangebot-lesen'

// Auftragsliste: alle Projekte mit Status-Haken, Vorhaltungsdaten und Beträgen. Nur Büro (Beträge).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }

export async function GET() {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 })
    const { data: profil } = await supabase.from('profiles').select('role').eq('id', user.id).single()
    if (!['admin', 'disponent'].includes(profil?.role || '')) return NextResponse.json({ success: false, error: 'Dafür hast du keine Berechtigung.' }, { status: 403 })

    // dispo_phase (SQL phase-150) fehlt es noch: ohne Phase laden, die Liste funktioniert weiter
    // Spalten, die ältere Datenbanken noch nicht haben (dispo_phase: phase-150, archiviert_am: phase-205), werden der Reihe nach weggelassen
    const grund = 'id,name,adresse,status,customer_id'
    const versuche = [`${grund},dispo_phase,archiviert_am,abgabedatum,abgabe_uhrzeit,data,created_at`, `${grund},dispo_phase,archiviert_am,data,created_at`, `${grund},dispo_phase,data,created_at`, `${grund},data,created_at`]
    let rp: Response = new Response(null, { status: 500 })
    for (const sp of versuche) {
      rp = await fetch(`${url}/rest/v1/projects?select=${sp}&order=created_at.desc&limit=3000`, { headers, cache: 'no-store' })
      if (rp.ok) break
    }
    if (!rp.ok) throw new Error(await rp.text())
    const projekte = await rp.json()

    let rechnungen: Record<string, any>[] = []
    try { rechnungen = await ladeAlleRechnungen({ url, headers }, '') }
    catch (e) { if (e instanceof ListeZuGross) return NextResponse.json({ success: false, code: 'LISTE_ZU_GROSS', error: e.message }, { status: 413 }); throw e }

    const rf = await fetch(`${url}/rest/v1/company_settings?id=eq.00000000-0000-0000-0000-000000000001&select=calc_crane_day`, { headers, cache: 'no-store' })
    const firma = rf.ok ? await rf.json() : []
    const kranSatz = Number(firma?.[0]?.calc_crane_day) || 850

    // Freie Angebote (ohne Aufmaß) gehören zum Projekt: Haken „Angebot“ und Betrag. Fehlt die Tabelle, bleibt die Liste wie bisher.
    const ra = await fetch(`${url}/rest/v1/freie_angebote?project_id=not.is.null&select=id,nummer,project_id,netto,status,datum&limit=5000`, { headers, cache: 'no-store' })
    const freie = ra.ok ? await ra.json() : []

    // Angebote aus Nachunternehmer-Angeboten (PDF des Lieferanten mit Aufschlag): Verkaufssumme je Angebot. Fehlt die Tabelle, bleibt die Liste wie bisher.
    const rn = await fetch(`${url}/rest/v1/fremd_angebote?select=id,project_id,bezeichnung,angebotsnummer,status,positionen,aufschlag_prozent,created_at&limit=5000`, { headers, cache: 'no-store' })
    const fremdRoh: { id: string; project_id: string; bezeichnung: string; angebotsnummer: string | null; status: string; positionen: FremdPosition[]; aufschlag_prozent: number | string; created_at: string }[] = rn.ok ? await rn.json() : []
    const fremd = fremdRoh.map((a) => ({ id: a.id, project_id: a.project_id, bezeichnung: a.bezeichnung, angebotsnummer: a.angebotsnummer, status: a.status, created_at: a.created_at, netto: berechneAngebot(Array.isArray(a.positionen) ? a.positionen : [], Number(a.aufschlag_prozent) || 0).vkNettoCent / 100 }))

    return NextResponse.json({ success: true, zeilen: baueAuftragsZeilen(projekte, rechnungen, kranSatz, freie, fremd) })
  } catch (err) {
    return serverErrorResponse(err)
  }
}
