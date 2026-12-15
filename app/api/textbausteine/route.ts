import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { z } from 'zod'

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
const fehlendeTabelle = (t: string) => /relation|does not exist|PGRST205|schema cache/i.test(t)
const MIGRATION = 'Die Tabelle „Textbausteine“ fehlt noch – bitte supabase/phase-210-textbausteine.sql im Supabase SQL Editor ausführen.'

const neuSchema = z.object({
  titel: z.string().trim().min(1).max(120),
  text: z.string().trim().min(1).max(6000),
  sortierung: z.number().int().min(0).max(100000).default(0),
})
const patchSchema = z.object({ id: z.string().uuid(), titel: z.string().trim().min(1).max(120).optional(), text: z.string().trim().min(1).max(6000).optional(), sortierung: z.number().int().min(0).max(100000).optional(), is_active: z.boolean().optional() })
const loeschSchema = z.object({ id: z.string().uuid() })

export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN)
  if (!rolle.ok) return rolle.response
  const alle = new URL(req.url).searchParams.get('alle') === '1'
  try {
    const res = await fetch(`${TABELLE}?select=id,titel,text,sortierung,is_active${alle ? '' : '&is_active=eq.true'}&order=sortierung.asc,titel.asc&limit=500`, { headers, cache: 'no-store' })
    if (!res.ok) {
      const t = await res.text()
      if (fehlendeTabelle(t)) return NextResponse.json({ success: true, bausteine: [], tabelleFehlt: true, hinweis: MIGRATION })
      throw new Error(t)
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
    const res = await fetch(TABELLE, { method: 'POST', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify(p.data) })
    if (!res.ok) { const t = await res.text(); return fehlendeTabelle(t) ? NextResponse.json({ success: false, error: MIGRATION }, { status: 503 }) : serverErrorResponse(new Error(t), 'textbausteine POST') }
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
