import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { kiRateLimitPruefen } from '@/lib/rate-limit'
import { kiFetchMitRetry, KI_UEBERLASTET_MELDUNG } from '@/lib/ki-fetch'
import { GERUEST_SYSTEME } from '@/lib/calculations/geruest-systeme'
import { kiApiKey, kiModell } from '@/lib/ki-claude'
import { kiGuard } from '@/lib/ki-schalter'

// ============================================================
// SCAFFOLD OS – Gerüst-Maker: Beschreibung in Worten → Werte für die vorhandenen Eingabefelder
//
// POST { text } → { success, roh } (Rohwerte der KI; geprüft wird im Browser mit pruefeMakerBeschreibung gegen die aktuelle Eingabe)
// Die KI erzeugt keine Geometrie und füllt nur, was im Text steht.
// ============================================================

const SYSTEME = GERUEST_SYSTEME.map((s) => `${s.id} = ${s.hersteller} ${s.systemName} (Breiten ${s.rahmenBreitenM.join('/')} m)`).join('\n')

const PROMPT = `Du liest die Beschreibung eines Gerüsts und füllst die Eingabefelder eines Gerüst-Makers. Antworte ausschließlich mit einem JSON-Objekt. Nimm nur Werte, die im Text stehen; fehlende Felder weglassen oder null. Nichts schätzen oder berechnen (Zentimeter in Meter umrechnen ist erlaubt).
Felder (alle optional):
- "system_id": eine id aus der Liste unten, nur wenn Hersteller/System genannt ist
- "breite_m": Gerüstbreite in Metern, nur wenn genannt
- "hoehe_m": Höhe in Metern (Gerüsthöhe oder Gebäudehöhe, wie genannt)
- "treppe": true oder false, nur wenn genannt
- GENAU EINE Grundform, nur wenn beschrieben:
  "rechteck": {"laenge_m": Zahl, "breite_m": Zahl} (Haus mit zwei Maßen)
  oder "seiten": [{"laenge_m": Zahl, "ecke": "aussen"|"innen", "geruest": true|false}] (Seite für Seite im Umlauf, Seite 1 = Vorderseite, mindestens 4)
  oder "rund": {"durchmesser_m": Zahl, "kanten": ganze Zahl oder null}
WICHTIG: Feldlängen („Felder à 3 m“, „1 Feld à 1 m“, „erst … dann am Ende …“) sind KEINE Seitenlängen. Sie gehören ausschließlich in "feldfolge" und niemals in "seiten" oder "rechteck". "seiten" und "rechteck" nur, wenn der Text die Maße des Gebäudes/der Wände nennt („12 m lang“, „Haus 12 × 8“). Nennt der Text nur eine Feldfolge, setze KEINE Grundform; der vorhandene Grundriss bleibt.
Beispiel: „Seite 1: 3 Felder à 3 m, am Ende 1 Feld à 1 m, Eckanker“ → {"feldfolge":[{"seite":1,"felder":[{"laenge_m":3,"anzahl":3}],"am_ende":[{"laenge_m":1,"anzahl":1}]}],"eckanker":true}
Beispiel: „Haus 12 × 8 m, Höhe 9 m“ → {"rechteck":{"laenge_m":12,"breite_m":8},"hoehe_m":9}
Zusätzlich optional:
- "feldfolge": [{"seite": ganze Zahl (Seite 1 = Vorderseite) oder "alle", "felder": [{"laenge_m": Zahl, "anzahl": ganze Zahl}], "am_ende": [{"laenge_m": Zahl, "anzahl": ganze Zahl}]}] – "felder" = Felder vom Anfang der Seite in der Reihenfolge des Textes; "am_ende" = Felder, die ausdrücklich am Ende/zum Schluss stehen sollen. Beliebige Längen sind erlaubt. Ohne Anzahl gilt 1. Beide Listen sind optional, mindestens eine ist nötig.
- "eckanker": true, wenn Eckanker oder „Anker pro Ecke“ verlangt wird
Wird etwas verlangt, das es in diesen Feldern nicht gibt, lass es weg. Ist die Beschreibung widersprüchlich oder gar nicht lesbar, antworte {"frage":"kurze Rückfrage auf Deutsch"}.
Systeme:
${SYSTEME}

Text:
`

export async function POST(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO_BAULEITER)
  if (!r.ok) return r.response
  try {
    const rl = await kiRateLimitPruefen(req, r.userId)
    if (!rl.ok) return rl.response
    const kiAus = await kiGuard()
    if (kiAus) return kiAus
    const body = await req.json().catch(() => ({}))
    const text = typeof body?.text === 'string' ? body.text.trim() : ''
    if (text.length < 5) return NextResponse.json({ success: false, grund: 'Bitte das Gerüst kurz beschreiben.' }, { status: 400 })
    if (text.length > 600) return NextResponse.json({ success: false, grund: 'Die Beschreibung ist zu lang (höchstens 600 Zeichen).' }, { status: 400 })

    const apiKey = kiApiKey()
    if (!apiKey) return NextResponse.json({ success: false, grund: 'KI_API_KEY fehlt (Vercel → Environment Variables).' }, { status: 400 })
    const baseUrl = process.env.KI_BASE_URL || 'https://api.openai.com/v1'
    const model = kiModell('KI_MODEL', 'gpt-4o-mini')

    const kiRes = await kiFetchMitRetry(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages: [{ role: 'user', content: PROMPT + text }], temperature: 0, max_tokens: 600, response_format: { type: 'json_object' } }),
    })
    if (!kiRes.ok) {
      if (kiRes.status === 429) return NextResponse.json({ success: false, grund: KI_UEBERLASTET_MELDUNG }, { status: 429 })
      return NextResponse.json({ success: false, grund: `KI-Fehler (${kiRes.status}).` }, { status: 502 })
    }
    const raw = (await kiRes.json()).choices?.[0]?.message?.content?.trim()
    if (!raw) return NextResponse.json({ success: false, grund: 'Die KI hat keine Antwort geliefert.' }, { status: 502 })
    let roh: unknown
    try { roh = JSON.parse(raw) } catch { return NextResponse.json({ success: false, grund: 'Die KI-Antwort war nicht lesbar. Bitte noch einmal versuchen.' }, { status: 502 }) }
    return NextResponse.json({ success: true, roh }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) { return serverErrorResponse(err, 'ki-maker-beschreibung POST') }
}
