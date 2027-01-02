import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { bewertePdfVersandFuerRechnung, ladeZahlungshinweise } from '@/lib/e-rechnung-pflicht-server'

// GET /api/e-rechnung-pflicht?invoice_number=… – darf diese Rechnung als „nur PDF“ versendet werden?
// Antwort: { success, fall: 'frei' | 'zustimmung' | 'verboten' | 'unbekannt', text, hinweise: string[] } (hinweise sperren nichts, z. B. fehlende IBAN). Der Versand-Dialog zeigt damit Hinweis und Sperre;
// die eigentliche Sperre sitzt zusätzlich in /api/email.
export async function GET(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const nr = new URL(req.url).searchParams.get('invoice_number')
    const erg = await bewertePdfVersandFuerRechnung(nr && nr.trim() ? nr.trim().slice(0, 60) : null)
    const hinweise = await ladeZahlungshinweise()
    return NextResponse.json({ success: true, fall: erg.fall, text: erg.text, zustimmungAm: erg.zustimmungAm ?? null, hinweise })
  } catch (err) {
    return serverErrorResponse(err, 'e-rechnung-pflicht/GET')
  }
}
