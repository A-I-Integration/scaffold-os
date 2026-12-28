import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { gleicheNummer, telefonSchluessel } from '@/lib/telefon-vergleich'

describe('Telefonnummern vergleichen', () => {
  it('gleiche Nummer in allen Schreibweisen', () => {
    const f = ['+49 (0) 65 02 - 99 42 20', '0049 6502 994220', '06502/994220', '+496502994220']
    for (const a of f) for (const b of f) expect(gleicheNummer(a, b)).toBe(true)
  })
  it('verschiedene oder zu kurze Nummern passen nicht', () => {
    expect(gleicheNummer('06502 994220', '06502 994221')).toBe(false)
    expect(gleicheNummer('', '')).toBe(false)
    expect(gleicheNummer(null, '123')).toBe(false)
    expect(telefonSchluessel('12')).toBe('')
  })
})

describe('Anrufer-Erkennung: Aufbau', () => {
  const api = readFileSync('app/api/kunden/anruf/route.ts', 'utf8')
  const seite = readFileSync('app/kunden/anruf/page.tsx', 'utf8')
  it('API nur für Admin und Disposition, sucht bei Kunde und Ansprechpartner', () => {
    expect(api).toContain("['admin', 'disponent']")
    expect(api).toContain("lies('customers'")
    expect(api).toContain("lies('customer_contacts'")
  })
  it('ein Treffer öffnet die Kundenakte, sonst Auswahl oder Hinweis', () => {
    expect(seite).toContain('router.replace(`/kunden/${j.treffer[0].customer_id}?tab=kunde`)')
    expect(seite).toContain('anruf-keiner')
    expect(seite).toContain("params.get('nummer')")
  })
})
