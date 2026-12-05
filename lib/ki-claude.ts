// ============================================================
// SCAFFOLD OS – Claude (Anthropic) als Bildmodell
//
// Alle KI-Aufrufe der App sprechen das OpenAI-/Mistral-Format
// (/chat/completions). Claude nutzt die Messages-API
// (/v1/messages) mit anderem Aufbau. Dieser Baustein übersetzt
// Anfrage und Antwort, sodass die bestehenden Stellen unverändert
// bleiben: Wird als Modell ein Name mit "claude-" eingestellt
// (z. B. KI_VISION_MODEL=claude-sonnet-5-5), geht der Aufruf an
// Anthropic. Dafür braucht es ANTHROPIC_API_KEY.
//
// Gleiche Logik steht in workers/ki/index.js (eigenständiger
// Node-Dienst auf dem Hetzner-Server, kann lib/ nicht importieren).
// ============================================================

export const CLAUDE_URL = 'https://api.anthropic.com/v1/messages'
export const CLAUDE_VERSION = '2023-06-01'

export function istClaudeModell(model: unknown): boolean {
  return typeof model === 'string' && model.startsWith('claude-')
}

type OpenAiTeil = { type?: string; text?: string; image_url?: { url?: string } }

function teilZuClaude(teil: unknown): Record<string, unknown> | null {
  if (typeof teil === 'string') return { type: 'text', text: teil }
  if (!teil || typeof teil !== 'object') return null
  const t = teil as OpenAiTeil
  if (t.type === 'text' && typeof t.text === 'string') return { type: 'text', text: t.text }
  if (t.type === 'image_url' && typeof t.image_url?.url === 'string') {
    const url = t.image_url.url
    const daten = url.match(/^data:([^;]+);base64,([\s\S]*)$/)
    if (daten) return { type: 'image', source: { type: 'base64', media_type: daten[1], data: daten[2] } }
    return { type: 'image', source: { type: 'url', url } }
  }
  return null
}

/** OpenAI-Format-Body (JSON-Text) -> Messages-API-Body (JSON-Text). */
export function zuClaudeBody(openAiBody: string): string {
  const b = JSON.parse(openAiBody)
  const system: string[] = []
  const messages: { role: string; content: unknown }[] = []
  for (const m of Array.isArray(b.messages) ? b.messages : []) {
    if (!m) continue
    if (m.role === 'system') {
      system.push(typeof m.content === 'string' ? m.content : (Array.isArray(m.content) ? m.content.map((t: OpenAiTeil) => t?.text ?? '').join('') : ''))
      continue
    }
    const inhalt = typeof m.content === 'string'
      ? m.content
      : (Array.isArray(m.content) ? m.content.map(teilZuClaude).filter(Boolean) : '')
    messages.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content: inhalt })
  }
  if (b.response_format?.type === 'json_object') {
    system.push('Antworte ausschließlich mit einem gültigen JSON-Objekt, ohne Text davor oder danach und ohne Markdown-Codeblock.')
  }
  const out: Record<string, unknown> = {
    model: b.model,
    max_tokens: typeof b.max_tokens === 'number' ? b.max_tokens : 4096,
    messages,
  }
  if (system.length) out.system = system.join('\n\n')
  // temperature wird bewusst nicht weitergegeben (neuere Claude-Modelle begrenzen sie).
  return JSON.stringify(out)
}

/** Aus Text das JSON-Objekt herausschneiden (Claude setzt es manchmal in ```json-Zäune). */
export function jsonAusText(text: string): string {
  const von = text.indexOf('{')
  const bis = text.lastIndexOf('}')
  return von >= 0 && bis > von ? text.slice(von, bis + 1) : text
}

