import { describe, it, expect } from 'vitest'
import { istClaudeModell, zuClaudeBody, vonClaudeAntwort, jsonAusText, kiModell, kiApiKey, claudeApiKey, zuClaudeOcrBody, vonClaudeOcrAntwort } from '../ki-claude'
import { afterEach } from 'vitest'

const anfrage = (extra: Record<string, unknown> = {}) => JSON.stringify({
  model: 'claude-sonnet-5-5',
  messages: [{ role: 'user', content: [
    { type: 'text', text: 'Analysiere' },
    { type: 'image_url', image_url: { url: 'https://x.supabase.co/storage/v1/object/public/project-media/a.jpg' } },
    { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } },
  ] }],
  temperature: 0.2, max_tokens: 6000, response_format: { type: 'json_object' }, ...extra,
})

describe('Claude-Übersetzung', () => {
  it('erkennt Claude-Modelle', () => {
    expect(istClaudeModell('claude-sonnet-5-5')).toBe(true)
    expect(istClaudeModell('mistral-small-latest')).toBe(false)
    expect(istClaudeModell(undefined)).toBe(false)
  })
  it('übersetzt Text, Bild-Link und Base64-Bild', () => {
    const b = JSON.parse(zuClaudeBody(anfrage()))
    expect(b.model).toBe('claude-sonnet-5-5')
    expect(b.max_tokens).toBe(6000)
    expect(b.temperature).toBeUndefined()
    expect(b.messages[0].content[0]).toEqual({ type: 'text', text: 'Analysiere' })
    expect(b.messages[0].content[1]).toEqual({ type: 'image', source: { type: 'url', url: 'https://x.supabase.co/storage/v1/object/public/project-media/a.jpg' } })
    expect(b.messages[0].content[2]).toEqual({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } })
    expect(b.system).toMatch(/gültigen JSON/)
  })
  it('System-Nachricht wandert in das system-Feld', () => {
    const b = JSON.parse(zuClaudeBody(JSON.stringify({ model: 'claude-sonnet-5-5', messages: [{ role: 'system', content: 'Regeln' }, { role: 'user', content: 'Hallo' }] })))
    expect(b.system).toBe('Regeln')
    expect(b.messages).toEqual([{ role: 'user', content: 'Hallo' }])
    expect(b.max_tokens).toBe(4096)
  })
  it('übersetzt die Antwort und schneidet JSON aus Codeblöcken', () => {
    const a = vonClaudeAntwort({ content: [{ type: 'text', text: '```json\n{"a":1}\n```' }], stop_reason: 'end_turn', usage: { input_tokens: 5, output_tokens: 7 } }, true) as any
    expect(a.choices[0].message.content).toBe('{"a":1}')
    expect(a.choices[0].finish_reason).toBe('stop')
    expect(a.usage).toEqual({ prompt_tokens: 5, completion_tokens: 7 })
  })
  it('meldet Abbruch durch das Token-Limit als length', () => {
    const a = vonClaudeAntwort({ content: [], stop_reason: 'max_tokens' }, false) as any
    expect(a.choices[0].finish_reason).toBe('length')
    expect(a.choices[0].message.content).toBe('')
  })
  it('jsonAusText lässt Text ohne JSON unverändert', () => {
    expect(jsonAusText('kein json')).toBe('kein json')
  })
})

describe('Nur-Claude: Schlüssel, Modell, Texterkennung', () => {
  const alt = { ...process.env }
  afterEach(() => { process.env = { ...alt } })

  it('Modell: gesetzte Variable gilt, sonst Claude sobald ein Schlüssel da ist', () => {
    delete process.env.KI_MODEL; delete process.env.KI_VISION_MODEL; delete process.env.KI_API_KEY; delete process.env.ANTHROPIC_API_KEY
    expect(kiModell('KI_MODEL', 'gpt-4o-mini')).toBe('gpt-4o-mini')
    process.env.KI_API_KEY = 'x'
    expect(kiModell('KI_MODEL', 'gpt-4o-mini')).toBe('claude-sonnet-5-5')
    process.env.KI_MODEL = 'claude-haiku-5-5'
    expect(kiModell('KI_MODEL', 'gpt-4o-mini')).toBe('claude-haiku-5-5')
    expect(kiModell('KI_VISION_MODEL', 'mistral-small-latest')).toBe('claude-haiku-5-5')
    process.env.KI_VISION_MODEL = 'claude-sonnet-5-5'
    expect(kiModell('KI_VISION_MODEL', 'mistral-small-latest')).toBe('claude-sonnet-5-5')
  })
  it('Schlüssel: KI_API_KEY oder ANTHROPIC_API_KEY genügt', () => {
    delete process.env.KI_API_KEY; delete process.env.ANTHROPIC_API_KEY
    expect(kiApiKey()).toBeUndefined()
    process.env.ANTHROPIC_API_KEY = 'a'
    expect(kiApiKey()).toBe('a'); expect(claudeApiKey()).toBe('a')
    process.env.KI_API_KEY = 'k'
    expect(kiApiKey()).toBe('k'); expect(claudeApiKey()).toBe('a')
  })
  it('OCR: PDF wird als Dokument gesendet, Seiten werden getrennt', () => {
    const b = JSON.parse(zuClaudeOcrBody(JSON.stringify({ model: 'claude-sonnet-5-5', document: { type: 'document_url', document_url: 'data:application/pdf;base64,QUJD' } })))
    expect(b.messages[0].content[0]).toEqual({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: 'QUJD' } })
    const b2 = JSON.parse(zuClaudeOcrBody(JSON.stringify({ model: 'claude-sonnet-5-5', document: { type: 'document_url', document_url: 'https://x/y.pdf' } })))
    expect(b2.messages[0].content[0].source).toEqual({ type: 'url', url: 'https://x/y.pdf' })
    const a = vonClaudeOcrAntwort({ content: [{ type: 'text', text: '=== Seite 1 ===\nEins\n=== Seite 2 ===\nZwei' }] })
    expect(a.pages.map((p) => p.markdown)).toEqual(['Eins', 'Zwei'])
    expect(vonClaudeOcrAntwort({ content: [{ type: 'text', text: 'Nur Text' }] }).pages).toEqual([{ markdown: 'Nur Text' }])
    expect(vonClaudeOcrAntwort({ content: [] }).pages).toEqual([])
  })
})
