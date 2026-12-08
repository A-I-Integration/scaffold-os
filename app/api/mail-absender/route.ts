import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { leseZuordnung, pruefeZuordnung, sendefaehig, kontoName, type AbsenderKonto } from '@/lib/mail-absender'

// ============================================================
// SCAFFOLD OS – Versand-Zuordnung: welches gemeinsame Postfach sendet Rechnungen, Angebote und alles andere?
//
// GET  → { konten: [{id, name, adresse, art, sendefaehig}], zuordnung, darfAendern, automatik }   (Admin und Disposition lesen)
// POST { rechnung?, angebot?, sonstiges? }  → speichern; leer = Automatisch                           (nur Admin)
//
// Zugangsdaten der Postfächer (Passwort, Microsoft-Token) verlassen den Server nie.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const SINGLETON_ID = '00000000-0000-0000-0000-000000000001'
const fehler = (m: string, status = 400) => NextResponse.json({ success: false, error: m }, { status })
const SQL_FEHLT = 'Die Zuordnung kann noch nicht gespeichert werden: bitte zuerst die SQL phase-156-mail-absender.sql in Supabase ausführen.'

async function gemeinsameKonten(): Promise<AbsenderKonto[]> {
  const r = await fetch(`${url}/rest/v1/email_accounts?employee_id=is.null&select=*&order=created_at.asc&limit=50`, { headers })
  if (!r.ok) throw new Error(await r.text())
  return (await r.json()) as AbsenderKonto[]
}

export async function GET() {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const konten = await gemeinsameKonten()
    const cs = await fetch(`${url}/rest/v1/company_settings?id=eq.${SINGLETON_ID}&select=mail_absender`, { headers })
    const spalteFehlt = !cs.ok
    const zuordnung = spalteFehlt ? {} : leseZuordnung(((await cs.json()) as { mail_absender?: unknown }[])[0]?.mail_absender)
    // Zuordnungen auf entfernte Postfächer zeigen als „Automatisch“
    for (const z of Object.keys(zuordnung) as (keyof typeof zuordnung)[]) if (!konten.some((k) => k.id === zuordnung[z] && sendefaehig(k))) delete zuordnung[z]
    const erstesMicrosoft = konten.find((k) => (k.provider || 'imap') === 'microsoft' && k.ms_refresh_token)
    return NextResponse.json({
      success: true,
      konten: konten.map((k) => ({ id: k.id, name: kontoName(k), adresse: k.email_address, art: (k.provider || 'imap') === 'microsoft' ? 'Microsoft-Anmeldung' : 'IMAP/SMTP', sendefaehig: sendefaehig(k) })),
      zuordnung,
      darfAendern: r.role === 'admin',
      automatik: erstesMicrosoft ? erstesMicrosoft.email_address : 'Systemversand (kein eigenes Postfach)',
      ...(spalteFehlt ? { hinweis: SQL_FEHLT } : {}),
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) { return serverErrorResponse(err, 'mail-absender GET') }
}

export async function POST(req: NextRequest) {
  const r = await pruefeRolle(['admin'])
  if (!r.ok) return r.response
  try {
    const p = pruefeZuordnung(await req.json().catch(() => ({})), await gemeinsameKonten())
    if (!p.ok) return fehler(p.fehler)
    const werte = { mail_absender: p.zuordnung, updated_at: new Date().toISOString() }
    const up = await fetch(`${url}/rest/v1/company_settings?id=eq.${SINGLETON_ID}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify(werte) })
    if (!up.ok) { const t = await up.text(); if (/mail_absender/.test(t)) return fehler(SQL_FEHLT, 409); throw new Error(t) }
    if (!((await up.json()) as unknown[])[0]) {
      // noch kein Firmenprofil angelegt: Zeile mit der Zuordnung anlegen
      const ins = await fetch(`${url}/rest/v1/company_settings`, { method: 'POST', headers: { ...headers, Prefer: 'return=minimal,resolution=merge-duplicates' }, body: JSON.stringify({ id: SINGLETON_ID, ...werte }) })
      if (!ins.ok) { const t = await ins.text(); if (/mail_absender/.test(t)) return fehler(SQL_FEHLT, 409); throw new Error(t) }
    }
    return NextResponse.json({ success: true, zuordnung: p.zuordnung })
  } catch (err) { return serverErrorResponse(err, 'mail-absender POST') }
}
