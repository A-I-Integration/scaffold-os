import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { serverErrorResponse } from '@/lib/auth'
import { uploadToken } from '@/lib/anhang-storage'
import { ANHANG_BUCKET, endung } from '@/lib/rechnung-anhang'
import { lbTypVonName } from '@/lib/lb-einlesen'
import { LV_MAX_BYTES, lvTempPfad } from '@/lib/lv-upload'

// ============================================================
// SCAFFOLD OS – große LV-Datei zum direkten Hochladen vorbereiten
// POST { name, size } → { pfad, token, bucket }. Der Browser lädt dann selbst in den privaten Speicher
// (umgeht das 4,5-MB-Limit pro Anfrage); danach liest /api/lb-einlesen die Datei von dort und löscht sie.
// ============================================================

const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  xml: 'application/xml',
}

export async function POST(req: NextRequest) {
  try {
    const { data: { user } } = await (await createClient()).auth.getUser()
    if (!user) return NextResponse.json({ success: false, error: 'Nicht eingeloggt' }, { status: 401 })
    const b = await req.json().catch(() => ({})) as { name?: unknown; size?: unknown }
    const name = typeof b.name === 'string' ? b.name.trim() : ''
    const size = Number(b.size)
    if (!name || !Number.isFinite(size) || size <= 0) return NextResponse.json({ success: false, error: 'Dateiname oder Größe fehlt.' }, { status: 400 })
    if (size > LV_MAX_BYTES) return NextResponse.json({ success: false, error: 'Datei zu groß (max. 15 MB).' }, { status: 400 })
    if (lbTypVonName(name) === 'unbekannt') {
      return NextResponse.json({ success: false, error: 'Dateityp nicht unterstützt. Erlaubt: PDF, GAEB (X83/X84/XML), Excel (xlsx).' }, { status: 400 })
    }
    const pfad = lvTempPfad(user.id, name, crypto.randomUUID())
    return NextResponse.json({ success: true, pfad, token: await uploadToken(pfad), bucket: ANHANG_BUCKET, mime: MIME[endung(name)] || 'application/octet-stream' })
  } catch (e) {
    return serverErrorResponse(e)
  }
}
