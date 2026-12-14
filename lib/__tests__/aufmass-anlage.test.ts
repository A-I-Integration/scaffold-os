import { describe, it, expect } from 'vitest'
import { standFuerRechnung, anlageKopf } from '../aufmass-anlage'
import { LEERES_AUFMASS, type AufmassStand } from '../aufmass-kern'

const stand = (abrechnungen: AufmassStand['abrechnungen']): AufmassStand => ({ aufmass: LEERES_AUFMASS, abrechnungsende: '2027-01-31', rechnungNr: '', angebotNr: '', abrechnungen })
const a = (rechnungNr: string, stichtag: string, festgehaltenAm = stichtag) => ({ id: rechnungNr, stichtag, rechnungNr, festgehaltenAm, mengen: {}, netto: 0 })

describe('Zusammenstellung als Anlage: Stand zur Rechnung finden', () => {
  it('findet den Stand über die Rechnungsnummer; die laufende Nummer folgt der Reihenfolge der Stichtage', () => {
    const s = stand([a('RE-3', '2026-09-30'), a('RE-1', '2026-03-31'), a('RE-2', '2026-06-30')])
    expect(standFuerRechnung(s, 'RE-1')).toMatchObject({ lfdNr: 1, abrechnung: { stichtag: '2026-03-31' } })
    expect(standFuerRechnung(s, 'RE-3')).toMatchObject({ lfdNr: 3 })
    expect(standFuerRechnung(s, ' RE-2 ')).toMatchObject({ lfdNr: 2 })
  })
  it('keine Anlage ohne Stand, ohne Nummer oder bei fremder Nummer', () => {
    expect(standFuerRechnung(null, 'RE-1')).toBeNull()
    expect(standFuerRechnung(stand([a('RE-1', '2026-03-31')]), '')).toBeNull()
    expect(standFuerRechnung(stand([a('RE-1', '2026-03-31')]), 'RE-9')).toBeNull()
  })
  it('Kopf: Absender, Empfänger, Bauvorhaben, Nummern', () => {
    const k = anlageKopf({
      firma: { company_name: 'Gerüstbau Muster GmbH', street: 'Weg 1', zip: '12345', city: 'Ort' },
      kunde: { name: 'Bauherr AG', street: 'Straße 2', zip: '54321', city: 'Stadt', kundennummer: 28668 },
      projekt: { name: 'Sanierung Halle', adresse: 'Baustraße 3, 11111 Dorf' },
      rechnungNr: 'RE-2026-0040', rechnungsdatum: '2026-12-14', projektnummer: 'P-2500234', lfdNr: 3,
    })
    expect(k).toEqual({
      absender: 'Gerüstbau Muster GmbH · Weg 1 · 12345 Ort', empfaenger: 'Bauherr AG · Straße 2 · 54321 Stadt',
      bauvorhaben: 'Sanierung Halle', baustellenAnschrift: 'Baustraße 3, 11111 Dorf', rechnungNr: 'RE-2026-0040', datum: '2026-12-14',
      projektnummer: 'P-2500234', kundennummer: '28668', lfdNr: 3,
    })
  })
})
