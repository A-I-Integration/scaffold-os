import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { baueWerte, istVorlageArt, type DarlehenWerte } from '@/lib/vorlagen'
import { notifyDokumentFreigabe } from '@/lib/notify'
import { filterWert } from '@/lib/filter-wert'

// ============================================================
// SCAFFOLD OS – Dokumentvorlagen und erstellte Dokumente (nur Chef: enthält Personaldaten)
// GET    ?employee_id=…                                        → Vorlagen, Platzhalterwerte des Mitarbeiters, bereits erstellte Dokumente
// POST   { aktion: 'vorlage', art, inhalt }                    → Vorlage speichern
// POST   { aktion: 'erstellen', employee_id, art, titel, inhalt } → Dokument in der Akte ablegen
// POST   { aktion: 'freigeben', id, unterschrift_noetig, mail }   → dem Mitarbeiter in „Meine Dokumente“ bereitstellen, optional per Mail ankündigen
// POST   { aktion: 'zurueckziehen', id }                       → wieder verbergen (nicht mehr möglich, wenn schon unterschrieben)
// DELETE ?id=…                                                 → erstelltes Dokument löschen (unterschriebene bleiben erhalten)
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
  const q = new URL(req.url).searchParams
  const id = q.get('employee_id') || ''
  const darlehenId = q.get('darlehen_id') || ''
  if (!UUID.test(id)) return fehler('employee_id ungültig')
  if (darlehenId && !UUID.test(darlehenId)) return fehler('darlehen_id ungültig')
  try {
    const [vorlagen, erstellt] = await Promise.all([
      rest('dokument_vorlagen?select=art,inhalt'),
      rest(`employee_erstellte_dokumente?employee_id=eq.${filterWert(id)}&select=id,art,titel,inhalt,created_at,fuer_mitarbeiter,gesendet_am,unterschrift_noetig,unterschrieben_am,unterschrift,unterschrift_hash&order=created_at.desc`)
        .catch(() => rest(`employee_erstellte_dokumente?employee_id=eq.${filterWert(id)}&select=id,art,titel,inhalt,created_at&order=created_at.desc`)),
    ])
    let ma = (await rest(`employees?id=eq.${filterWert(id)}&select=first_name,last_name,weekly_hours,personalnummer`).catch(() => rest(`employees?id=eq.${filterWert(id)}&select=first_name,last_name`))) as { first_name: string; last_name: string; weekly_hours?: number; personalnummer?: string }[]
    if (!ma?.[0]) return fehler('Mitarbeiter nicht gefunden', 404)
    const p = (await rest(`employee_personal?employee_id=eq.${filterWert(id)}&select=geburtsname,geburtsdatum,geburtsort,staatsangehoerigkeit,strasse,plz,ort,eintrittsdatum,austrittsdatum,taetigkeit`).catch(() => [])) as Record<string, string | null>[]
    // Arbeitgeberdarlehen für die Platzhalter {{darlehen_…}}: das gewählte, sonst das jüngste; fehlt die Tabelle, bleiben die Werte leer
    const dl = (await rest(`employee_darlehen?employee_id=eq.${filterWert(id)}${darlehenId ? `&id=eq.${filterWert(darlehenId)}` : ''}&select=start_datum,start_betrag,zinssatz,rate,rate_ab&order=start_datum.desc&limit=1`).catch(() => [])) as DarlehenWerte[] | null
    return NextResponse.json({ success: true, vorlagen: vorlagen || [], erstellt: erstellt || [], werte: baueWerte(ma[0], p?.[0] ?? null, heuteIso(), dl?.[0] ?? null) })
  } catch (err) { return antwort(err, 'dokument-vorlagen/GET') }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(['admin'])
  if (!rolle.ok) return rolle.response
  const b = await req.json().catch(() => null)
  if (!b || typeof b !== 'object') return fehler('Ungültige Anfrage')
  if (b.aktion === 'freigeben' || b.aktion === 'zurueckziehen') return freigabe(b, rolle.userId)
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

const FREIGABE_MIGRATION = 'Die Datenbank-Erweiterung für Freigabe und Unterschrift fehlt noch (SQL phase-dokumente-freigabe.sql im Supabase SQL Editor ausführen).'

async function freigabe(b: { aktion: string; id?: unknown; unterschrift_noetig?: unknown; mail?: unknown }, userId: string) {
  void userId
  if (!UUID.test(String(b.id))) return fehler('id ungültig')
  try {
    const d = ((await rest(`employee_erstellte_dokumente?id=eq.${b.id}&select=id,titel,employee_id,unterschrieben_am`).catch((e) => { throw /unterschrieben_am|42703|PGRST204/i.test(String(e?.message)) ? new Error('PGRST205 freigabe') : e })) as { id: string; titel: string; employee_id: string; unterschrieben_am: string | null }[])?.[0]
    if (!d) return fehler('Dokument nicht gefunden', 404)
    if (d.unterschrieben_am) return fehler('Dieses Dokument ist bereits unterschrieben und kann nicht mehr geändert werden.', 409)
    if (b.aktion === 'zurueckziehen') {
      await rest(`employee_erstellte_dokumente?id=eq.${d.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ fuer_mitarbeiter: false }) })
      return NextResponse.json({ success: true })
    }
    const noetig = b.unterschrift_noetig === true
    let mail: 'gesendet' | 'kein_versand' | 'fehler' | 'keine_adresse' | 'nicht_gewuenscht' = 'nicht_gewuenscht'
    if (b.mail === true) {
      const ma = ((await rest(`employees?id=eq.${d.employee_id}&select=first_name,email`)) as { first_name: string; email: string | null }[])?.[0]
      mail = ma?.email ? await notifyDokumentFreigabe(ma.email, ma.first_name, d.titel, noetig) : 'keine_adresse'
    }
    await rest(`employee_erstellte_dokumente?id=eq.${d.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ fuer_mitarbeiter: true, gesendet_am: new Date().toISOString(), unterschrift_noetig: noetig }) })
    return NextResponse.json({ success: true, mail })
  } catch (err) {
    return /freigabe|fuer_mitarbeiter|unterschrift_noetig|PGRST204|42703/i.test(String((err as Error)?.message)) ? fehler(FREIGABE_MIGRATION, 503) : antwort(err, 'dokument-vorlagen/freigabe')
  }
}

export async function DELETE(req: NextRequest) {
  const rolle = await pruefeRolle(['admin'])
  if (!rolle.ok) return rolle.response
  const id = new URL(req.url).searchParams.get('id') || ''
  if (!UUID.test(id)) return fehler('id ungültig')
  try {
    const u = (await rest(`employee_erstellte_dokumente?id=eq.${filterWert(id)}&select=unterschrieben_am`).catch(() => [])) as { unterschrieben_am: string | null }[]
    if (u?.[0]?.unterschrieben_am) return fehler('Unterschriebene Dokumente können nicht gelöscht werden.', 409)
    await rest(`employee_erstellte_dokumente?id=eq.${filterWert(id)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }); return NextResponse.json({ success: true })
  }
  catch (err) { return antwort(err, 'dokument-vorlagen/DELETE') }
}
