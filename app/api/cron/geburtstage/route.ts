import { NextRequest, NextResponse } from 'next/server'
import { pruefeCronAufruf } from '@/lib/cron-auth'
import { anstehendeGeburtstage, VORLAUF_TAGE } from '@/lib/geburtstage'

// ============================================================
// SCAFFOLD OS – Cron: Erinnerung an Geburtstage, 3 Tage vorher
// Aktive Mitarbeiter mit Geburtsdatum im Personalstamm. EINE interne Mail an company_settings.email, nie an Mitarbeiter oder Kunden.
// Die Mail nennt Name und Datum, kein Alter und kein Geburtsjahr. Je Mitarbeiter und Geburtstag nur einmal
// (Tabelle personal_erinnerungen, Schlüssel „geburtstag:<Mitarbeiter>“); erst nach erfolgreichem Versand wird als gesendet markiert.
// Läuft täglich (vercel.json). Fiel ein Lauf aus, wird der Geburtstag bis zum Tag selbst noch nachgemeldet.
// ============================================================

export const maxDuration = 60

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const heuteIso = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
const kurz = (iso: string) => { const [, m, t] = iso.split('-'); return `${t}.${m}.` }
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string))
const wann = (n: number) => (n === 0 ? 'heute' : n === 1 ? 'morgen' : `in ${n} Tagen`)

export async function GET(req: NextRequest) {
  const cronFehler = pruefeCronAufruf(req)
  if (cronFehler) return cronFehler

  const ergebnis = { anstehend: 0, versendet: false, grund: '' }
  try {
    const heute = heuteIso()
    const lies = async (pfad: string) => { const r = await fetch(`${url}/rest/v1/${pfad}`, { headers }); if (!r.ok) throw new Error(await r.text()); return r.json() }
    const [ma, personal, gesendet] = await Promise.all([
      lies('employees?select=id,first_name,last_name,status'),
      lies('employee_personal?select=employee_id,geburtsdatum&geburtsdatum=not.is.null'),
      lies('personal_erinnerungen?select=schluessel,gueltig_bis&schluessel=like.geburtstag:*'),
    ])
    const bekannt = new Set<string>((gesendet as { schluessel: string; gueltig_bis: string }[]).map((g) => `${g.schluessel}|${g.gueltig_bis}`))
    const anstehend = anstehendeGeburtstage(ma, personal, bekannt, heute, VORLAUF_TAGE)
    ergebnis.anstehend = anstehend.length
    if (anstehend.length === 0) { ergebnis.grund = 'nichts anstehend'; return NextResponse.json({ success: true, ...ergebnis }) }

    const apiKey = process.env.RESEND_API_KEY
    if (!apiKey) { ergebnis.grund = 'RESEND_API_KEY nicht konfiguriert'; return NextResponse.json({ success: true, ...ergebnis }) }
    const cRes = await fetch(`${url}/rest/v1/company_settings?id=eq.00000000-0000-0000-0000-000000000001&select=email`, { headers })
    const empfaenger: string | undefined = cRes.ok ? (await cRes.json())?.[0]?.email : undefined
    if (!empfaenger || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(empfaenger)) { ergebnis.grund = 'keine Firmen-E-Mail in den Einstellungen hinterlegt'; return NextResponse.json({ success: true, ...ergebnis }) }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://scaffold-os.vercel.app'
    const zeilen = anstehend.map((a) => `<li><strong>${esc(a.mitarbeiter)}</strong> hat am <strong>${kurz(a.datum)}</strong> Geburtstag (${wann(a.inTagen)})</li>`).join('')
    const betreff = anstehend.length === 1 ? `Geburtstag ${wann(anstehend[0].inTagen)}: ${anstehend[0].mitarbeiter}` : `${anstehend.length} Geburtstage in den nächsten Tagen`
    const { Resend } = await import('resend')
    const { error: mailFehler } = await new Resend(apiKey).emails.send({
      from: 'SCAFFOLD OS <onboarding@resend.dev>',
      to: empfaenger,
      subject: betreff,
      html: `<p>Bald ist Geburtstag:</p><ul>${zeilen}</ul><p>Ein Geschenk kannst du unter <a href="${appUrl}/mitarbeiter">Personal</a> in der Mitarbeiter-Akte im Reiter „Geschenke“ hinterlegen (Gutschein, Grußkarte; mit „Nächster Geburtstag“ erscheint es am Geburtstag im Zugang des Mitarbeiters).</p>`,
    })
    if (mailFehler) { ergebnis.grund = `Versand fehlgeschlagen: ${mailFehler.message}`; return NextResponse.json({ success: false, ...ergebnis }, { status: 502 }) }

    const markieren = await fetch(`${url}/rest/v1/personal_erinnerungen?on_conflict=schluessel,gueltig_bis`, {
      method: 'POST', headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(anstehend.map((a) => ({ schluessel: a.schluessel, gueltig_bis: a.datum }))),
    })
    if (!markieren.ok) throw new Error(await markieren.text())
    ergebnis.versendet = true
    return NextResponse.json({ success: true, ...ergebnis })
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : 'Fehler', ...ergebnis }, { status: 500 })
  }
}
