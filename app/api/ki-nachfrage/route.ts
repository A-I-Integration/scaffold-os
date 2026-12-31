import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { kiRateLimitPruefen } from '@/lib/rate-limit'
import { kiFetchMitRetry } from '@/lib/ki-fetch'
import { kiApiKey, kiModell } from '@/lib/ki-claude'
import { kiIstAktiv } from '@/lib/ki-schalter'
import { nachfrageName, nachfragePrompt, nachfrageVorlage, pruefeNachfrageAntwortMitGrund } from '@/lib/nachfrage-entwurf'

// ============================================================
// SCAFFOLD OS – Nachfrage-Entwurf zu einem Angebot: POST { name, gueltigBis? } → { betreff, text, ki, hinweis? }
// Stufe 1 (Entwurf): es wird nichts versendet. Die KI bekommt nur Projektbezeichnung und Gültigkeitsdatum.
// Ist die KI aus oder nicht erreichbar, kommt die feste Vorlage zurück (ki: false).
// ============================================================

export async function POST(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const body = await req.json().catch(() => ({}))
    const eingabe = { projektName: nachfrageName(body?.name), gueltigBis: typeof body?.gueltigBis === 'string' ? body.gueltigBis : '' }
    const vorlage = nachfrageVorlage(eingabe)
    const antwort = (v: { betreff: string; text: string }, ki: boolean, hinweis?: string) =>
      NextResponse.json({ success: true, ...v, ki, ...(hinweis ? { hinweis } : {}) }, { headers: { 'Cache-Control': 'no-store' } })

    if (!(await kiIstAktiv())) return antwort(vorlage, false, 'KI ist ausgeschaltet – feste Vorlage.')
    const rl = await kiRateLimitPruefen(req, r.userId)
    if (!rl.ok) return antwort(vorlage, false, 'Zu viele KI-Anfragen – feste Vorlage.')
    const apiKey = kiApiKey()
    if (!apiKey) return antwort(vorlage, false, 'KI nicht eingerichtet – feste Vorlage.')

    const baseUrl = process.env.KI_BASE_URL || 'https://api.openai.com/v1'
    const model = kiModell('KI_MODEL', 'gpt-4o-mini')
    const kiRes = await kiFetchMitRetry(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages: [{ role: 'user', content: nachfragePrompt(eingabe) }], temperature: 0.4, max_tokens: 1000, response_format: { type: 'json_object' } }),
    })
    if (!kiRes.ok) {
      // Grund des Anbieters kurz mitgeben (nur Admin/Disposition erreichen diese Route), damit eine falsche KI-Einstellung erkennbar ist
      const grund = (await kiRes.text().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 220)
      return antwort(vorlage, false, `KI nicht erreichbar (Fehler ${kiRes.status}${grund ? ': ' + grund : ''}) – feste Vorlage.`)
    }
    let roh: unknown
    let inhalt = ''
    let rohAntwort = ''
    try { const j = await kiRes.json(); rohAntwort = JSON.stringify(j); inhalt = String(j?.choices?.[0]?.message?.content ?? ''); roh = JSON.parse(inhalt) } catch { roh = null }
    const geprueft = pruefeNachfrageAntwortMitGrund(roh, eingabe)
    if (!geprueft.ok) {
      const probe = (inhalt || rohAntwort).replace(/\s+/g, ' ').trim().slice(0, 200)
      return antwort(vorlage, false, `Die KI-Antwort war nicht brauchbar (${geprueft.grund}${probe ? '; Anfang: ' + probe : ''}) – feste Vorlage.`)
    }
    return antwort(geprueft.entwurf, true)
  } catch (err) { return serverErrorResponse(err, 'ki-nachfrage POST') }
}
