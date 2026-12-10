import { describe, it, expect } from 'vitest'
import { loeschBestaetigung } from '../auftragsliste'

describe('loeschBestaetigung', () => {
  it('nennt Anzahl und Namen, ohne Warnung bei leeren Projekten', () => {
    const t = loeschBestaetigung([{ name: 'Wasserbillig', angebotNetto: 0, fakturiert: 0 }])
    expect(t).toContain('Dieses Projekt wirklich löschen?')
    expect(t).toContain('• Wasserbillig')
    expect(t).not.toContain('Achtung')
  })
  it('warnt bei Angebot oder Rechnung und kürzt lange Listen', () => {
    const ziel = Array.from({ length: 10 }, (_, i) => ({ name: `P${i}`, angebotNetto: i === 0 ? 100 : 0, fakturiert: i === 1 ? 5 : 0 }))
    const t = loeschBestaetigung(ziel)
    expect(t).toContain('Diese 10 Projekte wirklich löschen?')
    expect(t).toContain('… und 2 weitere')
    expect(t).toContain('Achtung: 2 davon haben ein Angebot oder eine Rechnung.')
  })
})
