import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { kiRateLimitPruefen } from '@/lib/rate-limit'
import { kiFetchMitRetry, KI_UEBERLASTET_MELDUNG } from '@/lib/ki-fetch'
import { kiText } from '@/lib/ki-antwort'
import { kiApiKey, kiModell } from '@/lib/ki-claude'
import { kiGuard } from '@/lib/ki-schalter'

// ============================================================
// SCAFFOLD OS – Gerüst-Maker: Skizze oder Foto → Werte für die vorhandenen Eingabefelder
//
// POST { bild: "data:image/jpeg;base64,…" } → { success, roh }
// Die Bild-KI liest nur Beschriftungen ab (Seitenlängen, Höhe) und zitiert sie in "belege". Geprüft wird im Browser mit
// pruefeMakerSkizze: jede Zahl muss in den Belegen stehen, sonst wird nichts übernommen. Keine Geometrie, keine Schätzung.
// ============================================================

export const maxDuration = 60

const PROMPT = `Du liest eine Skizze oder ein Foto eines Gebäudegrundrisses (z. B. handgezeichnet) für einen Gerüst-Maker. Antworte ausschließlich mit einem JSON-Objekt.

STRENGE REGELN:
1. Übernimm NUR Zahlen, die als Beschriftung auf dem Bild stehen. Nichts schätzen, nichts messen, nichts ausrechnen, keine Summen, keine fehlende Seite aus anderen berechnen.
2. Jede Zahl, die du verwendest, steht zusätzlich wörtlich in "belege" (Liste der Beschriftungen, so wie sie auf dem Bild stehen, z. B. "12,50 m", "H 7 m", "800 cm").
3. Maße sind die Außenmaße des Hauses. Höhe nur, wenn sie beschriftet ist (Traufhöhe, Gebäudehöhe oder Gerüsthöhe).
4. Einheiten bleiben wie auf dem Bild (m, cm, mm); trage in den Feldern Meter ein (cm ÷ 100, mm ÷ 1000, nur die Einheit umrechnen). Steht keine Einheit da, sind es Meter.
5. Fehlt bei einer gezeichneten Seite die Beschriftung, lass das Feld weg und antworte stattdessen mit {"frage":"kurze Rückfrage auf Deutsch, welche Seite fehlt"}.
6. Ist das Bild nicht lesbar oder zeigt keinen Grundriss, antworte {"frage":"..."}.

Felder:
- GENAU EINE Grundform:
  "rechteck": {"laenge_m": Zahl, "breite_m": Zahl} – wenn das Haus ein Rechteck mit zwei beschrifteten Maßen ist
  oder "seiten": [{"laenge_m": Zahl, "ecke": "aussen"|"innen"}] – Seite für Seite im Umlauf (im Uhrzeigersinn, Start an der Vorderseite bzw. unten), mindestens 4; "ecke" ist die Ecke am ENDE der Seite: "innen" bei einer einspringenden Ecke (L-, U-Form), sonst "aussen"
- "hoehe_m": Zahl, nur wenn beschriftet
- "belege": ["…"]

Beispiel: Rechteck mit "10,00" an der langen und "6,50" an der kurzen Seite, "H = 8 m" → {"rechteck":{"laenge_m":10,"breite_m":6.5},"hoehe_m":8,"belege":["10,00","6,50","H = 8 m"]}`

const MAX_DATEN_ZEICHEN = 4_200_000 // ≈ 3 MB Bild; die Seite verkleinert vorher auf ≈ 1600 px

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
    if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(bild)) return NextResponse.json({ success: false, grund: 'Bitte ein Foto (JPG, PNG oder WebP) auswählen.' }, { status: 400 })
    if (bild.length > MAX_DATEN_ZEICHEN) return NextResponse.json({ success: false, grund: 'Das Bild ist zu groß. Bitte ein kleineres Foto wählen.' }, { status: 413 })

    const apiKey = kiApiKey()
    if (!apiKey) return NextResponse.json({ success: false, grund: 'KI_API_KEY fehlt (Vercel → Environment Variables).' }, { status: 400 })
    const baseUrl = process.env.KI_BASE_URL || 'https://api.openai.com/v1'
    const model = kiModell('KI_VISION_MODEL', 'mistral-small-latest')

    const kiRes = await kiFetchMitRetry(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: [{ type: 'text', text: PROMPT }, { type: 'image_url', image_url: { url: bild } }] }],
        temperature: 0, max_tokens: 2000, response_format: { type: 'json_object' },
      }),
    })
    if (!kiRes.ok) {
      if (kiRes.status === 429) return NextResponse.json({ success: false, grund: KI_UEBERLASTET_MELDUNG }, { status: 429 })
      return NextResponse.json({ success: false, grund: `KI-Fehler (${kiRes.status}).` }, { status: 502 })
    }
    const raw = kiText((await kiRes.json()).choices?.[0]?.message?.content).trim()
    if (!raw) return NextResponse.json({ success: false, grund: 'Die KI hat keine Antwort geliefert.' }, { status: 502 })
    let roh: unknown
    try { roh = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, '')) } catch { return NextResponse.json({ success: false, grund: 'Die KI-Antwort war nicht lesbar. Bitte noch einmal versuchen.' }, { status: 502 }) }
    return NextResponse.json({ success: true, roh }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) { return serverErrorResponse(err, 'ki-maker-skizze POST') }
}
