import { NextRequest, NextResponse } from 'next/server'
import { createHash } from 'crypto'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { bereinige, fehlendePflicht, kanonisch, vorbelegung } from '@/lib/personalfragebogen'
import { pruefeUnterschriftBild } from '@/lib/dokument-unterschrift'

// ============================================================
// SCAFFOLD OS – Personalfragebogen, Mitarbeiter-Seite (Meine Dokumente)
// GET                                   → Stand und eigene Angaben (die Arbeitgeber-Felder bleiben unsichtbar)
// PUT  { daten }                        → Entwurf speichern
// POST { daten, erklaerung, unterschrift } → Angaben prüfen, unterschreiben und abgeben
// Gefunden wird der Mitarbeiter über employees.user_id. Nur der angeforderte, noch nicht abgegebene Fragebogen ist änderbar.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const ROLLEN = ['admin', 'disponent', 'bauleiter', 'mitarbeiter', 'lager']
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
const tabelleFehlt = (t: string) => /PGRST205|schema cache|relation .* does not exist/i.test(t)

async function rest(pfad: string, init?: RequestInit): Promise<unknown> {
  const r = await fetch(`${url}/rest/v1/${pfad}`, { ...init, headers: { ...headers, ...(init?.headers || {}) }, cache: 'no-store' })
  if (!r.ok) throw new Error(await r.text())
  return r.status === 204 ? null : r.json().catch(() => null)
}
async function meinMitarbeiter(userId: string) {
  const m = (await rest(`employees?user_id=eq.${userId}&select=id,first_name,last_name`)) as { id: string; first_name: string; last_name: string }[]
  return m?.[0] ?? null
}
const leerAntwort = () => NextResponse.json({ success: true, status: 'keiner' })

export async function GET() {
  const rolle = await pruefeRolle(ROLLEN)
  if (!rolle.ok) return rolle.response
  try {
    const ma = await meinMitarbeiter(rolle.userId)
    if (!ma) return leerAntwort()
    const rec = ((await rest(`personalfragebogen?employee_id=eq.${ma.id}&select=status,daten,eingereicht_am`)) as { status: string; daten: Record<string, string | boolean>; eingereicht_am: string | null }[])?.[0]
    if (!rec) return leerAntwort()
    let daten = rec.daten || {}
    if (rec.status === 'angefordert' && Object.keys(daten).length === 0) {
      const p = (await rest(`employee_personal?employee_id=eq.${ma.id}&select=*`).catch(() => [])) as Record<string, string | null>[]
      daten = vorbelegung(ma, p?.[0] ?? null).ma
    }
    return NextResponse.json({ success: true, status: rec.status, daten, eingereicht_am: rec.eingereicht_am })
  } catch (err) {
    if (tabelleFehlt(String((err as Error)?.message ?? err))) return leerAntwort()
    return serverErrorResponse(err, 'meine-dokumente/personalfragebogen/GET')
  }
}

async function ladeOffen(userId: string) {
  const ma = await meinMitarbeiter(userId)
  if (!ma) return { fehler: fehler('Dein Zugang ist noch keinem Mitarbeiter zugeordnet.', 404) }
  const rec = ((await rest(`personalfragebogen?employee_id=eq.${ma.id}&select=status`)) as { status: string }[])?.[0]
  if (!rec) return { fehler: fehler('Für dich wurde kein Personalfragebogen angefordert.', 404) }
  if (rec.status !== 'angefordert') return { fehler: fehler('Der Personalfragebogen ist bereits abgegeben.', 409) }
  return { ma }
}

export async function PUT(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN)
  if (!rolle.ok) return rolle.response
  const b = await req.json().catch(() => null)
  const p = bereinige(b?.daten, 'ma')
  if (!p.ok) return fehler(p.fehler)
  try {
    const o = await ladeOffen(rolle.userId)
    if (o.fehler) return o.fehler
    await rest(`personalfragebogen?employee_id=eq.${o.ma!.id}&status=eq.angefordert`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ daten: p.daten, updated_at: new Date().toISOString() }) })
    return NextResponse.json({ success: true })
  } catch (err) { return serverErrorResponse(err, 'meine-dokumente/personalfragebogen/PUT') }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN)
  if (!rolle.ok) return rolle.response
  const b = await req.json().catch(() => null)
  const p = bereinige(b?.daten, 'ma')
  if (!p.ok) return fehler(p.fehler)
  if (b?.erklaerung !== true) return fehler('Bitte die Erklärung bestätigen.')
  const bild = pruefeUnterschriftBild(b?.unterschrift)
  if (!bild.ok) return fehler(bild.fehler)
  const fehlt = fehlendePflicht(p.daten)
  if (fehlt.length) return fehler(`Bitte noch ausfüllen: ${fehlt.join(', ')}.`)
  try {
    const o = await ladeOffen(rolle.userId)
    if (o.fehler) return o.fehler
    const hash = createHash('sha256').update(kanonisch(p.daten), 'utf8').digest('hex')
    // Nur schreiben, solange der Fragebogen noch offen ist (verhindert doppeltes Abgeben)
    const u = (await rest(`personalfragebogen?employee_id=eq.${o.ma!.id}&status=eq.angefordert`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ status: 'eingereicht', daten: p.daten, eingereicht_am: new Date().toISOString(), unterschrift: bild.dataUrl, unterschrift_hash: hash, unterschrieben_von: rolle.userId, updated_at: new Date().toISOString() }) })) as unknown[]
    if (!u?.length) return fehler('Der Personalfragebogen ist bereits abgegeben.', 409)
    return NextResponse.json({ success: true })
  } catch (err) { return serverErrorResponse(err, 'meine-dokumente/personalfragebogen/POST') }
}
