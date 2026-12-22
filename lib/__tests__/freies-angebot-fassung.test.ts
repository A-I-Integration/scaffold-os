import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { sicherungNoetig, leseAngebotsstand, nettoVergleich } from '../freies-angebot-fassung'
import type { FreiePosition } from '../freies-angebot'

const p = (text: string, menge: number, ep: number): FreiePosition => ({ text, menge, einheit: 'Stk', ep, eventual: false })
const alt = [p('A', 1, 100), p('B', 2, 50)]

describe('Stand bei Annahme sichern', () => {
  it('sichert beim ersten Ändern nach der Annahme', () => {
    expect(sicherungNoetig({ status: 'angenommen', positionen: alt, positionen_angebot: null }, [p('A', 1, 150)])).toEqual(alt)
  })
  it('sichert nicht vor der Annahme', () => {
    expect(sicherungNoetig({ status: 'versendet', positionen: alt, positionen_angebot: null }, [p('A', 1, 150)])).toBeNull()
    expect(sicherungNoetig({ status: 'entwurf', positionen: alt }, [])).toBeNull()
  })
  it('überschreibt eine vorhandene Sicherung nie', () => {
    expect(sicherungNoetig({ status: 'angenommen', positionen: [p('X', 1, 1)], positionen_angebot: alt }, [p('Y', 1, 2)])).toBeNull()
  })
  it('sichert nicht, wenn die Positionen gleich bleiben oder der Altstand unlesbar ist', () => {
    expect(sicherungNoetig({ status: 'angenommen', positionen: alt, positionen_angebot: null }, alt)).toBeNull()
    expect(sicherungNoetig(null, alt)).toBeNull()
    expect(sicherungNoetig({ status: 'angenommen', positionen: null }, alt)).toBeNull()
  })
  it('liest den gesicherten Stand', () => {
    expect(leseAngebotsstand(alt)).toEqual(alt)
    expect(leseAngebotsstand([])).toBeNull()
    expect(leseAngebotsstand(null)).toBeNull()
  })
  it('vergleicht die Nettosummen', () => {
    expect(nettoVergleich(alt, [p('A', 1, 150)])).toEqual({ angebotEur: 200, aktuellEur: 150 })
  })
  it('Verdrahtung: Server sichert, Angebots-PDF nutzt den Stand, Bestellnummer wird mitgespeichert', () => {
    const route = readFileSync('app/api/freie-angebote/route.ts', 'utf8')
    expect(route).toContain('sicherungNoetig(alt, f.werte.positionen)')
    expect(route).toContain('positionen_angebot')
    const seite = readFileSync('app/freies-angebot/[id]/page.tsx', 'utf8')
    expect(seite).toContain('gespeichert?.positionen_angebot ??')
    expect(seite).toContain('positionen: positionen.positionen, bestellnummer,')
    expect(seite).toContain('data-testid="fa-bestellnummer-kopf"')
    expect(seite).toContain('data-testid="fa-stand-annahme"')
  })
  it('SQL legt die Spalte an', () => {
    expect(readFileSync('supabase/phase-234-freie-angebote-stand-annahme.sql', 'utf8')).toContain('add column if not exists positionen_angebot jsonb')
  })
})
