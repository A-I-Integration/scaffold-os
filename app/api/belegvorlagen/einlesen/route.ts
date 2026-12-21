import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { kiRateLimitPruefen } from '@/lib/rate-limit'
import { kiFetchMitRetry, KI_UEBERLASTET_MELDUNG } from '@/lib/ki-fetch'
import { kiApiKey, kiModell } from '@/lib/ki-claude'
import { normalisiereVorlage, PLATZHALTER, VORLAGE_ARTEN, VORLAGE_ART_LABEL, type VorlageArt } from '@/lib/belegvorlage-maker'
import { kiGuard } from '@/lib/ki-schalter'

// ============================================================
// SCAFFOLD OS – Belegvorlage aus einer hochgeladenen Datei übernehmen (nur Admin)
//
// POST { art, text } → { success, vorlage }
// „text“ ist der im Browser gelesene Text der PDF (die Datei selbst wird nicht hochgeladen und nicht gespeichert).
// Die KI zerlegt den Text in die Bausteine der Vorlage und ersetzt Beispielwerte durch Platzhalter. Gespeichert wird hier nichts:
// das Ergebnis landet im Formular, wird dort geprüft und erst mit „Speichern“ übernommen.
// ============================================================

const PROMPT = (art: VorlageArt) => `Du bekommst den Text eines Geschäftsdokuments einer Gerüstbaufirma (Art: ${VORLAGE_ART_LABEL[art]}). Daraus wird eine wiederverwendbare Vorlage. Antworte ausschließlich mit einem JSON-Objekt mit genau diesen Feldern:
- "einleitung": der Fließtext zwischen Anrede und Positionstabelle, wörtlich, Absätze mit \\n\\n getrennt. Die Anrede selbst gehört nicht dazu.
- "hinweise": Liste von {"titel": Überschrift oder "", "text": wörtlicher Text} für alle Hinweis-, Bedingungs- und Rechtstexte NACH der Tabelle und den Summen, in der Reihenfolge des Dokuments. Aufzählungen bleiben als Zeilen mit „· “ am Anfang erhalten.
- "schluss": Dank- und Schlusssätze (ohne die Grußzeile „Mit freundlichen Grüßen“ und ohne Firmenname).
- "hervorgehoben": ein Satz, der den Empfänger zu etwas auffordert (z. B. unterschrieben zurücksenden), sonst "".
- "fusshinweis": eine letzte Hinweiszeile nach der Grußformel (z. B. Verweis auf Paragrafen), sonst "".
- "sachbearbeiter": die Zeilen mit Sachbearbeiter-/Projektleiter-Bezeichnungen rechts oben, je Zeile ein Eintrag mit \\n getrennt, sonst "".
- "schalter": {"aufAbschlaege": true wenn Zeilen „Auf-/Abschläge“ vorkommen, "abzueglichRechnungen": true wenn eine Tabelle „Abzüglich Rechnungen“ vorkommt, "zahlungsaufstellung": true wenn eine „Rechnungs- und Zahlungsaufstellung“ vorkommt, "unterschrift": true wenn eine Unterschriftszeile für den Empfänger vorkommt}
Regeln:
- Texte wörtlich übernehmen, nichts ergänzen, nichts umformulieren, Rechtschreibung nicht ändern.
- NICHT übernehmen: Briefkopf, Anschrift, Bankverbindung, Steuernummern, Geschäftsführer, Telefon, Seitenzahlen, Positionszeilen, Beträge, Summenzeilen, Tabelleninhalte.
- Beispielwerte durch Platzhalter ersetzen, nur diese sind erlaubt: ${PLATZHALTER.map((p) => `{${p}}`).join(', ')}. Namen von Personen und Firmen des Empfängers → {kunde}; der Firmenname des Absenders im Fließtext → {firmenname}.
- Fehlt ein Baustein, ist das Feld "" bzw. die Liste leer.

Text des Dokuments:
`

export async function POST(req: NextRequest) {
  const r = await pruefeRolle(['admin'])
  if (!r.ok) return r.response
  try {
    const rl = await kiRateLimitPruefen(req, r.userId)
    if (!rl.ok) return rl.response
    const kiAus = await kiGuard()
    if (kiAus) return kiAus
    const body = await req.json().catch(() => ({}))
    const art = body?.art as VorlageArt
    if (!(VORLAGE_ARTEN as readonly string[]).includes(art)) return NextResponse.json({ success: false, error: 'Dokumentart ungültig.' }, { status: 400 })
    const text = typeof body?.text === 'string' ? body.text.replace(/\u0000/g, '').trim() : ''
    if (text.length < 40) return NextResponse.json({ success: false, error: 'In der Datei wurde kein lesbarer Text gefunden. Gescannte Dokumente (Bild ohne Text) können nicht übernommen werden.' }, { status: 400 })
    if (text.length > 40000) return NextResponse.json({ success: false, error: 'Die Datei enthält zu viel Text (höchstens 40.000 Zeichen).' }, { status: 400 })

    const apiKey = kiApiKey()
    if (!apiKey) return NextResponse.json({ success: false, error: 'KI_API_KEY fehlt (Vercel → Environment Variables).' }, { status: 400 })
    const baseUrl = process.env.KI_BASE_URL || 'https://api.openai.com/v1'
    const model = kiModell('KI_MODEL', 'gpt-4o-mini')
    const kiRes = await kiFetchMitRetry(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages: [{ role: 'user', content: PROMPT(art) + text }], temperature: 0, max_tokens: 6000, response_format: { type: 'json_object' } }),
    })
    if (!kiRes.ok) {
      if (kiRes.status === 429) return NextResponse.json({ success: false, error: KI_UEBERLASTET_MELDUNG }, { status: 429 })
      return NextResponse.json({ success: false, error: `KI-Fehler (${kiRes.status}).` }, { status: 502 })
    }
    const antwort = await kiRes.json()
    const raw = antwort.choices?.[0]?.message?.content?.trim()
    if (!raw) return NextResponse.json({ success: false, error: 'Die KI hat keine Antwort geliefert.' }, { status: 502 })
    if (antwort.choices?.[0]?.finish_reason === 'length') return NextResponse.json({ success: false, error: 'Das Dokument ist zu lang für die Übernahme in einem Schritt. Bitte die Texte von Hand einfügen.' }, { status: 502 })
    let roh: unknown
    try { roh = JSON.parse(raw) } catch { return NextResponse.json({ success: false, error: 'Die KI-Antwort war nicht lesbar. Bitte noch einmal versuchen.' }, { status: 502 }) }
    return NextResponse.json({ success: true, vorlage: normalisiereVorlage(roh) }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) { return serverErrorResponse(err, 'belegvorlagen/einlesen POST') }
}
