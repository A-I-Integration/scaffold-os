import { describe, it, expect } from 'vitest'
import { fristLage, kennzahlen, leseEckdaten, ordneEin, titelAus, zaehleFormularFelder } from '../ausschreibung'

describe('Ausschreibung: Dateien einordnen', () => {
  it('ordnet Laserscans (E57 u. a.) den Plänen zu', () => {
    for (const n of ['147345.e57', 'Scan.LAS', 'halle.laz', 'a.ptx']) expect(ordneEin(n)).toMatchObject({ kategorie: 'plan', behandlung: 'lesen', abgabe: 'keine' })
    expect(ordneEin('147345.e57').hinweis).toMatch(/Laserscan/)
  })
  it('GAEB-Datei: kalkulieren und zurückgeben', () => {
    expect(ordneEin('GAEB-Datei Los 02.X83')).toMatchObject({ kategorie: 'gaeb', behandlung: 'gaeb', abgabe: 'pflicht' })
    expect(ordneEin('lv.d83').kategorie).toBe('gaeb')
  })
  it('Formblätter: Abgabe nach Nummer, 213 getrennt', () => {
    expect(ordneEin('213 Angebotsschreiben.docx', '', 73)).toMatchObject({ kategorie: 'formular', behandlung: 'ausfuellen', abgabe: 'pflicht', separat: true, formblatt: '213' })
    expect(ordneEin('124 Eigenerklaerung Bieter.docx', '', 76)).toMatchObject({ abgabe: 'pflicht', separat: false, formblatt: '124' })
    expect(ordneEin('221 Preisermittlung.docx', '', 58).abgabe).toBe('verlangen')
    expect(ordneEin('233 Nachunternehmer.docx', '', 69).abgabe).toBe('bedarf')
    expect(ordneEin('234 Bieter-Arbeitsgemeinschaft.docx', '', 20).abgabe).toBe('bedarf')
    expect(ordneEin('218 RP Tariftreue LTTG.docx', '', 6)).toMatchObject({ kategorie: 'formular', abgabe: 'pflicht', hinweis: 'Erklärung zur Tariftreue' })
  })
  it('unbekanntes Word-Formular mit Feldern wird zum Ausfüllen vorgeschlagen, ohne Felder nicht', () => {
    expect(ordneEin('Erklaerung Bieter.docx', '', 12)).toMatchObject({ kategorie: 'formular', behandlung: 'ausfuellen', formblatt: null })
    expect(ordneEin('Hinweise.docx', '', 0).behandlung).toBe('lesen')
  })
  it('PDFs mit laufender Nummer sind keine Formblätter', () => {
    expect(ordneEin('00 Auftragsbekanntmachung Los 02.pdf')).toMatchObject({ kategorie: 'vergabe', behandlung: 'lesen', abgabe: 'keine' })
    expect(ordneEin('01 Vergabeunterlagen Los 02.pdf').kategorie).toBe('vergabe')
    expect(ordneEin('06 Bauzeitenplan.pdf').kategorie).toBe('termine')
    expect(ordneEin('04 Drohenenaufnahmen Bestand.pdf').kategorie).toBe('foto')
    expect(ordneEin('05 Perspektiven Skizzen.pdf').kategorie).toBe('plan')
  })
  it('Ordner entscheidet mit: Statik und Pläne aus enthaltenen ZIP-Dateien', () => {
    expect(ordneEin('BW-EG 01c Bew. EG + OG BA 1.pdf', '03 Statik').kategorie).toBe('statik')
    expect(ordneEin('K-336-503_M50_261022_f_Grundriss EG.pdf', '02 Kalkulationspläne Los 02').kategorie).toBe('plan')
    expect(ordneEin('irgendwas.pdf').kategorie).toBe('sonstiges')
  })
  it('zählt Formularfelder alter und neuer Art', () => {
    expect(zaehleFormularFelder('<w:ffData><w:textInput/></w:ffData><w:ffData><w:checkBox><w:default/></w:checkBox></w:ffData><w:ffData><w:textInput><w:maxLength/></w:textInput></w:ffData>')).toEqual({ text: 2, kreuz: 1, gesamt: 3 })
    expect(zaehleFormularFelder('<w:sdt><w:sdtPr><w14:checkbox/></w:sdtPr></w:sdt><w:sdt><w:sdtPr><w:text/></w:sdtPr></w:sdt>')).toEqual({ text: 1, kreuz: 1, gesamt: 2 })
    expect(zaehleFormularFelder('<w:p/>').gesamt).toBe(0)
  })
})

