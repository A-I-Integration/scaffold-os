import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { kiRateLimitPruefen } from '@/lib/rate-limit'
import { kiFetchMitRetry, KI_UEBERLASTET_MELDUNG } from '@/lib/ki-fetch'
import { kiText } from '@/lib/ki-antwort'
import { kiApiKey, kiModell } from '@/lib/ki-claude'
import { kiGuard } from '@/lib/ki-schalter'
import { pruefeFeldmassAntwort } from '@/lib/feldmass-lesen'

// ============================================================
// SCAFFOLD OS – Feldmaß-Blatt lesen (Foto oder PDF-Seite als Bild)
//
// POST { bild: "data:image/jpeg;base64,…" } → { seiten: [...], hinweise: [...] }
// Die KI liest nur Zahlen vom Blatt. Es wird nichts gespeichert. Die Prüfung (Plausibilität, Gegenprobe der Fläche)
// und die Übernahme laufen im Browser, erst nach Bestätigung durch den Nutzer (lib/feldmass-lesen.ts).
// ============================================================

const BILD_RE = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/
const MAX_ZEICHEN = 5_500_000 // ca. 4 MB Bild; der Browser verkleinert vorher

const PROMPT = `Du liest ein handgeschriebenes oder gedrucktes Gerüst-Aufmaßblatt nach Feldmaß aus einem Foto. Je Seite des Gebäudes (z. B. Straßenseite, Rechte Seite, Linke Seite, Rückseite) steht jedes Feld in einer eigenen Zeile als „Feldbreite × Höhe = Fläche“. Dazu können Konsolen in laufenden Metern (lfm) stehen. Antworte AUSSCHLIESSLICH als JSON-Objekt:
{"seiten": [{"name": "<Name der Seite wörtlich vom Blatt>", "felder": [{"breite": <Meter als Zahl>, "hoehe": <Meter als Zahl>, "flaeche": <m² wörtlich vom Blatt oder null>}], "konsolen": [{"bezeichnung": "<z. B. Konsole groß>", "anzahl": <ganze Zahl>, "breite": <Meter je Feld als Zahl>, "lfm": <lfm wörtlich vom Blatt oder null>}]}], "hinweis": "<kurzer Hinweis, wenn etwas unleserlich oder mehrdeutig war, sonst null>"}
Regeln: Nur was auf dem Bild wirklich lesbar steht. Nichts raten, nichts ausrechnen, nichts ergänzen. Zahlen mit Punkt als Dezimaltrenner. Steht die Fläche nicht oder unleserlich da: flaeche null. Eine unleserliche Zeile weglassen und im Hinweis nennen. Reihenfolge der Zeilen wie auf dem Blatt. Notizen wie „H = letzter Belag + 2,00 m“ gehören nicht in felder. Kein Text außerhalb des JSON.`

export async function POST(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO_BAULEITER)
  if (!r.ok) return r.response
  try {
    const rl = await kiRateLimitPruefen(req, r.userId)
    if (!rl.ok) return rl.response
    const kiAus = await kiGuard()
    if (kiAus) return kiAus
    const body = await req.json().catch(() => ({}))
    const bild = typeof body?.bild === 'string' ? body.bild : ''
    if (!BILD_RE.test(bild)) return NextResponse.json({ success: false, error: 'Bitte ein Foto (JPEG, PNG oder WebP) hochladen.' }, { status: 400 })
    if (bild.length > MAX_ZEICHEN) return NextResponse.json({ success: false, error: 'Das Foto ist zu groß.' }, { status: 413 })

    const apiKey = kiApiKey()
    if (!apiKey) return NextResponse.json({ success: false, error: 'KI_API_KEY fehlt (Vercel → Environment Variables).' }, { status: 400 })
    const baseUrl = process.env.KI_BASE_URL || 'https://api.openai.com/v1'
    const model = kiModell('KI_VISION_MODEL', 'mistral-small-latest')

    const kiRes = await kiFetchMitRetry(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages: [{ role: 'user', content: [{ type: 'text', text: PROMPT }, { type: 'image_url', image_url: { url: bild } }] }], temperature: 0, max_tokens: 6000, response_format: { type: 'json_object' } }),
    })
    if (!kiRes.ok) {
      if (kiRes.status === 429) return NextResponse.json({ success: false, error: KI_UEBERLASTET_MELDUNG }, { status: 429 })
      return NextResponse.json({ success: false, error: `KI-Fehler (${kiRes.status}). Ist ein Bild-Modell (KI_VISION_MODEL) eingestellt?` }, { status: 502 })
    }
    const raw = kiText((await kiRes.json()).choices?.[0]?.message?.content).trim()
    if (!raw) return NextResponse.json({ success: false, error: 'Die KI hat keine Antwort geliefert.' }, { status: 502 })
    let roh: unknown
    try { roh = JSON.parse(raw) } catch { return NextResponse.json({ success: false, error: 'Die KI-Antwort war nicht lesbar. Bitte ein schärferes Foto versuchen.' }, { status: 502 }) }

    const blatt = pruefeFeldmassAntwort(roh)
    return NextResponse.json({ success: true, seiten: blatt.seiten, hinweise: blatt.hinweise }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) { return serverErrorResponse(err, 'ki-feldmass-lesen POST') }
}
