import { describe, expect, it } from 'vitest'
import { kiText } from '../ki-antwort'

describe('kiText', () => {
  it('lässt Text unverändert', () => expect(kiText('{"a":1}')).toBe('{"a":1}'))
  it('setzt eine Liste von Textteilen zusammen', () => {
    expect(kiText([{ type: 'text', text: '{"a":' }, { type: 'text', text: '1}' }])).toBe('{"a":1}')
  })
  it('akzeptiert auch reine Strings in der Liste und ignoriert Nicht-Text', () => {
    expect(kiText(['ab', { type: 'image_url' }, { text: 'cd' }])).toBe('abcd')
  })
  it('liefert bei fehlender oder fremder Antwort einen leeren Text', () => {
    expect(kiText(undefined)).toBe('')
    expect(kiText(null)).toBe('')
    expect(kiText(42)).toBe('')
    expect(kiText({ text: 'x' })).toBe('')
  })
})
