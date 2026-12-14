import { describe, it, expect, vi } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { anlageAnhaengen, zusammenstellungFuerRechnung } from '../aufmass-anlage-server'

const P = '11111111-1111-4111-8111-111111111111'
const aufmass = {
  bereiche: [{ id: 'b', nr: 1, bezeichnung: 'Bereich 1' }],
  ereignisse: [{ id: 'E', bereichId: 'b', art: 'aufbau', datum: '2026-09-01' }],
  positionen: [{ id: 'p1', oz: '1.1.1', art: 'leistung', kurztext: 'Gerüst', einheit: 'm²', mietPositionId: 'p2', grundvorhaltungWochen: 4 }, { id: 'p2', oz: '1.1.2', art: 'miete', kurztext: 'Miete' }],
  zeilen: [{ id: 'z1', kennung: '1-G0010', positionId: 'p1', bereichId: 'b', bezeichnung: 'Nord', laenge: '10', hoehe: '8', aufbauEreignisId: 'E' }],
}
const projekt = { id: P, name: 'Halle', adresse: 'Baustraße 3', customer_id: 'k1', data: { aufmassStand: { aufmass, abrechnungsende: '2026-11-30', rechnungNr: '', angebotNr: '', abrechnungen: [{ id: 's1', stichtag: '2026-11-30', rechnungNr: 'RE-2026-0040', festgehaltenAm: '2026-12-01', mengen: {}, netto: 0 }] } } }
const fakeFetch = async (u: string) => {
  const s = String(u)
  const body = s.includes('/projects?') ? [projekt] : s.includes('/customers?') ? [{ name: 'Bauherr AG', street: 'Straße 2', zip: '54321', city: 'Stadt', kundennummer: 7 }] : s.includes('/company_settings?') ? [{ company_name: 'Gerüstbau Muster GmbH', street: 'Weg 1', zip: '12345', city: 'Ort' }] : []
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

describe('Zusammenstellung als Anlage (Server)', () => {
  const v = { url: 'http://db.test', headers: {} }
  it('erzeugt die Anlage mit eingebetteter Schrift und hängt sie an die Rechnung', async () => {
    vi.stubGlobal('fetch', fakeFetch)
    const anlage = await zusammenstellungFuerRechnung(v, { invoice_number: 'RE-2026-0040', invoice_date: '2026-12-14', project_id: P, customer_id: 'k1' })
    expect(anlage).not.toBeNull()
    expect(anlage!.lfdNr).toBe(1)
    expect(anlage!.seiten).toBeGreaterThanOrEqual(2)
    const quelle = await PDFDocument.load(anlage!.pdf)
    expect(quelle.getPageCount()).toBe(anlage!.seiten)
    // Rechnung (1 Seite) + Anlage
    const rechnung = await PDFDocument.create(); rechnung.addPage([595, 842])
    const zusammen = await anlageAnhaengen(await rechnung.save(), anlage!.pdf)
    expect((await PDFDocument.load(zusammen)).getPageCount()).toBe(1 + anlage!.seiten)
    // Eingebettete Schrift: die PDF nennt die Schriftdatei, nicht nur die Standardschrift Helvetica
    const text = Buffer.from(anlage!.pdf).toString('latin1')
    expect(text).toMatch(/LiberationSans/)
    expect(text).toMatch(/FontFile2/)
  })
  it('keine Anlage ohne festgehaltenen Stand zur Rechnungsnummer', async () => {
    vi.stubGlobal('fetch', fakeFetch)
    expect(await zusammenstellungFuerRechnung(v, { invoice_number: 'RE-2026-0099', project_id: P })).toBeNull()
    expect(await zusammenstellungFuerRechnung(v, { invoice_number: 'RE-2026-0040', project_id: null })).toBeNull()
  })
})
