import { describe, it, expect } from 'vitest'
import { erkenneFormat, formatiereNummer, pruefeFormat, vorschauNummer } from '../nummernkreise'

describe('Nummernkreise – Format, Vorschau, Erkennung', () => {
  it('formatiert mit und ohne Jahr, auffüllende Nullen', () => {
    expect(formatiereNummer({ praefix: 'RE', mitJahr: true, stellen: 4, trennzeichen: '-', jaehrlichZuruecksetzen: true }, 42, 2026)).toBe('RE-2026-0042')
    expect(formatiereNummer({ praefix: '', mitJahr: false, stellen: 5, trennzeichen: '', jaehrlichZuruecksetzen: false }, 7, 2026)).toBe('00007')
  })
  it('Vorschau: setzt bei jährlichem Reset auf 1 zurück, wenn das Jahr wechselt', () => {
    const f = { praefix: 'RE', mitJahr: true, stellen: 4, trennzeichen: '-', jaehrlichZuruecksetzen: true, letzteNummer: 17, letztesJahr: 2025 }
    expect(vorschauNummer(f, 2026)).toBe('RE-2026-0001')
    expect(vorschauNummer({ ...f, letztesJahr: 2026 }, 2026)).toBe('RE-2026-0018')
    expect(vorschauNummer({ ...f, jaehrlichZuruecksetzen: false, letztesJahr: 2025 }, 2026)).toBe('RE-2025-0018')
  })
  it('prüft das Format und lehnt unsinnige Werte ab', () => {
    const basis = { praefix: 'RE', mitJahr: true, stellen: 4, trennzeichen: '-', jaehrlichZuruecksetzen: true }
    expect(pruefeFormat(basis)).toBeNull()
    expect(pruefeFormat({ ...basis, stellen: 0 })).toContain('Stellenzahl')
    expect(pruefeFormat({ ...basis, trennzeichen: '===' })).toContain('Trennzeichen')
    expect(pruefeFormat({ ...basis, praefix: 'viel zu langes präfix mit umlauten' })).toContain('Präfix')
  })
  it('erkennt Präfix, Jahr, Stellen und letzte Nummer aus bestehenden Rechnungen', () => {
    const r = erkenneFormat(['RE-2026-0013', 'RE-2026-0014', 'RE-2025-0120', 'RE-2024-099'])
    expect(r?.format).toMatchObject({ praefix: 'RE', mitJahr: true, stellen: 4, trennzeichen: '-' })
    expect(r?.letzteNummer).toBe(14); expect(r?.letztesJahr).toBe(2026)
  })
  it('erkennt alte Formate ohne Jahr und ohne Präfix', () => {
    const r = erkenneFormat(['100', '101', '102'])
    expect(r?.format).toMatchObject({ praefix: '', mitJahr: false, stellen: 3 })
    expect(r?.letzteNummer).toBe(102)
  })
  it('leere oder unbrauchbare Liste: null', () => {
    expect(erkenneFormat([])).toBeNull()
    expect(erkenneFormat(['garnix', '???'])).toBeNull()
  })
})
