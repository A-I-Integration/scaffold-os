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

describe('Eigene Absagegründe und Zusatzangaben', async () => {
  const { eigeneGruendeAusFirma, nbAusOption, nbOptionen, nbText, normalisiereEigeneGruende } = await import('@/lib/nicht-beauftragt')
  it('eigener Grund wird als Sonstiges mit Text gespeichert und so angezeigt', () => {
    const r = pruefeNichtBeauftragt('sonstiges', '', '2026-12-20', { grundText: ' Preis zu hoch ' })
    expect(r).toEqual({ ok: true, wert: { grund: 'sonstiges', notiz: '', am: '2026-12-20', grundText: 'Preis zu hoch' } })
    if (r.ok) expect(nbText(r.wert)).toBe('Preis zu hoch')
    expect(nbText({ grund: 'absage_kunde' })).toBe(NB_LABEL.absage_kunde)
  })
  it('Wettbewerber und Preisabstand sind optional und werden geprüft', () => {
    const r = pruefeNichtBeauftragt('absage_kunde', '', '2026-12-20', { wettbewerber: ' Gerüstbau X ', preisabstandProzent: '8,25' })
    expect(r.ok && r.wert.wettbewerber).toBe('Gerüstbau X')
    expect(r.ok && r.wert.preisabstandProzent).toBe(8.3)
    expect(pruefeNichtBeauftragt('absage_kunde', '', '2026-12-20', { preisabstandProzent: 'viel' }).ok).toBe(false)
    expect(pruefeNichtBeauftragt('absage_kunde', '', '2026-12-20', { preisabstandProzent: '' }).ok).toBe(true)
  })
  it('liest Zusatzangaben aus data zurück', () => {
    const nb = nichtBeauftragtAusData({ nichtBeauftragt: { grund: 'sonstiges', grundText: 'Termin', notiz: '', am: '2026-12-20', wettbewerber: 'Y', preisabstandProzent: -3 } })
    expect(nb).toMatchObject({ grund: 'sonstiges', grundText: 'Termin', wettbewerber: 'Y', preisabstandProzent: -3 })
  })
  it('bereinigt die Firmenliste: leer, doppelt, feste Gründe und spitze Klammern fliegen raus', () => {
    expect(normalisiereEigeneGruende(['Preis zu hoch', ' preis ZU hoch ', '', 'Sonstiges', '<b>x</b>', 'Termin'])).toEqual(['Preis zu hoch', 'Termin'])
    expect(normalisiereEigeneGruende('A\nB;C')).toEqual(['A', 'B', 'C'])
    expect(eigeneGruendeAusFirma(null)).toEqual([])
  })
  it('Auswahlliste: feste Gründe, eigene, Sonstiges zuletzt; Formularwert wird zurückübersetzt', () => {
    const o = nbOptionen(['Preis zu hoch'])
    expect(o.map((x) => x.wert)).toEqual(['absage_kunde', 'kein_angebot', 'submission', 'eigen:Preis zu hoch', 'sonstiges'])
    expect(nbAusOption('eigen:Preis zu hoch')).toEqual({ grund: 'sonstiges', grundText: 'Preis zu hoch' })
    expect(nbAusOption('kein_angebot')).toEqual({ grund: 'kein_angebot' })
  })
})
