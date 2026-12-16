import { describe, it, expect } from 'vitest'
import { bereinigePositionen, rechne, rechnungsPositionen, abrechnungsZeilen, mietdauerText, zeitEinheit, zeitraumAus, tageZwischen, rechneEingabe } from '@/lib/freies-angebot'
import { pseudonymisiereText } from '@/lib/ki-dsgvo'

describe('Freies Angebot: Miete nach Tagen, Wochen, Monaten (Fahrgerüste ohne Grundstandzeit)', () => {
  it('erkennt Zeit-Einheiten tolerant', () => {
    expect(zeitEinheit('Stk/Tag')?.mehrzahl).toBe('Tage')
    expect(zeitEinheit('stck/wo.')?.schluessel).toBe('Stk/Wo')
    expect(zeitEinheit('Stk/Monat')?.tage).toBe(30)
    expect(zeitEinheit('Stk')).toBeNull(); expect(zeitEinheit('m²')).toBeNull()
  })
  it('Tagerechner: beide Tage zählen; Wochen und Monate aufgerundet', () => {
    expect(tageZwischen('2027-01-01', '2027-02-04')).toBe(35)
    expect(tageZwischen('2027-01-01', '2027-01-01')).toBe(1)
    expect(tageZwischen('2027-02-04', '2027-01-01')).toBeNull()
    expect(zeitraumAus('2027-01-01', '2027-02-04', 'Stk/Wo')).toBe(5)
    expect(zeitraumAus('2027-01-01', '2027-01-31', 'Stk/Monat')).toBe(2)
  })
  it('Gesamt = Menge × Mietdauer × EP: 1 Stk × 35 Tage × 20,04 = 701,40; zwei Stück doppelt', () => {
    const r = bereinigePositionen([{ text: 'Zifa P2', menge: '1', einheit: 'Stk/Tag', ep: '20,04', zeitraum: '35' }, { text: 'Uni Breit', menge: '2', einheit: 'Stk/Tag', ep: '42,61', zeitraumVon: '2027-01-01', zeitraumBis: '2027-02-04' }])
    if (!r.ok) throw new Error(r.fehler)
    expect(r.positionen[0].zeitraum).toBe(35)
    expect(r.positionen[1]).toMatchObject({ zeitraum: 35, zeitraumVon: '2027-01-01', zeitraumBis: '2027-02-04' })
    const s = rechne(r.positionen, 19)
    expect(s.zeilen[0].gesamtCent).toBe(70140)
    expect(s.zeilen[1].gesamtCent).toBe(298270)
    expect(s.nettoCent).toBe(368410)
    expect(mietdauerText(r.positionen[1])).toBe('Mietdauer: 35 Tage (01.01.2027 bis 04.02.2027)')
    expect(mietdauerText({ einheit: 'Stk', zeitraum: 5 })).toBe('')
  })
  it('ohne Mietdauer rechnet die Position wie bisher (Menge × EP, alte Angebote unverändert); Mietende vor Beginn ist ein Fehler', () => {
    const r = bereinigePositionen([{ text: 'Alt', menge: '35', einheit: 'Stk/Tag', ep: '20,04' }])
    if (!r.ok) throw new Error(r.fehler)
    expect(r.positionen[0].zeitraum).toBeUndefined()
    expect(mietdauerText(r.positionen[0])).toBe('')
    expect(rechne(r.positionen, 19).zeilen[0].gesamtCent).toBe(70140)
    const f = bereinigePositionen([{ text: 'X', menge: '1', einheit: 'Stk/Tag', ep: '1', zeitraumVon: '2027-02-04', zeitraumBis: '2027-01-01' }])
    expect(f.ok).toBe(false)
  })
  it('Rechnung und Abrechnungsfenster bekommen Menge × Mietdauer und die Mietdauer-Zeile', () => {
    const p = [{ text: 'Zifa P2', menge: 2, einheit: 'Stk/Tag', ep: 20.04, eventual: false, zeitraum: 35 }]
    expect(rechnungsPositionen(p)[0]).toMatchObject({ menge: 70, einheit: 'Stk/Tag', einzelpreis: 20.04 })
    expect(rechnungsPositionen(p)[0].bezeichnung).toContain('Mietdauer: 35 Tage')
    expect(abrechnungsZeilen(p)[0].menge).toBe('70')
    expect(rechneEingabe([{ menge: '2', ep: '20,04', eventual: false, einheit: 'Stk/Tag', zeitraum: '35' }], 19).nettoCent).toBe(140280)
  })
  it('DSGVO-Maskierung lässt Normnummern stehen', () => {
    const t = pseudonymisiereText('insbesondere DIN 18451 Gerüstarbeiten und Lieferung nach 54340 Longuich')
    expect(t).toContain('DIN 18451 Gerüstarbeiten')
    expect(t).toContain('[PLZ-ORT]')
  })
})

import { readFileSync } from 'fs'
import { join } from 'path'
describe('Seite: Mietdauer-Felder, Leistungskatalog, Ansprechpartner im Versand', () => {
  const src = readFileSync(join(process.cwd(), 'app/freies-angebot/[id]/page.tsx'), 'utf8')
  it('hat die Felder und Auswahlen', () => {
    for (const t of ['fa-mietdauer', 'fa-zeitraum', 'Mietbeginn', 'Mietende (Rückgabetag)', 'fa-katalog', 'Aus Leistungskatalog hinzufügen', 'fa-ansprechpartner', '/api/kunden-kontakte?customer_id=']) expect(src).toContain(t)
    expect(src).toContain("'Stk/Tag', 'Stk/Wo', 'Stk/Monat'")
  })
})

describe('Ansprechpartner der Baustelle', () => {
  it('liefert den Kontakt aus Aufmaß Schritt 1, leer ohne Namen', async () => {
    const { baustellenAnsprechpartner } = await import('../freies-angebot')
    expect(baustellenAnsprechpartner({ ap_name: ' Max Muster ', ap_email: 'm@x.de', ap_tel: '0151 1' })).toEqual({ id: 'baustelle', anrede: '', name: 'Max Muster', email: 'm@x.de', telefon: '0151 1' })
    expect(baustellenAnsprechpartner({ ap_name: '  ', ap_email: 'm@x.de' })).toBeNull()
    expect(baustellenAnsprechpartner(undefined)).toBeNull()
  })
})

describe('Empfänger-Vorschlag für Angebot und Auftragsbestätigung', () => {
  it('Baustelle vor Bauleiter vor Hauptkontakt, nur mit E-Mail; sonst kein Vorschlag', async () => {
    const { empfaengerVorschlag } = await import('../freies-angebot')
    const k = (id: string, email: string, rolle = '', primaer = false) => ({ id, anrede: '', name: id, email, rolle, primaer })
    expect(empfaengerVorschlag([k('a', 'a@x.de', '', true), k('b', 'b@x.de', 'Bauleiter'), k('baustelle', 'c@x.de')])?.id).toBe('baustelle')
    expect(empfaengerVorschlag([k('a', 'a@x.de', '', true), k('b', 'b@x.de', 'Bauleiter')])?.id).toBe('b')
    expect(empfaengerVorschlag([k('a', 'a@x.de', '', true), k('b', '', 'Bauleiter')])?.id).toBe('a')
    expect(empfaengerVorschlag([k('a', 'a@x.de')])).toBeNull()
    expect(empfaengerVorschlag([])).toBeNull()
  })
})
