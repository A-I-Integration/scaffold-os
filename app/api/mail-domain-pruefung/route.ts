import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { absenderAdresse, befundeFuerDomain, domainAusAdresse } from '@/lib/mail-domain-pruefung-server'

// GET /api/mail-domain-pruefung?absender_id=… (optional, wie im Senden-Dialog: leer = Zuordnung, 'auto' = Automatisch, sonst Konto-ID)
// Antwort: { success, adresse, domain, befunde: [{ art, status, text }] }. Nur lesend (DNS), sperrt nichts. Nur Administrator und Disposition.
export const runtime = 'nodejs'

export async function GET(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const wahl = new URL(req.url).searchParams.get('absender_id') || undefined
    const adresse = await absenderAdresse(wahl)
    const domain = domainAusAdresse(adresse)
    const befunde = await befundeFuerDomain(domain)
    return NextResponse.json({ success: true, adresse: domain ? adresse : null, domain, befunde })
  } catch (err) {
    return serverErrorResponse(err, 'mail-domain-pruefung/GET')
  }
}
