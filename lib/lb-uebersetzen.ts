// ============================================================
// SCAFFOLD OS – Positionstitel einer fremdsprachigen Ausschreibung ins Deutsche übersetzen
//
// Übersetzt wird nur der Titel je Position (kurz), nicht Mengen, Einheiten oder Nummern.
// Absicherung: Jede Zahl aus dem Original muss in der Übersetzung wieder stehen, sonst bleibt das Original
// stehen und die Position wird als „bitte prüfen“ markiert. Das Original bleibt immer erhalten.
// ============================================================

import { kiFetchMitRetry, KI_UEBERLASTET_MELDUNG } from '@/lib/ki-fetch'
import { kiApiKey, kiModell } from '@/lib/ki-claude'

export interface UebersetzbarePosition { nr: string; text: string }
export interface Uebersetzt { text: string; uebersetzt: boolean; pruefen?: boolean }

const zahlenIn = (s: string): string[] => (s.match(/\d+(?:[.,]\d+)?/g) || []).map((z) => z.replace(',', '.'))

/** Prüft die KI-Antwort gegen das Original; liefert je Position Text oder Original mit Prüfmarke. */
export function pruefeUebersetzung(positionen: UebersetzbarePosition[], antwort: unknown): Uebersetzt[] {
  const liste = Array.isArray((antwort as { uebersetzung?: unknown })?.uebersetzung) ? (antwort as { uebersetzung: unknown[] }).uebersetzung : []
  const nachIndex = new Map<number, string>()
  for (const x of liste) {
    const o = x as { i?: unknown; text?: unknown }
    if (Number.isInteger(o?.i) && typeof o?.text === 'string' && o.text.trim()) nachIndex.set(Number(o.i), o.text.replace(/\s+/g, ' ').trim().slice(0, 400))
  }
  return positionen.map((p, i) => {
    const de = nachIndex.get(i)
    if (!de) return { text: p.text, uebersetzt: false, pruefen: true }
    const zahlenDe = zahlenIn(de)
    const fehlt = zahlenIn(p.text).some((z) => !zahlenDe.includes(z))
    return fehlt ? { text: p.text, uebersetzt: false, pruefen: true } : { text: de, uebersetzt: true }
  })
}

export async function uebersetzePositionen(
  positionen: UebersetzbarePosition[], sprache: 'fr' | 'en',
): Promise<{ ok: true; ergebnis: Uebersetzt[] } | { ok: false; fehler: string }> {
  if (!positionen.length) return { ok: true, ergebnis: [] }
  const apiKey = kiApiKey()
  if (!apiKey) return { ok: false, fehler: 'Für die Übersetzung fehlt KI_API_KEY (Vercel → Environment Variables).' }
  const baseUrl = process.env.KI_BASE_URL || 'https://api.openai.com/v1'
  const quelle = sprache === 'fr' ? 'Französisch' : 'Englisch'
  const prompt = `Übersetze die folgenden Positionstitel einer Bau-Ausschreibung (Gerüstbau, Ingenieurbauwerke) aus dem ${quelle} ins Deutsche.
Regeln: Fachbegriffe des Gerüstbaus verwenden (z. B. échafaudage = Gerüst, ouvrage provisoire = Hilfsbauwerk / temporäre Konstruktion). Nur übersetzen, nichts ergänzen, nichts weglassen. Zahlen, Nummern und Abkürzungen in Klammern unverändert lassen. Keine Erklärungen.
Antworte NUR als JSON: {"uebersetzung":[{"i":0,"text":"…"}]} mit demselben i wie in der Liste.

${positionen.map((p, i) => `${i}: ${p.text.slice(0, 300)}`).join('\n')}`
  const res = await kiFetchMitRetry(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: kiModell('KI_MODEL', 'gpt-4o-mini'),
      messages: [{ role: 'user', content: prompt }], temperature: 0, max_tokens: 4000, response_format: { type: 'json_object' },
    }),
  })
  if (res.status === 429 || res.status === 503) return { ok: false, fehler: KI_UEBERLASTET_MELDUNG }
  if (!res.ok) return { ok: false, fehler: `Übersetzung fehlgeschlagen (${res.status}).` }
  try {
    const j = await res.json()
    return { ok: true, ergebnis: pruefeUebersetzung(positionen, JSON.parse(j.choices?.[0]?.message?.content || '{}')) }
  } catch {
    return { ok: false, fehler: 'Die Übersetzung konnte nicht gelesen werden.' }
  }
}
