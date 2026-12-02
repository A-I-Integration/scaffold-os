import { describe, it, expect } from 'vitest'
import { einzelpreisVon, gesamtVon, summenblock, pruefeErfassung, baueRechnungBody, zeilenAlsPositionen, leereZeile, type ErfassKopf } from '@/lib/rechnung-erfassung'

const kopf: ErfassKopf = { typ: 'standard', projectId: '', customerId: '', kundeName: 'Kunde GmbH', kundeAnschrift: '', rechnungsdatum: '2026-12-01', faelligAm: '', leistungVon: '2025-11-04', leistungBis: '2025-11-05', steuersatz: 19, geruestNr: '', betreff: 'Gerüstbauleistung' }

describe('Preisregeln', () => {
  it('Basispreis × Auf/Ab ergibt den Einzelpreis (leer = 100 %)', () => {
    expect(einzelpreisVon(leereZeile({ basispreis: 783.75 }))).toBe(783.75)
    expect(einzelpreisVon(leereZeile({ basispreis: 783.75, faktorProzent: 100 }))).toBe(783.75)
    expect(einzelpreisVon(leereZeile({ basispreis: 100, faktorProzent: 97.5 }))).toBe(97.5)
    expect(einzelpreisVon(leereZeile({ basispreis: 783.75, faktorProzent: 105 }))).toBe(822.94)
  })
  it('ohne Basispreis gilt der direkte Einzelpreis', () => {
    expect(einzelpreisVon(leereZeile({ einzelpreis: 12.5 }))).toBe(12.5)
    expect(einzelpreisVon(leereZeile())).toBe(0)
  })
  it('Gesamt = Menge × Einzelpreis auf Cent', () => {
    expect(gesamtVon(leereZeile({ menge: 1, basispreis: 783.75 }))).toBe(783.75)
    expect(gesamtVon(leereZeile({ menge: 3, einzelpreis: 0.335 }))).toBe(1.01)
  })
})

describe('Summenblock (Beispiel aus dem Vorbild: 783,75 netto, 19 % = 148,91, brutto 932,66)', () => {
  it('rechnet Netto, Steuer, Brutto', () => {
    const s = summenblock([leereZeile({ menge: 1, kurztext: 'Aufmaß 50 - ZM 1', basispreis: 783.75 }), leereZeile()], 19)
    expect(s).toEqual({ netto: 783.75, steuer: 148.91, brutto: 932.66, positionen: 1 })
  })
  it('Summe der gerundeten Positionen', () => {
    const z = [leereZeile({ menge: 3, kurztext: 'a', einzelpreis: 0.335 }), leereZeile({ menge: 3, kurztext: 'b', einzelpreis: 0.335 })]
    expect(summenblock(z, 0).netto).toBe(2.02)
  })
})

describe('Prüfung', () => {
  it('meldet fehlende Pflichtangaben', () => {
    const p = pruefeErfassung({ ...kopf, kundeName: '' }, [])
    expect(p.fehler).toContain('Kunde fehlt.')
    expect(p.fehler).toContain('Mindestens eine Position erfassen.')
  })
  it('Zeilenfehler', () => {
    const a = leereZeile({ kurztext: 'ohne Menge', einzelpreis: 5 })
    const b = leereZeile({ kurztext: 'ohne Preis', menge: 2 })
    const c = leereZeile({ menge: 1, einzelpreis: 5 })
    const d = leereZeile({ kurztext: 'neg', menge: -1, einzelpreis: 5 })
    const e = leereZeile({ kurztext: 'ok', menge: 1, einzelpreis: 5 })
    const p = pruefeErfassung(kopf, [a, b, c, d, e, leereZeile()])
    expect(p.zeilenFehler.get(a.id)).toBe('Menge fehlt.')
    expect(p.zeilenFehler.get(b.id)).toBe('Preis fehlt.')
    expect(p.zeilenFehler.get(c.id)).toBe('Kurztext fehlt.')
    expect(p.zeilenFehler.get(d.id)).toMatch(/negativ/)
    expect(p.zeilenFehler.has(e.id)).toBe(false)
  })
  it('Datumsreihenfolge', () => {
    const z = [leereZeile({ kurztext: 'x', menge: 1, einzelpreis: 1 })]
    expect(pruefeErfassung({ ...kopf, faelligAm: '2026-11-01' }, z).fehler.join()).toMatch(/Fälligkeit/)
    expect(pruefeErfassung({ ...kopf, leistungVon: '2025-11-06' }, z).fehler.join()).toMatch(/Leistungszeitraum/)
    expect(pruefeErfassung(kopf, z).fehler).toEqual([])
  })
})

describe('Body für den Server', () => {
  it('Positionen mit Basispreis behalten Listenpreis und Faktor', () => {
    const pos = zeilenAlsPositionen([leereZeile({ menge: 2, kurztext: 'Gerüst', einheit: 'm²', art: 'geruest', basispreis: 100, faktorProzent: 90 }), leereZeile()])
    expect(pos).toHaveLength(1)
    expect(pos[0]).toMatchObject({ bezeichnung: 'Gerüst', menge: 2, einheit: 'm²', einzelpreis: 90, art: 'geruest', listenpreis: 100, faktorProzent: 90 })
  })
  it('Leistungsdatum = Ende des Zeitraums, Zeitraum im Hinweistext, keine leeren Felder', () => {
    const b = baueRechnungBody(kopf, [leereZeile({ menge: 1, kurztext: 'x', einzelpreis: 10 })]) as any
    expect(b).toMatchObject({ customer_name: 'Kunde GmbH', invoice_type: 'standard', invoice_date: '2026-12-01', tax_rate: 19, leistungsdatum: '2025-11-05' })
    expect(b.notes).toBe('Gerüstbauleistung\nLeistungszeitraum: 04.11.2025 bis 05.11.2025')
    expect('project_id' in b).toBe(false)
    expect('due_date' in b).toBe(false)
  })
})
