import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { entwurfLohntSich, entwurfSchluessel, entwurfText, leseEntwurf } from '@/lib/freies-angebot-entwurf'

const src = readFileSync(join(process.cwd(), 'app/freies-angebot/[id]/page.tsx'), 'utf8')

describe('Freies Angebot: Entwurf im Browser und Schutz vor Verlust', () => {
  it('liest nur gültige Entwürfe', () => {
    expect(leseEntwurf(null)).toBeNull()
    expect(leseEntwurf('kaputt')).toBeNull()
    expect(leseEntwurf(JSON.stringify({ kopf: {}, zeilen: 'x', zeit: 'a' }))).toBeNull()
    const e = leseEntwurf<{ objekt: string }, { text: string }>(JSON.stringify({ kopf: { objekt: 'Piesport' }, zeilen: [{ text: 'Pauschale' }], zeit: '2026-12-15T10:00:00Z' }))
    expect(e?.kopf.objekt).toBe('Piesport'); expect(e?.ust).toBe('19')
  })
  it('bietet den Entwurf nur an, wenn er Inhalt hat und vom aktuellen Stand abweicht', () => {
    const e = { kopf: { objekt: 'Piesport' }, zeilen: [{ text: 'Pauschale' }], ust: '19', zeit: 'x' }
    expect(entwurfLohntSich(e, { kopf: { objekt: '' }, zeilen: [{ text: '' }], ust: '19' })).toBe(true)
    expect(entwurfLohntSich(e, { kopf: { objekt: 'Piesport' }, zeilen: [{ text: 'Pauschale' }], ust: '19' })).toBe(false)
    expect(entwurfLohntSich({ kopf: { objekt: '' }, zeilen: [{ text: ' ' }], ust: '19', zeit: 'x' }, { kopf: { objekt: 'a' }, zeilen: [], ust: '19' })).toBe(false)
    expect(entwurfLohntSich(null, { kopf: { objekt: 'a' }, zeilen: [], ust: '19' })).toBe(false)
  })
  it('Schlüssel je Angebot, Text mit Zeit', () => {
    expect(entwurfSchluessel('neu')).toBe('scaffoldos.freies-angebot.entwurf.neu')
    expect(entwurfSchluessel('')).toBe('scaffoldos.freies-angebot.entwurf.neu')
    expect(entwurfText('2026-12-15T10:00:00Z')).toMatch(/^Es gibt einen nicht gespeicherten Entwurf vom 15\.12\.2026 .* Uhr auf diesem Gerät\.$/)
    expect(entwurfText('x')).toBe('Es gibt einen nicht gespeicherten Entwurf auf diesem Gerät.')
  })
  it('Seite: Entwurf wird gesichert und angeboten, Link-Klicks werden abgefangen, Baustelle anlegen speichert das Angebot mit', () => {
    expect(src).toContain("localStorage.setItem(entwurfSchluessel(id)")
    expect(src).toContain("localStorage.removeItem(entwurfSchluessel(id))")
    for (const t of ['fa-entwurf', 'fa-entwurf-herstellen', 'fa-entwurf-verwerfen']) expect(src).toContain(t)
    expect(src).toContain("document.addEventListener('click', linkKlick, true)")
    expect(src).toContain('await speichere({ project_id: j.id })')
    expect(src).not.toContain("text: 'Baustelle angelegt und zugeordnet. Bitte das Angebot speichern.'")
  })
})
