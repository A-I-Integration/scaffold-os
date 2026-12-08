import { NextRequest, NextResponse } from 'next/server'
import { pruefeCronAufruf } from '@/lib/cron-auth'
import { neueErinnerungen, type PersonalFrist } from '@/lib/personal-fristen'
import { kategorieLabel } from '@/lib/firmen-dokumente'
import { mailClient, mailVersandMoeglich } from '@/lib/mail-versand'

// ============================================================
// SCAFFOLD OS – Cron: Erinnerung an ablaufende Unternehmensdokumente, 30 Tage vorher
// EINE interne Mail an company_settings.email. Je Dokument und Ablaufdatum nur einmal (Tabelle personal_erinnerungen,
// Schlüssel „firmendok:<id>“); erst nach erfolgreichem Versand wird als gesendet markiert. Neues Ablaufdatum = Erinnerung beginnt neu.
// Überfällige lösen keine Mail aus (sie stehen im Reiter rot).
// ============================================================

export const maxDuration = 60

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const heuteIso = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
const deutsch = (iso: string) => { const [j, m, t] = iso.split('-'); return `${t}.${m}.${j}` }
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string))
const tage = (von: string, bis: string) => Math.round((Date.parse(bis + 'T00:00:00Z') - Date.parse(von + 'T00:00:00Z')) / 86400000)

export async function GET(req: NextRequest) {
  const cronFehler = pruefeCronAufruf(req)
  if (cronFehler) return cronFehler
  const ergebnis = { faellig: 0, versendet: false, grund: '' }
  try {
    const heute = heuteIso()
    const lies = async (pfad: string) => { const r = await fetch(`${url}/rest/v1/${pfad}`, { headers }); if (!r.ok) throw new Error(await r.text()); return r.json() }
    let dok: { id: string; kategorie: string; bezeichnung: string; gueltig_bis: string }[]
    try { dok = await lies('firmen_dokumente?select=id,kategorie,bezeichnung,gueltig_bis&gueltig_bis=not.is.null') } catch { ergebnis.grund = 'Tabelle firmen_dokumente fehlt (SQL phase-159)'; return NextResponse.json({ success: true, ...ergebnis }) }
    const gesendet = (await lies('personal_erinnerungen?select=schluessel,gueltig_bis')) as { schluessel: string; gueltig_bis: string }[]
    const bekannt = new Set(gesendet.map((g) => `${g.schluessel}|${g.gueltig_bis}`))
    const fristen: PersonalFrist[] = dok.map((d) => ({ schluessel: `firmendok:${d.id}`, employee_id: '', mitarbeiter: kategorieLabel(d.kategorie), was: d.bezeichnung, gueltig_bis: d.gueltig_bis }))
    const faellig = neueErinnerungen(fristen, bekannt, heute)
    ergebnis.faellig = faellig.length
    if (faellig.length === 0) { ergebnis.grund = 'nichts fällig'; return NextResponse.json({ success: true, ...ergebnis }) }

    const apiKey = process.env.RESEND_API_KEY
    if (!apiKey && !(await mailVersandMoeglich())) { ergebnis.grund = 'Kein E-Mail-Versand eingerichtet'; return NextResponse.json({ success: true, ...ergebnis }) }
    const cRes = await fetch(`${url}/rest/v1/company_settings?id=eq.00000000-0000-0000-0000-000000000001&select=email`, { headers })
    const empfaenger: string | undefined = cRes.ok ? (await cRes.json())?.[0]?.email : undefined
    if (!empfaenger || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(empfaenger)) { ergebnis.grund = 'keine Firmen-E-Mail in den Einstellungen hinterlegt'; return NextResponse.json({ success: true, ...ergebnis }) }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://scaffold-os.vercel.app'
    const zeilen = faellig.map((f) => `<li><strong>${esc(f.mitarbeiter)}</strong>: ${esc(f.was)} läuft am <strong>${deutsch(f.gueltig_bis)}</strong> ab (in ${tage(heute, f.gueltig_bis)} Tagen)</li>`)
    const resend = await mailClient(apiKey, 'sonstiges')
    const { error: mailFehler } = await resend.emails.send({
      from: process.env.MAIL_FROM || 'SCAFFOLD OS <onboarding@resend.dev>',
      to: [empfaenger],
      subject: `Unternehmensdokumente: ${faellig.length} laufen in Kürze ab`,
      html: `<p>Bitte rechtzeitig erneuern lassen:</p><ul>${zeilen.join('')}</ul><p>Details unter <a href="${appUrl}/unternehmensdokumente">Unternehmensdokumente</a>. Nach der Erneuerung dort „Erneuern“ wählen und das neue Dokument hochladen.</p>`,
    })
    if (mailFehler) { ergebnis.grund = `Versand fehlgeschlagen: ${mailFehler.message}`; return NextResponse.json({ success: false, ...ergebnis }, { status: 502 }) }
    const markieren = await fetch(`${url}/rest/v1/personal_erinnerungen?on_conflict=schluessel,gueltig_bis`, {
      method: 'POST', headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(faellig.map((f) => ({ schluessel: f.schluessel, gueltig_bis: f.gueltig_bis }))),
    })
    if (!markieren.ok) throw new Error(await markieren.text())
    ergebnis.versendet = true
    return NextResponse.json({ success: true, ...ergebnis })
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : 'Fehler', ...ergebnis }, { status: 500 })
  }
}
