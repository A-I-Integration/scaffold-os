import { describe, it, expect } from 'vitest'
import { felderNachWechsel } from '../angebot-panel-felder'

const alt = { kundeId: 'k1', kundeEmail: 'info@loesing-holzbau.de', nummer: 'MV-2026-00001' }
const aktuell = { empfaenger: 'info@loesing-holzbau.de', betreff: 'Angebot MV-2026-00001' }

describe('felderNachWechsel', () => {
  it('nichts geändert: keine Änderung (Handeingaben bleiben)', () => {
    expect(felderNachWechsel(alt, { ...alt }, { empfaenger: 'x@y.de', betreff: 'Mein Betreff' })).toBeNull()
  })
  it('anderer Kunde und anderer Verkauf: Empfänger und Betreff wechseln mit', () => {
    expect(felderNachWechsel(alt, { kundeId: 'k2', kundeEmail: 'kontakt@tri-kms.de', nummer: 'MV-2026-00003' }, aktuell))
      .toEqual({ empfaenger: 'kontakt@tri-kms.de', betreff: 'Angebot MV-2026-00003' })
  })
  it('neuer Kunde ohne E-Mail: Feld wird leer, nicht die alte Adresse', () => {
    expect(felderNachWechsel(alt, { kundeId: 'k2', kundeEmail: null, nummer: alt.nummer }, aktuell)).toEqual({ empfaenger: '', betreff: 'Angebot MV-2026-00001' })
  })
  it('nur die Nummer ändert sich (Entwurf gespeichert): Empfänger bleibt, wie er ist', () => {
    expect(felderNachWechsel({ ...alt, nummer: '' }, alt, { empfaenger: 'von@hand.de', betreff: 'Angebot ' })).toEqual({ empfaenger: 'von@hand.de', betreff: 'Angebot MV-2026-00001' })
  })
  it('E-Mail des Kunden wird im Stamm nachgetragen: Feld folgt', () => {
    expect(felderNachWechsel({ ...alt, kundeEmail: null }, alt, { empfaenger: '', betreff: aktuell.betreff })).toEqual({ empfaenger: 'info@loesing-holzbau.de', betreff: aktuell.betreff })
  })
})
