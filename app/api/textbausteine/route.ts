import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { z } from 'zod'
import { bereichOk, bereichSpalteFehlt } from '@/lib/textbausteine'

// ============================================================
// SCAFFOLD OS – Textbausteine für Angebotstexte (Einleitung, Schlusstext)
//
// GET    ?alle=1 → auch ausgeschaltete (Datenpflege); sonst nur aktive (Auswahl im Angebot)
// POST   { titel, text } → anlegen
// PATCH  { id, titel?, text?, sortierung?, is_active? }
// DELETE { id }
// Lesen und Schreiben: Admin + Disposition. Daten über REST mit SERVICE_ROLE_KEY (Tabelle hat RLS ohne Policies).
// Voraussetzung: supabase/phase-210-textbausteine.sql – fehlt sie, bleibt die Liste leer (das Angebot funktioniert ohne).
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const TABELLE = `${url}/rest/v1/textbausteine`
const ROLLEN = ['admin', 'disponent']
// Bautagebuch-Bausteine dürfen alle lesen, die das Bautagebuch benutzen (Pflege bleibt bei Admin und Disposition)
const LESEN_BAUTAGEBUCH = ['admin', 'disponent', 'bauleiter', 'mitarbeiter']
const MIGRATION_BEREICH = 'Textbausteine fürs Bautagebuch brauchen noch eine Änderung: bitte supabase/phase-253-textbausteine-bereich.sql im Supabase SQL Editor ausführen.'
const fehlendeTabelle = (t: string) => /relation|does not exist|PGRST205|schema cache/i.test(t)
const MIGRATION = 'Die Tabelle „Textbausteine“ fehlt noch – bitte supabase/phase-210-textbausteine.sql im Supabase SQL Editor ausführen.'

const neuSchema = z.object({
  titel: z.string().trim().min(1).max(120),
  text: z.string().trim().min(1).max(6000),
  sortierung: z.number().int().min(0).max(100000).default(0),
  bereich: z.enum(['angebot', 'bautagebuch']).default('angebot'),
})
const patchSchema = z.object({ id: z.string().uuid(), titel: z.string().trim().min(1).max(120).optional(), text: z.string().trim().min(1).max(6000).optional(), sortierung: z.number().int().min(0).max(100000).optional(), is_active: z.boolean().optional() })
const loeschSchema = z.object({ id: z.string().uuid() })

export async function GET(req: NextRequest) {
  const sp = new URL(req.url).searchParams
  const bereichRoh = sp.get('bereich') || 'angebot'
  if (!bereichOk(bereichRoh)) return NextResponse.json({ success: false, error: 'Bereich unbekannt.' }, { status: 400 })
  const bereich = bereichRoh
  const alle = sp.get('alle') === '1'
  const rolle = await pruefeRolle(bereich === 'bautagebuch' && !alle ? LESEN_BAUTAGEBUCH : ROLLEN)
  if (!rolle.ok) return rolle.response
  try {
    const basis = (mitFilter: boolean) => `${TABELLE}?select=id,titel,text,sortierung,is_active${mitFilter ? `&bereich=eq.${bereich}` : ''}${alle ? '' : '&is_active=eq.true'}&order=sortierung.asc,titel.asc&limit=500`
    let res = await fetch(basis(true), { headers, cache: 'no-store' })
    if (!res.ok) {
      const t = await res.text()
      if (fehlendeTabelle(t) && !bereichSpalteFehlt(t)) return NextResponse.json({ success: true, bausteine: [], tabelleFehlt: true, hinweis: MIGRATION })
      if (bereichSpalteFehlt(t)) {
        // Spalte aus Phase 253 fehlt noch: Angebote laufen wie bisher, fürs Bautagebuch gibt es noch nichts
        if (bereich === 'bautagebuch') return NextResponse.json({ success: true, bausteine: [], spalteFehlt: true, hinweis: MIGRATION_BEREICH })
        res = await fetch(basis(false), { headers, cache: 'no-store' })
        if (!res.ok) throw new Error(await res.text())
      } else throw new Error(t)
    }
    return NextResponse.json({ success: true, bausteine: await res.json() })
  } catch (e) { return serverErrorResponse(e, 'textbausteine GET') }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN)
  if (!rolle.ok) return rolle.response
  try {
    const p = neuSchema.safeParse(await req.json())
    if (!p.success) return NextResponse.json({ success: false, error: 'Bitte Titel und Text ausfüllen.' }, { status: 400 })
    // Bereich nur mitschicken, wenn er nicht der Standard ist: so läuft das Anlegen für Angebote auch vor Phase 253
    const { bereich, ...daten } = p.data
    const res = await fetch(TABELLE, { method: 'POST', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify(bereich === 'angebot' ? daten : { ...daten, bereich }) })
    if (!res.ok) { const t = await res.text(); if (bereichSpalteFehlt(t)) return NextResponse.json({ success: false, error: MIGRATION_BEREICH }, { status: 503 }); return fehlendeTabelle(t) ? NextResponse.json({ success: false, error: MIGRATION }, { status: 503 }) : serverErrorResponse(new Error(t), 'textbausteine POST') }
    return NextResponse.json({ success: true })
  } catch (e) { return serverErrorResponse(e, 'textbausteine POST') }
}

export async function PATCH(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN)
  if (!rolle.ok) return rolle.response
  try {
    const p = patchSchema.safeParse(await req.json())
    if (!p.success) return NextResponse.json({ success: false, error: 'Ungültige Eingabe' }, { status: 400 })
    const { id, ...rest } = p.data
    const res = await fetch(`${TABELLE}?id=eq.${id}`, { method: 'PATCH', headers, body: JSON.stringify({ ...rest, updated_at: new Date().toISOString() }) })
    if (!res.ok) return NextResponse.json({ success: false, error: 'Speichern fehlgeschlagen' }, { status: 500 })
    return NextResponse.json({ success: true })
  } catch (e) { return serverErrorResponse(e, 'textbausteine PATCH') }
}

export async function DELETE(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN)
  if (!rolle.ok) return rolle.response
  try {
    const p = loeschSchema.safeParse(await req.json())
    if (!p.success) return NextResponse.json({ success: false, error: 'Ungültige Eingabe' }, { status: 400 })
    const res = await fetch(`${TABELLE}?id=eq.${p.data.id}`, { method: 'DELETE', headers })
    if (!res.ok) return NextResponse.json({ success: false, error: 'Löschen fehlgeschlagen' }, { status: 500 })
    return NextResponse.json({ success: true })
  } catch (e) { return serverErrorResponse(e, 'textbausteine DELETE') }
}
