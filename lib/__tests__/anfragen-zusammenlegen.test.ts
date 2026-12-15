import { describe, it, expect } from 'vitest'
import { zusammenlegenErlaubt, zusammenlegenHinweis } from '../anfragen'

describe('zusammenlegenErlaubt', () => {
  it('offen + offen ist erlaubt', () => {
    expect(zusammenlegenErlaubt({ id: 'a', status: 'neu' }, { id: 'b', status: 'gelesen' }).ok).toBe(true)
  })
  it('Ziel schon übernommen, Quelle offen ist erlaubt', () => {
    expect(zusammenlegenErlaubt({ id: 'a', status: 'uebernommen' }, { id: 'b', status: 'neu' }).ok).toBe(true)
  })
  it('übernommene Quelle in übernommenes Ziel ist erlaubt', () => {
    expect(zusammenlegenErlaubt({ id: 'a', status: 'uebernommen' }, { id: 'b', status: 'uebernommen' }).ok).toBe(true)
  })
  it('übernommene Quelle in offenes Ziel wird abgelehnt', () => {
    expect(zusammenlegenErlaubt({ id: 'a', status: 'neu' }, { id: 'b', status: 'uebernommen' }).ok).toBe(false)
  })
  it('abgelehntes Ziel oder abgelehnte Quelle wird abgelehnt', () => {
    expect(zusammenlegenErlaubt({ id: 'a', status: 'abgelehnt' }, { id: 'b', status: 'neu' }).ok).toBe(false)
    expect(zusammenlegenErlaubt({ id: 'a', status: 'neu' }, { id: 'b', status: 'abgelehnt' }).ok).toBe(false)
  })
  it('dieselbe Anfrage wird abgelehnt', () => {
    expect(zusammenlegenErlaubt({ id: 'a', status: 'neu' }, { id: 'a', status: 'neu' }).ok).toBe(false)
  })
})

describe('zusammenlegenHinweis', () => {
  it('ohne weitere offene Anfrage steht ein Hinweis da', () => {
    expect(zusammenlegenHinweis('gelesen', 0)).toContain('Keine andere Anfrage')
    expect(zusammenlegenHinweis('uebernommen', 0)).toContain('Keine andere Anfrage')
  })
  it('mit Kandidaten kein Hinweis', () => {
    expect(zusammenlegenHinweis('neu', 2)).toBeNull()
    expect(zusammenlegenHinweis('uebernommen', 1)).toBeNull()
  })
  it('abgelehnte Anfrage: Hinweis zum Wiederöffnen', () => {
    expect(zusammenlegenHinweis('abgelehnt', 3)).toContain('Öffne sie zuerst wieder')
  })
})
