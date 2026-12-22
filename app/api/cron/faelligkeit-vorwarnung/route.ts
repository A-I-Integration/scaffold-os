import { NextRequest, NextResponse } from 'next/server'
import { pruefeCronAufruf } from '@/lib/cron-auth'
import { mailClient, mailVersandMoeglich } from '@/lib/mail-versand'
import { ladeBelegForderung } from '@/lib/forderung-server'
import { vorwarnBetreff, vorwarnHtml, vorwarnZiel, type VorwarnRechnung } from '@/lib/faelligkeit-vorwarnung'

// ============================================================
// SCAFFOLD OS – Cron: Frühwarnung vor Fälligkeit
// Täglich. Eine interne E-Mail an die Firmen-Adresse (company_settings.email), nicht an Kunden: offene Rechnungen, die in
// VORWARNUNG_TAGE Tagen fällig werden. Gutschriften und bereits Ausgeglichenes (offen = 0) fehlen. Ändert keine Rechnung.
// ============================================================

export const maxDuration = 60
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const heuteIso = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())

export async function GET(req: NextRequest) {
  const cronFehler = pruefeCronAufruf(req)
  if (cronFehler) return cronFehler
  const ergebnis = { faellig: [] as string[], versendet: false, grund: '' }
  try {
    const ziel = vorwarnZiel(heuteIso())
    const r = await fetch(`${url}/rest/v1/invoices?status=in.(offen,ueberfaellig)&invoice_type=neq.gutschrift&due_date=eq.${ziel}&select=*&limit=1000`, { headers })
    if (!r.ok) throw new Error(await r.text())
    const rechnungen = (await r.json()) as Record<string, unknown>[]
    const liste: VorwarnRechnung[] = []
    for (const inv of rechnungen) {
      const f = await ladeBelegForderung({ url, headers }, inv as never)
      if (f && f.offen > 0.004) liste.push({ nummer: String(inv.invoice_number ?? ''), kunde: String(inv.customer_name ?? ''), faellig: ziel, offen: f.offen })
    }
    ergebnis.faellig = liste.map((l) => l.nummer)
    if (liste.length === 0) { ergebnis.grund = 'nichts fällig'; return NextResponse.json({ success: true, ...ergebnis }) }

    const apiKey = process.env.RESEND_API_KEY
    if (!apiKey && !(await mailVersandMoeglich())) { ergebnis.grund = 'Kein E-Mail-Versand eingerichtet'; return NextResponse.json({ success: true, ...ergebnis }) }
    const cRes = await fetch(`${url}/rest/v1/company_settings?id=eq.00000000-0000-0000-0000-000000000001&select=email`, { headers })
    const empfaenger: string | undefined = cRes.ok ? (await cRes.json())?.[0]?.email : undefined
    if (!empfaenger || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(empfaenger)) { ergebnis.grund = 'keine Firmen-E-Mail in den Einstellungen hinterlegt'; return NextResponse.json({ success: true, ...ergebnis }) }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://scaffold-os.vercel.app'
    const { error: mailFehler } = await (await mailClient(apiKey, 'sonstiges')).emails.send({
      from: process.env.MAIL_FROM || 'SCAFFOLD OS <onboarding@resend.dev>',
      to: empfaenger,
      subject: vorwarnBetreff(liste.length),
      html: vorwarnHtml(liste, appUrl),
    })
    if (mailFehler) { ergebnis.grund = `Versand fehlgeschlagen: ${mailFehler.message}`; return NextResponse.json({ success: false, ...ergebnis }, { status: 502 }) }
    ergebnis.versendet = true
    return NextResponse.json({ success: true, ...ergebnis })
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : 'Fehler', ...ergebnis }, { status: 500 })
  }
}
