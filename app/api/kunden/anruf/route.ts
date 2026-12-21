import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { serverErrorResponse } from '@/lib/auth'
import { gleicheNummer, telefonSchluessel } from '@/lib/telefon-vergleich'

// ============================================================
// SCAFFOLD OS – Anrufer-Erkennung: GET ?nummer=... → Kunden, bei denen die Nummer (Kunde oder Ansprechpartner) vorkommt
// Rollen: admin + disponent (wie die Kundenverwaltung).
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const ROLES = ['admin', 'disponent']

async function callerRole(): Promise<string | null> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return null
    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
    return profile?.role || null
  } catch { return null }
}

// Die Spalte „mobil“ gibt es erst nach einer späteren Erweiterung: fehlt sie, wird ohne sie gelesen.
type Zeile = Record<string, string | null | undefined>
async function lies(tabelle: string, mitMobil: string, ohneMobil: string): Promise<Zeile[]> {
  let r = await fetch(`${url}/rest/v1/${tabelle}?select=${mitMobil}&limit=100000`, { headers })
  if (!r.ok) r = await fetch(`${url}/rest/v1/${tabelle}?select=${ohneMobil}&limit=100000`, { headers })
  if (!r.ok) throw new Error(await r.text())
  return r.json()
}

export async function GET(req: NextRequest) {
  const role = await callerRole()
  if (!role || !ROLES.includes(role)) return NextResponse.json({ success: false, error: 'Nur Admin und Disposition.' }, { status: 403 })
  try {
    const nummer = (new URL(req.url).searchParams.get('nummer') || '').trim().slice(0, 40)
    if (!telefonSchluessel(nummer)) return NextResponse.json({ success: false, error: 'Bitte eine Telefonnummer angeben.' }, { status: 400 })

    const kunden = await lies('customers', 'id,name,city,phone,mobil', 'id,name,city,phone')
    const kontakte = await lies('customer_contacts', 'customer_id,name,phone,mobil', 'customer_id,name,phone')
    const treffer = new Map<string, { customer_id: string; kunde: string; ort: string; gefunden: string }>()
    for (const k of kunden) {
      if (gleicheNummer(k.phone, nummer) || gleicheNummer(k.mobil, nummer)) treffer.set(String(k.id), { customer_id: String(k.id), kunde: k.name || '', ort: k.city || '', gefunden: 'Kunde' })
    }
    const namen = new Map<string, Zeile>(kunden.map((k) => [String(k.id), k]))
    for (const c of kontakte) {
      const cid = String(c.customer_id)
      if (treffer.has(cid) || !(gleicheNummer(c.phone, nummer) || gleicheNummer(c.mobil, nummer))) continue
      const k = namen.get(cid)
      if (k) treffer.set(cid, { customer_id: String(k.id), kunde: k.name || '', ort: k.city || '', gefunden: `Ansprechpartner ${c.name || ''}`.trim() })
    }
    return NextResponse.json({ success: true, treffer: [...treffer.values()] })
  } catch (err) {
    return serverErrorResponse(err)
  }
}
