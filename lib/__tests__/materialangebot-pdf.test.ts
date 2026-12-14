import { describe, it, expect, afterEach } from 'vitest'
import { ersparnisGegenListenpreisCent, erzeugeMaterialAngebotPdf, standardGueltigBis } from '@/lib/materialangebot-pdf'
import { verkaufSummen } from '@/lib/materialverkauf'

const pos = [
  { inventory_id: 'a', sku: 'R-1', bezeichnung: 'Rahmen 2,0 m', einheit: 'Stk.', menge: 10, einzelpreis: 12.5 },
  { inventory_id: 'b', sku: 'B-1', bezeichnung: 'Belag 3,0 m', einheit: 'Stk.', menge: 3, einzelpreis: 20 },
]

describe('Materialangebot-PDF', () => {
  it('gültig bis: 14 Tage nach dem Datum', () => {
    expect(standardGueltigBis('2026-12-03')).toBe('2026-12-17')
  })
  it('Summen im Angebot: 185 € netto + 19 % = 220,15 € brutto', () => {
    expect(verkaufSummen(pos, 19).bruttoCent).toBe(22015)
  })
  it('erzeugt ein einseitiges PDF mit der Angebotsnummer', () => {
    const doc = erzeugeMaterialAngebotPdf({ nummer: 'MV-2026-00001', datum: '2026-12-03', gueltigBis: '2026-12-17', kundeName: 'Muster Bau', kundeAdresse: 'Weg 1, 48691 Vreden', ansprechpartner: null, taxRate: 19, positions: pos, bemerkung: null, firma: { company_name: 'Gerüstbau Test' } })
    expect(doc.getNumberOfPages()).toBe(1)
    const roh = doc.output()
    expect(roh.length).toBeGreaterThan(1000)
    expect(roh).toContain('MV-2026-00001')
  })
  it('mit Listenpreis und Nachlass: Spalten erscheinen, Einkaufsbetrag nie im PDF, Lagerhinweis entfällt', () => {
    const herst = [{ inventory_id: '', ohne_lager: true, sku: '1043005', bezeichnung: 'Stehleiter', einheit: 'Stk.', menge: 1, einzelpreis: 218.86, listenpreis: 273.58, nachlass: 20, ek_betrag: 150.47 }]
    const doc = erzeugeMaterialAngebotPdf({ nummer: 'MV-2026-00002', datum: '2026-12-10', gueltigBis: '2026-12-24', kundeName: 'Muster Bau', kundeAdresse: null, ansprechpartner: null, taxRate: 19, positions: herst, bemerkung: null, firma: null })
    const roh = doc.output()
    expect(roh).toContain('Listenpreis')
    expect(roh).toContain('Nachlass')
    expect(roh).not.toContain('150,47')
    expect(roh).not.toContain('aus dem Lager ausgebucht')
  })
  it('Ersparnis gegenüber dem Listenpreis: nur feste Positionen mit Listenpreis, Alternativen zählen nicht', () => {
    const p = (o: object) => ({ inventory_id: '', ohne_lager: true, sku: '', bezeichnung: 'X', einheit: 'Stk.', menge: 1, einzelpreis: 0, ...o })
    expect(ersparnisGegenListenpreisCent([p({ listenpreis: 5946.79, nachlass: 15, einzelpreis: 5054.77 })])).toBe(89202)
    expect(ersparnisGegenListenpreisCent([p({ menge: 3, listenpreis: 100, nachlass: 10, einzelpreis: 90 }), p({ listenpreis: 50, nachlass: 50, einzelpreis: 25, alternativ: true }), p({ einzelpreis: 10 })])).toBe(3000)
    expect(ersparnisGegenListenpreisCent([])).toBe(0)
  })
  it('PDF nennt die Ersparnis, aber nicht ohne Listenpreis', () => {
    const mit = [{ inventory_id: '', ohne_lager: true, sku: '1', bezeichnung: 'Stehleiter', einheit: 'Stk.', menge: 1, einzelpreis: 218.86, listenpreis: 273.58, nachlass: 20 }]
    const a = erzeugeMaterialAngebotPdf({ nummer: 'MV-1', datum: '2026-12-10', gueltigBis: '2026-12-24', kundeName: 'K', kundeAdresse: null, ansprechpartner: null, taxRate: 19, positions: mit, bemerkung: null, firma: null }).output()
    expect(a).toContain('Ihre Ersparnis')
    expect(a).toContain('54,72')
    const b = erzeugeMaterialAngebotPdf({ nummer: 'MV-1', datum: '2026-12-10', gueltigBis: '2026-12-24', kundeName: 'K', kundeAdresse: null, ansprechpartner: null, taxRate: 19, positions: [{ ...mit[0], listenpreis: undefined, nachlass: undefined }], bemerkung: null, firma: null }).output()
    expect(b).not.toContain('Ihre Ersparnis')
  })
})