describe('Ausschreibung: Eckdaten lesen', () => {
  const bekanntmachung = `a) Öffentlicher Auftraggeber (Vergabestelle)\n\n    Name          Verbandsgemeindeverwaltung Musterstadt - Verw.-Stelle Nord\n    Straße        Musterstr. 65\nb) Vergabeverfahren          Öffentliche Ausschreibung, VOB/A\n\n    Vergabenummer            27-01-19-1000\no) Ablauf der Angebotsfrist                        am     19.01.2027         um     10:00        Uhr\n\n    Ablauf der Bindefrist                          am     01.03.2027\n`
  const aufforderung = `Baumaßnahme:            Sanierung und Erweiterung Kita Musterinsel\nLeistung:               Los 02 - Gerüstbauarbeiten\nVergabenummer:          27-01-19-1000\nAblauf der Angebotsfrist\nDatum 19.01.2027      Uhrzeit 10:00 Uhr\nBindefrist endet am 01.03.2027\n`
  it('aus der Bekanntmachung', () => {
    expect(leseEckdaten([bekanntmachung])).toMatchObject({ vergabenummer: '27-01-19-1000', auftraggeber: 'Verbandsgemeindeverwaltung Musterstadt - Verw.-Stelle Nord', angebotsfrist: '2027-01-19T10:00', bindefrist: '2027-03-01' })
  })
  it('aus der Aufforderung; mehrere Texte ergänzen sich', () => {
    const e = leseEckdaten([aufforderung, bekanntmachung])
    expect(e).toEqual({ vergabenummer: '27-01-19-1000', massnahme: 'Sanierung und Erweiterung Kita Musterinsel', leistung: 'Los 02 - Gerüstbauarbeiten', auftraggeber: 'Verbandsgemeindeverwaltung Musterstadt - Verw.-Stelle Nord', angebotsfrist: '2027-01-19T10:00', bindefrist: '2027-03-01' })
    expect(titelAus(e, 'paket.zip')).toBe('Sanierung und Erweiterung Kita Musterinsel – Los 02 - Gerüstbauarbeiten')
  })
  it('nichts gefunden: alles leer, Titel aus dem Paketnamen; ungültiges Datum wird nicht übernommen', () => {
    const e = leseEckdaten(['kein passender Text', 'Ablauf der Angebotsfrist am 31.02.2027'])
    expect(e.angebotsfrist).toBe(''); expect(e.vergabenummer).toBe('')
    expect(titelAus(e, 'Vergabeunterlagen_123.zip')).toBe('Vergabeunterlagen_123')
  })
})

describe('Ausschreibung: Kennzahlen und Frist', () => {
  it('zählt, was zu bearbeiten ist', () => {
    const k = kennzahlen([
      { behandlung: 'ausfuellen', abgabe: 'pflicht', status: 'fertig' }, { behandlung: 'ausfuellen', abgabe: 'pflicht', status: 'offen' },
      { behandlung: 'gaeb', abgabe: 'pflicht', status: 'in_arbeit' }, { behandlung: 'ausfuellen', abgabe: 'bedarf', status: 'offen' },
      { behandlung: 'ausfuellen', abgabe: 'bedarf', status: 'fertig' }, { behandlung: 'ausfuellen', abgabe: 'pflicht', status: 'nicht_noetig' },
      { behandlung: 'lesen', abgabe: 'keine', status: 'offen' }, { behandlung: 'lesen', abgabe: 'keine', status: 'offen' },
    ])
    expect(k).toEqual({ gesamt: 8, zuBearbeiten: 4, nurInformation: 2, fertig: 2, offen: 2, fortschritt: 50 })
    expect(kennzahlen([]).fortschritt).toBe(0)
  })
  it('Lage der Angebotsfrist', () => {
    expect(fristLage('2027-01-19T10:00', '2026-12-09T10:00')).toEqual({ lage: 'offen', tage: 41 })
    expect(fristLage('2027-01-19T10:00', '2027-01-14T08:00').lage).toBe('bald')
    expect(fristLage('2027-01-19T10:00', '2027-01-19T09:59')).toEqual({ lage: 'heute', tage: 0 })
    expect(fristLage('2027-01-19T10:00', '2027-01-19T10:01').lage).toBe('abgelaufen')
    expect(fristLage('', '2027-01-19T10:01').lage).toBe('keine')
  })
})
