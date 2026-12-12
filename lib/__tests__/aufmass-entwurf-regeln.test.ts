import { describe, it, expect } from 'vitest'
import { istEntwurfSendung, pruefeEntwurfSendung } from '../aufmass-entwurf-regeln'
import { baueEntwurfPayload, sollEntwurfUebergebenWerden } from '../aufmass-entwurf'

// Nachstellung des Vorfalls vom 12.12.2026: Im Cockpit waren 11 Fassaden, Dach und Lastklasse in der Datenbank.
// Der Browser kannte davon nichts (Schritt 2 leer) und schickte beim „Weiter“ ohne Projekt-ID seinen alten Stand.
const datenbank = {
  status: 'entwurf',
  name: 'Merola',
  adresse: 'Kordeler Straße 30, 54309 Butzweiler',
  data: {
    entwurf: true,
    step1: { name: 'Merola', adresse: 'Kordeler Straße 30, 54309 Butzweiler', lastklasse: '3', gewerke: ['WDVS/Fassade'] },
    step2: { laenge: '29.71', hoehe: '12', dachform: 'satteldach', abschnitte: [{ bezeichnung: 'Fassade schräge Seite 1', laenge: '3.86', hoehe: '12' }] },
    step3: { system: 'layher-allround', feldlange: '3.07' },
  },
}
const browser = baueEntwurfPayload({ step1: { name: 'Merola', adresse: 'Bänkstegge 14, 48691 Vreden', gewerke: ['WDVS/Fassade'] }, step2: {}, step3: {}, step4: {}, step5: {} })

describe('pruefeEntwurfSendung', () => {
  it('erkennt eine Entwurf-Sendung', () => {
    expect(istEntwurfSendung(browser.data)).toBe(true)
    expect(istEntwurfSendung({ step1: {} })).toBe(false)
    expect(istEntwurfSendung(null)).toBe(false)
  })
  it('löscht keine Schritte, die nur in der Datenbank stehen (Vorfall Merola)', () => {
    const e = pruefeEntwurfSendung(datenbank, browser)
    expect(e.fehler).toBeNull()
    expect(e.data.step2).toBeUndefined() // leerer Browser-Schritt → nichts geschrieben, Datenbank-Stand bleibt beim Merge erhalten
    expect(e.data.step3).toBeUndefined()
    expect(e.data.entwurf).toBe(true)
  })
  it('führt Felder eines Schritts zusammen statt ihn zu ersetzen', () => {
    const e = pruefeEntwurfSendung(datenbank, browser)
    expect(e.data.step1).toEqual({ name: 'Merola', adresse: 'Bänkstegge 14, 48691 Vreden', lastklasse: '3', gewerke: ['WDVS/Fassade'] })
  })
  it('übernimmt eine vom Nutzer eingetragene Adresse, nicht aber den Platzhalter-Namen', () => {
    const e = pruefeEntwurfSendung(datenbank, { ...browser, name: 'Unbenanntes Projekt' })
    expect(e.name).toBeUndefined()
    expect(e.adresse).toBe('Bänkstegge 14, 48691 Vreden')
    const gleich = pruefeEntwurfSendung(datenbank, { ...browser, adresse: datenbank.adresse })
    expect(gleich.adresse).toBeUndefined()
  })
  it('lehnt ab, wenn das Projekt kein Entwurf mehr ist', () => {
    const fertig = { ...datenbank, status: 'active', data: { ...datenbank.data, entwurf: false } }
    const e = pruefeEntwurfSendung(fertig, browser)
    expect(e.fehler).toMatch(/kein Entwurf mehr/)
    const alt = { status: 'active', name: 'Alt', adresse: '', data: { step1: { name: 'Alt' } } } // altes Projekt ohne entwurf-Feld
    expect(pruefeEntwurfSendung(alt, browser).fehler).toMatch(/kein Entwurf mehr/)
  })
  it('erlaubt den allerersten Stand eines frisch angelegten Entwurfs', () => {
    const e = pruefeEntwurfSendung({ status: 'entwurf', name: '', adresse: '', data: {} }, browser)
    expect(e.fehler).toBeNull()
    expect(e.name).toBe('Merola')
    expect(e.adresse).toBe('Bänkstegge 14, 48691 Vreden')
    expect(e.data.step1).toEqual(browser.data.step1)
  })
})

describe('sollEntwurfUebergebenWerden', () => {
  it('übergibt nur den Entwurf des geöffneten Projekts', () => {
    expect(sollEntwurfUebergebenWerden('p1', 'p1')).toBe(true)
    expect(sollEntwurfUebergebenWerden('p2', 'p1')).toBe(false)
    expect(sollEntwurfUebergebenWerden(null, 'p1')).toBe(false)
  })
})