describe('Materialangebot-PDF mit Dokumenten-Layout', () => {
  const firma = { company_name: 'Spanier Test GmbH', street: 'Im Paesch 17', zip: '54340', city: 'Longuich', iban: 'DE00 0000 0000 0000 0000 00' }
  const basis = { nummer: 'MV-2026-00003', datum: '2026-12-14', gueltigBis: '2026-12-28', kundeName: 'TRI-KMS', kundeAdresse: 'Peter-Klöckner-Str. 21, 54293 Trier', ansprechpartner: null, taxRate: 19, bemerkung: null, firma }
  const eine = [{ inventory_id: '', ohne_lager: true, sku: '1', bezeichnung: 'Solotower', einheit: 'Stk.', menge: 1, einzelpreis: 100, listenpreis: 125, nachlass: 20 }]
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
  const mitLayout = async (aenderung: (l: import('@/lib/dokument-layout').DokumentLayout) => void, logo = false) => {
    const { STANDARD_LAYOUT } = await import('@/lib/dokument-layout')
    const { setzeAktivesLayout } = await import('@/lib/dokument-layout-pdf')
    const l = structuredClone(STANDARD_LAYOUT); aenderung(l)
    setzeAktivesLayout({ layout: l, logo: logo ? { dataUrl: PNG, format: 'PNG', breite: 1, hoehe: 1 } : null, agbPdf: null })
  }
  afterEach(async () => { (await import('@/lib/dokument-layout-pdf')).setzeAktivesLayout(null) })

  it('Briefbogen: „Angebot:“, Datum mit Ort, Fußzeile mit Seitenzahl; kein blauer ANGEBOT-Kopf mit „Materialverkauf“', async () => {
    await mitLayout(() => {}, true)
    const roh = erzeugeMaterialAngebotPdf({ ...basis, positions: eine }).output()
    expect(roh).toContain('Angebot:')
    expect(roh).toContain('MV-2026-00003')
    expect(roh).toContain('Longuich, 14.12.2026')
    expect(roh).toContain('Seite 1 von 1')
    expect(roh).not.toContain('Materialverkauf')
  })
  it('Briefbogen mit Registerfußzeile und vielen Positionen: Folgeseiten tragen „N. Seite zum Angebot“ und „Seite 2 von …“', async () => {
    await mitLayout((l) => { l.fuss.anordnung = 'register' })
    const viele = Array.from({ length: 60 }, (_, i) => ({ ...eine[0], sku: String(i), bezeichnung: `Teil ${i}` }))
    const doc = erzeugeMaterialAngebotPdf({ ...basis, positions: viele })
    expect(doc.getNumberOfPages()).toBeGreaterThan(1)
    const roh = doc.output()
    expect(roh).toContain('2. Seite zum Angebot MV-2026-00003 vom 14.12.2026')
    expect(roh).toContain(`Seite 2 von ${doc.getNumberOfPages()}`)
  })
  it('Kopf „Band“ aus dem Layout wird verwendet, Positionen und Alternativen bleiben unverändert', async () => {
    await mitLayout((l) => { l.kopf.variante = 'band' })
    const alt = [...eine, { ...eine[0], sku: '2', bezeichnung: 'Alternative', alternativ: true }]
    const roh = erzeugeMaterialAngebotPdf({ ...basis, positions: alt }).output()
    expect(roh).toContain('Alt. 1')
    expect(roh).toContain('Alternativpositionen sind Varianten')
    expect(roh).toContain('Ihre Ersparnis')
  })
})