/** Messages-API-Antwort -> OpenAI-Antwortform (choices[0].message.content / finish_reason / usage). */
export function vonClaudeAntwort(antwort: any, jsonErwartet: boolean): Record<string, unknown> {
  const teile: any[] = Array.isArray(antwort?.content) ? antwort.content : []
  let text = teile.filter((t) => t && t.type === 'text' && typeof t.text === 'string').map((t) => t.text).join('')
  if (jsonErwartet) text = jsonAusText(text)
  const grund = antwort?.stop_reason === 'max_tokens' ? 'length' : 'stop'
  return {
    id: antwort?.id,
    model: antwort?.model,
    choices: [{ index: 0, finish_reason: grund, message: { role: 'assistant', content: text } }],
    usage: antwort?.usage
      ? { prompt_tokens: antwort.usage.input_tokens, completion_tokens: antwort.usage.output_tokens }
      : undefined,
  }
}


// ------------------------------------------------------------
// Schlüssel und Modell: nur Claude
// ------------------------------------------------------------
export const CLAUDE_STANDARD_MODELL = 'claude-sonnet-5-5'

/** Schlüssel für alle KI-Aufrufe: KI_API_KEY, sonst ANTHROPIC_API_KEY (zur Abwärtskompatibilität beide erlaubt). */
export function kiApiKey(): string | undefined {
  return process.env.KI_API_KEY || process.env.ANTHROPIC_API_KEY || undefined
}

/** Anthropic-Schlüssel für Claude-Aufrufe (ANTHROPIC_API_KEY bevorzugt, sonst KI_API_KEY). */
export function claudeApiKey(): string | undefined {
  return process.env.ANTHROPIC_API_KEY || process.env.KI_API_KEY || undefined
}

/**
 * Modellname je Einsatz. Ist die Variable gesetzt, gilt sie. Sonst: sobald ein Claude-Schlüssel
 * hinterlegt ist, Claude; erst ohne jeden Schlüssel der bisherige Standard.
 */
export function kiModell(variable: 'KI_MODEL' | 'KI_VISION_MODEL' | 'KI_OCR_MODEL', alterStandard: string): string {
  const v = process.env[variable]
  if (v) return v
  const fallback = process.env.KI_MODEL
  if (variable !== 'KI_MODEL' && fallback && istClaudeModell(fallback)) return fallback
  return kiApiKey() ? CLAUDE_STANDARD_MODELL : alterStandard
}

/** Texterkennung: OCR-Anfrage (Mistral-Format) -> Messages-API-Body mit PDF als Dokument. */
export function zuClaudeOcrBody(ocrBody: string): string {
  const b = JSON.parse(ocrBody)
  const url: string = b?.document?.document_url ?? ''
  const daten = url.match(/^data:([^;]+);base64,([\s\S]*)$/)
  const quelle = daten
    ? { type: 'base64', media_type: daten[1], data: daten[2] }
    : { type: 'url', url }
  return JSON.stringify({
    model: b.model,
    max_tokens: 16000,
    system: 'Du bist eine Texterkennung. Gib den gesamten Text des Dokuments originalgetreu als Markdown wieder, Tabellen als Markdown-Tabellen. Nichts erfinden, nichts zusammenfassen, nichts auslassen. Beginne jede Seite mit einer eigenen Zeile "=== Seite N ===".',
    messages: [{ role: 'user', content: [
      { type: 'document', source: quelle },
      { type: 'text', text: 'Lies das Dokument vollständig aus.' },
    ] }],
  })
}

/** Messages-API-Antwort -> OCR-Antwortform { pages: [{ markdown }] }. */
export function vonClaudeOcrAntwort(antwort: any): { pages: { markdown: string }[] } {
  const teile: any[] = Array.isArray(antwort?.content) ? antwort.content : []
  const text = teile.filter((t) => t && t.type === 'text' && typeof t.text === 'string').map((t) => t.text).join('')
  const stuecke = text.split(/^=== Seite \d+ ===\s*$/m).map((x) => x.trim()).filter(Boolean)
  return { pages: (stuecke.length ? stuecke : (text.trim() ? [text.trim()] : [])).map((markdown) => ({ markdown })) }
}
