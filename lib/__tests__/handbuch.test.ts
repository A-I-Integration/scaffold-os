import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import { HANDBUCH_THEMEN } from '../handbuch'

describe('Handbuch', () => {
  it('Themen haben eindeutige Kennungen, Titel und Schritte', () => {
    const ids = HANDBUCH_THEMEN.map((t) => t.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const t of HANDBUCH_THEMEN) { expect(t.titel.length).toBeGreaterThan(3); expect(t.schritte.length).toBeGreaterThan(0) }
  })
  it('jedes Bild liegt in public/handbuch', () => {
    for (const t of HANDBUCH_THEMEN) for (const b of t.bilder ?? []) expect(existsSync(join(process.cwd(), 'public/handbuch', b.datei))).toBe(true)
  })
  it('Texte enthalten keine Namen oder Adressen aus den Aufnahmen', () => {
    const alles = JSON.stringify(HANDBUCH_THEMEN)
    expect(alles).not.toMatch(/Merola|Bänkstegge|Ahaus|Spanier|Bichler/i)
  })
  it('Handbuch steht im Menü direkt über Hilfe', () => {
    const q = readFileSync(join(process.cwd(), 'components/shell/nav-config.ts'), 'utf8')
    expect(q.indexOf("href: '/handbuch'")).toBeGreaterThan(-1)
    expect(q.indexOf("href: '/hilfe'") - q.indexOf("href: '/handbuch'")).toBeLessThan(300)
    expect(q.indexOf("href: '/handbuch'")).toBeLessThan(q.indexOf("href: '/hilfe'"))
  })
})
