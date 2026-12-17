import { describe, it, expect } from 'vitest'
import { pruefeNichtBeauftragt, nichtBeauftragtAusData, NB_LABEL } from '@/lib/nicht-beauftragt'

describe('Nicht beauftragt', () => {
  it('nimmt gültige Gründe an und kürzt die Notiz', () => {
    const r = pruefeNichtBeauftragt('absage_kunde', '  Absage per Mail  ', '2026-12-17')
    expect(r).toEqual({ ok: true, wert: { grund: 'absage_kunde', notiz: 'Absage per Mail', am: '2026-12-17' } })
  })
  it('lehnt unbekannte oder fehlende Gründe ab', () => {
    expect(pruefeNichtBeauftragt('x', '', '2026-12-17').ok).toBe(false)
    expect(pruefeNichtBeauftragt(undefined, '', '2026-12-17').ok).toBe(false)
  })
  it('Sonstiges braucht eine Notiz, die anderen nicht', () => {
    expect(pruefeNichtBeauftragt('sonstiges', ' ', '2026-12-17').ok).toBe(false)
    expect(pruefeNichtBeauftragt('sonstiges', 'Bauherr verkauft', '2026-12-17').ok).toBe(true)
    expect(pruefeNichtBeauftragt('kein_angebot', '', '2026-12-17').ok).toBe(true)
  })
  it('begrenzt die Notiz und prüft das Datum', () => {
    expect(pruefeNichtBeauftragt('submission', 'a'.repeat(2001), '2026-12-17').ok).toBe(false)
    expect(pruefeNichtBeauftragt('submission', '', '17.12.2026').ok).toBe(false)
  })
  it('liest den Vermerk aus data, unbekannte Werte ergeben null', () => {
    expect(nichtBeauftragtAusData({ nichtBeauftragt: { grund: 'submission', notiz: 'n', am: '2026-12-17' } })?.grund).toBe('submission')
    expect(nichtBeauftragtAusData({ nichtBeauftragt: { grund: 'huh' } })).toBeNull()
    expect(nichtBeauftragtAusData({ nichtBeauftragt: null })).toBeNull()
    expect(nichtBeauftragtAusData(undefined)).toBeNull()
    expect(Object.keys(NB_LABEL)).toHaveLength(4)
  })
})
