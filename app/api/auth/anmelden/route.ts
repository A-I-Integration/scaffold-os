import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { emailHash, pruefeSperre, FENSTER_MINUTEN } from '@/lib/anmeldeschutz'
import { loginKennung } from '@/lib/benutzername'

// ============================================================
// SCAFFOLD OS – Anmeldung über den Server (Phase 223)
//
// Ersetzt den direkten Aufruf von signInWithPassword im Browser, damit
//  • nach mehreren Fehlversuchen gesperrt werden kann und
//  • jede Anmeldung im Anmeldeprotokoll steht.
//
// Fällt die Datenbank-Tabelle aus (Migration phase-223 noch nicht
// eingespielt), wird NICHT gesperrt und die Anmeldung läuft normal weiter.
// Wichtig: Die Sperre gilt für diesen Weg. Wer das Supabase-Auth-Endpoint
// direkt anspricht, umgeht sie; dort greifen nur die Grenzen von Supabase.
// ============================================================

export const runtime = 'nodejs'

function dbConf() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return { url, headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` } }
}

function clientIp(req: NextRequest): string {
  return (req.headers.get('x-forwarded-for')?.split(',')[0] || req.headers.get('x-real-ip') || '').trim()
}

async function ladeFehlerzeiten(spalte: 'email_hash' | 'ip', wert: string): Promise<number[] | null> {
  const c = dbConf()
  if (!c || !wert) return []
  const seit = new Date(Date.now() - FENSTER_MINUTEN * 60_000).toISOString()
  try {
    const r = await fetch(
      `${c.url}/rest/v1/anmeldeprotokoll?select=zeit&ereignis=eq.fehler&${spalte}=eq.${encodeURIComponent(wert)}&zeit=gte.${encodeURIComponent(seit)}&limit=100`,
      { headers: c.headers, cache: 'no-store' },
    )
    if (!r.ok) return null // Tabelle fehlt o. ä. → nicht sperren
    const zeilen = (await r.json()) as { zeit: string }[]
    return zeilen.map(z => new Date(z.zeit).getTime())
  } catch {
    return null
  }
}

async function protokolliere(ereignis: 'erfolg' | 'fehler' | 'gesperrt', hash: string, ip: string, ua: string, userId?: string) {
  const c = dbConf()
  if (!c) return
  try {
    await fetch(`${c.url}/rest/v1/anmeldeprotokoll`, {
      method: 'POST',
      headers: { ...c.headers, Prefer: 'return=minimal' },
      body: JSON.stringify({ ereignis, email_hash: hash, ip: ip || null, user_agent: ua.slice(0, 300) || null, user_id: userId || null }),
    })
  } catch {
    // Protokoll darf die Anmeldung nie verhindern.
  }
}

export async function POST(req: NextRequest) {
  let body: { email?: string; password?: string }
  try { body = await req.json() } catch { return NextResponse.json({ ok: false, error: 'Ungültige Anfrage.' }, { status: 400 }) }
  // E-Mail oder Benutzername (wird zur internen Kennung)
  const email = loginKennung(body.email || '')
  const password = body.password || ''
  if (!email || !password) return NextResponse.json({ ok: false, error: 'E-Mail oder Benutzername und Passwort eingeben.' }, { status: 400 })

  const ip = clientIp(req)
  const ua = req.headers.get('user-agent') || ''
  const hash = emailHash(email)

  const [zeitenEmail, zeitenIp] = await Promise.all([ladeFehlerzeiten('email_hash', hash), ladeFehlerzeiten('ip', ip)])
  if (zeitenEmail && zeitenIp) {
    const s = pruefeSperre(zeitenEmail, zeitenIp)
    if (s.gesperrt) {
      await protokolliere('gesperrt', hash, ip, ua)
      return NextResponse.json(
        { ok: false, gesperrt: true, error: `Zu viele Fehlversuche. Bitte in ${s.wartenMinuten} Minuten erneut versuchen.` },
        { status: 429 },
      )
    }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error || !data.user) {
    await protokolliere('fehler', hash, ip, ua)
    return NextResponse.json({ ok: false, error: error?.message || 'Anmeldung fehlgeschlagen.' }, { status: 401 })
  }
  await protokolliere('erfolg', hash, ip, ua, data.user.id)
  return NextResponse.json({ ok: true })
}
