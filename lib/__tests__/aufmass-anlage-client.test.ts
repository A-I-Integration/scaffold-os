import { describe, it, expect } from 'vitest'
import { jsPDF } from 'jspdf'
import { AUFMASS } from './aufmass-beispiel'
import { anlageAnRechnungHaengen } from '../aufmass-anlage-client'

const kopf = { absender: 'A · B · C', empfaenger: 'K · S · O', bauvorhaben: 'BV', rechnungNr: 'RE-1', datum: '2026-12-14', lfdNr: 2 }

describe('Browser-Rechnung mit Anlage', () => {
  it('hängt die Zusammenstellung an und liefert die laufende Nummer', async () => {
    const doc = new jsPDF()
    const n = await anlageAnRechnungHaengen(doc, 'id', async () => ({ success: true, vorhanden: true, aufmass: AUFMASS, stichtag: '2027-01-31', lfdNr: 2, kopf }))
    expect(n).toBe(2)
    expect(doc.getNumberOfPages()).toBeGreaterThan(1)
  })
  it('ohne Anlage bleibt die Rechnung unverändert', async () => {
    const doc = new jsPDF()
    expect(await anlageAnRechnungHaengen(doc, 'id', async () => ({ success: true, vorhanden: false }))).toBeNull()
    expect(doc.getNumberOfPages()).toBe(1)
  })
  it('Serverfehler wird gemeldet, nicht verschluckt', async () => {
    await expect(anlageAnRechnungHaengen(new jsPDF(), 'id', async () => ({ success: false, error: 'kaputt' }))).rejects.toThrow('kaputt')
  })
})
