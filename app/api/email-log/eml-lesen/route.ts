import { NextRequest, NextResponse } from 'next/server'
import { simpleParser } from 'mailparser'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { ABLAGE_MAX_BYTE, ABLAGE_MAX_TEXT } from '@/lib/mail-ablegen'

// ============================================================
// SCAFFOLD OS – Mail-Datei (.eml) lesen, um sie am Auftrag abzulegen
// POST { emlBase64 } → { betreff, von, an, datum, text, anhaenge }
// Nur Lesen: es wird nichts gespeichert. Büro (Admin + Disposition).
// ============================================================

const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!rolle.ok) return rolle.response
  try {
    const body = await req.json().catch(() => null) as { emlBase64?: unknown } | null
    const b64 = typeof body?.emlBase64 === 'string' ? body.emlBase64 : ''
    if (!b64) return fehler('Keine Mail-Datei übergeben.')
    if (b64.length > Math.ceil(ABLAGE_MAX_BYTE * 1.4)) return fehler('Die Mail-Datei ist zu groß (höchstens 10 MB).')
    const roh = Buffer.from(b64, 'base64')
    if (roh.length === 0 || roh.length > ABLAGE_MAX_BYTE) return fehler('Die Mail-Datei ist leer oder zu groß (höchstens 10 MB).')
    const m = await simpleParser(roh)
    const adr = (a: unknown) => {
      const liste = Array.isArray(a) ? a : a ? [a] : []
      return liste.flatMap((x: any) => x?.value || []).map((v: any) => ({ name: v.name || '', adresse: v.address || '' }))
    }
    const text = (m.text || (m.html ? String(m.html).replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n').replace(/<[^>]+>/g, '') : '') || '').trim()
    return NextResponse.json({
      success: true,
      betreff: m.subject || '',
      von: adr(m.from)[0] || null,
      an: adr(m.to),
      datum: m.date ? m.date.toISOString() : null,
      text: text.slice(0, ABLAGE_MAX_TEXT),
      anhaenge: (m.attachments || []).map((a) => a.filename || 'Anhang'),
    })
  } catch (err) {
    return serverErrorResponse(err)
  }
}
