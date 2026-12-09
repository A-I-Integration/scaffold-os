import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { baueWerte, istVorlageArt } from '@/lib/vorlagen'

// ============================================================
// SCAFFOLD OS – Dokumentvorlagen und erstellte Dokumente (nur Chef: enthält Personaldaten)
// GET    ?employee_id=…                                        → Vorlagen, Platzhalterwerte des Mitarbeiters, bereits erstellte Dokumente
// POST   { aktion: 'vorlage', art, inhalt }                    → Vorlage speichern
// POST   { aktion: 'erstellen', employee_id, art, titel, inhalt } → Dokument in der Akte ablegen
// DELETE ?id=…                                                 → erstelltes Dokument löschen
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
const MIGRATION = 'Die Datenbank-Erweiterung für Dokumentvorlagen fehlt noch (SQL phase-dokumentvorlagen.sql im Supabase SQL Editor ausführen).'
const tabelleFehlt = (t: string) => /PGRST205|schema cache|relation .* does not exist/i.test(t)
const heuteIso = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())

async function rest(pfad: string, init?: RequestInit): Promise<unknown> {
  const r = await fetch(`${url}/rest/v1/${pfad}`, { ...init, headers: { ...headers, ...(init?.headers || {}) }, cache: 'no-store' })
  if (!r.ok) throw new Error(await r.text())
  return r.status === 204 ? null : r.json().catch(() => null)
}
const antwort = (err: unknown, wo: string) => (tabelleFehlt(String((err as Error)?.message ?? err)) ? fehler(MIGRATION, 503) : serverErrorResponse(err, wo))

export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(['admin'])
  if (!rolle.ok) return rolle.response
  const id = new URL(req.url).searchParams.get('employee_id') || ''
  if (!UUID.test(id)) return fehler('employee_id ungültig')
  try {
    const [vorlagen, erstellt] = await Promise.all([
      rest('dokument_vorlagen?select=art,inhalt'),
      rest(`employee_erstellte_dokumente?employee_id=eq.${id}&select=id,art,titel,inhalt,created_at&order=created_at.desc`),
    ])
    let ma = (await rest(`employees?id=eq.${id}&select=first_name,last_name,weekly_hours,personalnummer`).catch(() => rest(`employees?id=eq.${id}&select=first_name,last_name`))) as { first_name: string; last_name: string; weekly_hours?: number; personalnummer?: string }[]
    if (!ma?.[0]) return fehler('Mitarbeiter nicht gefunden', 404)
    const p = (await rest(`employee_personal?employee_id=eq.${id}&select=geburtsname,geburtsdatum,geburtsort,staatsangehoerigkeit,strasse,plz,ort,eintrittsdatum,austrittsdatum,taetigkeit`).catch(() => [])) as Record<string, string | null>[]
    return NextResponse.json({ success: true, vorlagen: vorlagen || [], erstellt: erstellt || [], werte: baueWerte(ma[0], p?.[0] ?? null, heuteIso()) })
  } catch (err) { return antwort(err, 'dokument-vorlagen/GET') }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(['admin'])
  if (!rolle.ok) return rolle.response
  const b = await req.json().catch(() => null)
  if (!b || typeof b !== 'object') return fehler('Ungültige Anfrage')
  if (!istVorlageArt(b.art)) return fehler('Dokumentart ungültig')
  if (typeof b.inhalt !== 'string' || b.inhalt.length > 60000) return fehler('Text fehlt oder ist zu lang (höchstens 60.000 Zeichen).')
  try {
    if (b.aktion === 'vorlage') {
      await rest('dokument_vorlagen?on_conflict=art', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ art: b.art, inhalt: b.inhalt, updated_by: rolle.userId, updated_at: new Date().toISOString() }) })
      return NextResponse.json({ success: true })
    }
    if (b.aktion === 'erstellen') {
      if (!UUID.test(String(b.employee_id))) return fehler('employee_id ungültig')
      const titel = typeof b.titel === 'string' ? b.titel.trim().slice(0, 200) : ''
      if (!titel) return fehler('Bitte einen Titel angeben.')
      if (!b.inhalt.trim()) return fehler('Das Dokument ist leer.')
      const neu = (await rest('employee_erstellte_dokumente', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ employee_id: b.employee_id, art: b.art, titel, inhalt: b.inhalt, created_by: rolle.userId }) })) as { id: string; created_at: string }[]
      return NextResponse.json({ success: true, dokument: { id: neu[0].id, created_at: neu[0].created_at } })
    }
    return fehler('Unbekannte Aktion')
  } catch (err) { return antwort(err, 'dokument-vorlagen/POST') }
}

export async function DELETE(req: NextRequest) {
  const rolle = await pruefeRolle(['admin'])
  if (!rolle.ok) return rolle.response
  const id = new URL(req.url).searchParams.get('id') || ''
  if (!UUID.test(id)) return fehler('id ungültig')
  try { await rest(`employee_erstellte_dokumente?id=eq.${id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }); return NextResponse.json({ success: true }) }
  catch (err) { return antwort(err, 'dokument-vorlagen/DELETE') }
}
