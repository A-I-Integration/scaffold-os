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
