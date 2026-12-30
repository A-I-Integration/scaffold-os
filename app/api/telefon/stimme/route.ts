import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { kiGuard } from '@/lib/ki-schalter'
import { kiRateLimitPruefen } from '@/lib/rate-limit'
import { ansageFuer, leseRegeln } from '@/lib/telefon-regeln'
import { firmenName } from '@/lib/telefon-server'

// ============================================================
// SCAFFOLD OS – Telefon: Hörprobe der Ansage (nur Admin)
// POST { regeln } → spricht die Ansage mit der gewählten Stimme (Mistral Voxtral TTS), Antwort { audio: base64 mp3 }.
// Gesprochen wird nur die Ansage (Begrüßung, Datenschutz, Notruf, Menü). Sie wird nicht gespeichert.
// Doku: docs.mistral.ai/studio/audio/text-to-speech
// ============================================================

const fehler = (error: string, status = 400) => NextResponse.json({ success: false, error }, { status })

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!rolle.ok) return rolle.response
  if (rolle.role !== 'admin') return fehler('Nur Admin.', 403)
  const rl = await kiRateLimitPruefen(req, rolle.userId)
  if (!rl.ok) return rl.response
  const kiAus = await kiGuard()
  if (kiAus) return kiAus

  const apiKey = process.env.KI_API_KEY
  if (!apiKey) return fehler('KI_API_KEY fehlt (Vercel → Environment Variables).')
  const baseUrl = process.env.KI_BASE_URL || 'https://api.mistral.ai/v1'
  // Den Schlüssel eines anderen Anbieters nie an Mistral schicken und umgekehrt
  if (!/^https:\/\/api\.mistral\.ai\//.test(baseUrl)) return fehler('Die Hörprobe braucht Mistral als KI-Anbieter (KI_BASE_URL zeigt woanders hin).')

  try {
    const b = (await req.json().catch(() => null)) as { regeln?: unknown } | null
    const r = leseRegeln(b?.regeln)
    const res = await fetch(`${baseUrl.replace(/\/$/, '')}/audio/speech`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: process.env.KI_TTS_MODEL || 'voxtral-mini-tts-3-0', input: ansageFuer(r, await firmenName()), voice_id: r.stimme, response_format: 'mp3' }),
      signal: AbortSignal.timeout(45_000),
    })
    if (!res.ok) {
      console.error('telefon/stimme', res.status, (await res.text().catch(() => '')).slice(0, 500))
      return fehler(`Mistral hat die Hörprobe abgelehnt (Fehler ${res.status}).`, 502)
    }
    const audio = (await res.json())?.audio_data
    if (typeof audio !== 'string' || !audio) return fehler('Mistral hat keinen Ton zurückgegeben.', 502)
    return NextResponse.json({ success: true, audio })
  } catch (err) { return serverErrorResponse(err, 'telefon/stimme') }
}
