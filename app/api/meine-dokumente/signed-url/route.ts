import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { geschenkSichtbar } from '@/lib/geburtstage'

// GET ?id=<employee_documents.id>[&download=1] → kurzlebige (60 s) signierte URL, nur für ein eigenes, freigegebenes Dokument.

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent', 'bauleiter', 'mitarbeiter', 'lager'])
  if (!rolle.ok) return rolle.response
  const params = new URL(req.url).searchParams
  const id = params.get('id') || ''
  if (!UUID.test(id)) return NextResponse.json({ success: false, error: 'id erforderlich' }, { status: 400 })
  try {
    const m = await fetch(`${url}/rest/v1/employees?user_id=eq.${rolle.userId}&select=id`, { headers })
    if (!m.ok) throw new Error(await m.text())
    const ids: string[] = (await m.json()).map((e: { id: string }) => e.id)
    const nichtGefunden = NextResponse.json({ success: false, error: 'Nicht gefunden.' }, { status: 404 })
    if (!ids.length) return nichtGefunden
    const lese = (felder: string) => fetch(`${url}/rest/v1/employee_documents?id=eq.${id}&employee_id=in.(${ids.join(',')})&fuer_mitarbeiter=eq.true&select=${felder}`, { headers })
    // „sichtbar ab“ gibt es erst nach dem SQL phase-179
    let res = await lese('file_path,file_name,sichtbar_ab')
    if (!res.ok) res = await lese('file_path,file_name')
    if (!res.ok) return nichtGefunden
    const doc = (await res.json())[0]
    if (!doc?.file_path) return nichtGefunden
    // Ein Geschenk ist vor dem eingetragenen Tag auch per Link nicht abrufbar
    if (!geschenkSichtbar(doc.sichtbar_ab, new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date()))) return nichtGefunden
    const sign = await fetch(`${url}/storage/v1/object/sign/employee-documents/${doc.file_path}`, {
      method: 'POST', headers,
      body: JSON.stringify(params.get('download') === '1' ? { expiresIn: 60, download: doc.file_name } : { expiresIn: 60 }),
    })
    if (!sign.ok) throw new Error(await sign.text())
    return NextResponse.json({ success: true, url: `${url}/storage/v1${(await sign.json()).signedURL}`, file_name: doc.file_name })
  } catch (err) {
    return serverErrorResponse(err, 'meine-dokumente/signed-url')
  }
}
