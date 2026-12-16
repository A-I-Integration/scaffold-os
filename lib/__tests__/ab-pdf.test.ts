import { describe, it, expect } from 'vitest'
import { generateAbPdf, type AbDaten } from '../ab-pdf'
import { LEERE_VORLAGE } from '../belegvorlage-maker'

const basis: AbDaten = {
  abNummer: 'AB-2026-00001', kundenNr: '00042', bestellnummer: null, objekt: 'Musterweg 1',
  datum: '2026-12-09', kundenname: 'Max Mustermann', ansprechpartner: null, kundenadresse: ['Musterweg 1', '01234 Musterstadt'],
  positionen: [{ beschreibung: 'Arbeitsgeruest', menge: 250, einheit: 'm2', einzelpreisEur: 10, gesamtpreisEur: 2500 }],
  nettoEur: 2500, ustSatz: 19, ustEur: 475, bruttoEur: 2975, zahlungsziel: '14 Tage ab Rechnungsdatum',
  rechnungen: [{ nummer: 'RE-2026-0007', datum: '2026-11-01', netto: 1000, ust: 190, brutto: 1190, bezahlt: 500, offen: 690 }],
  firma: { company_name: 'Testfirma GmbH', street: 'Hauptstr. 1', zip: '12345', city: 'Ort' },
  vorlage: { ...LEERE_VORLAGE, einleitung: 'Einleitung fuer {kunde} zu {ab_nummer}', schluss: 'Schlusstext', hinweise: [{ titel: 'Hinweistitel', text: 'Hinweistext' }], hervorgehoben: 'Bitte zuruecksenden', fusshinweis: 'Fusszeile-Hinweis', sachbearbeiter: 'kfm. Sachbearbeiter\ntechn. Sachbearbeiter', schalter: { ...LEERE_VORLAGE.schalter } },
}
const inhalt = (d: AbDaten) => generateAbPdf(d).output()

describe('AB-PDF', () => {
  it('Texte der Vorlage, Platzhalter und Positionen stehen im Dokument', () => {
    const s = inhalt(basis)
    for (const t of ['Einleitung fuer Max Mustermann zu AB-2026-00001', 'Schlusstext', 'Hinweistitel', 'Hinweistext', 'Bitte zuruecksenden', 'Fusszeile-Hinweis', 'techn. Sachbearbeiter', 'Arbeitsgeruest', '2.975,00', 'Testfirma GmbH']) expect(s).toContain(t)
  })
  it('Bestellnummer-Zeile nur mit Bestellnummer', () => {
    expect(inhalt(basis)).not.toContain('Bestellnummer:')
    const s = inhalt({ ...basis, bestellnummer: 'B-42/XYZ' })
    expect(s).toContain('Bestellnummer:'); expect(s).toContain('B-42/XYZ')
  })
  it('feste Abschnitte erscheinen nur, wenn sie eingeschaltet sind', () => {
    const aus = inhalt(basis)
    for (const t of ['Abschl', 'Rechnungs- und Zahlungsaufstellung', 'Unterschrift Auftraggeber', 'RE-2026-0007']) expect(aus).not.toContain(t)
    const an = inhalt({ ...basis, vorlage: { ...basis.vorlage, schalter: { aufAbschlaege: true, abzueglichRechnungen: true, zahlungsaufstellung: true, unterschrift: true } } })
    for (const t of ['Rechnungs- und Zahlungsaufstellung', 'Unterschrift Auftraggeber', 'RE-2026-0007', '690,00 EUR']) expect(an).toContain(t)
  })
  it('Auf-/Abschläge stehen nur, wenn ein Betrag eingegeben ist', () => {
    const aus = inhalt({ ...basis, vorlage: { ...basis.vorlage, schalter: { ...basis.vorlage.schalter, aufAbschlaege: true } } })
    expect(aus).not.toContain('Auf-/Abschläge')
    const mit = inhalt({ ...basis, aufAbschlagVorEur: -100, aufAbschlagNachEur: 50 })
    for (const t of ['Auf-/Abschläge vor Steuer', 'Projektsumme netto', 'Auf-/Abschläge nach Steuer']) expect(mit).toContain(t)
  })
  it('lange Hinweistexte brechen auf weitere Seiten um', () => {
    const lang = Array.from({ length: 160 }, (_, i) => `Zeile ${i} eines langen Hinweistextes.`).join('\n')
    const doc = generateAbPdf({ ...basis, vorlage: { ...basis.vorlage, hinweise: [{ titel: 'Lang', text: lang }] } })
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(3)
    expect(doc.output()).toContain('2. Seite zur Auftragsbest')
  })
})
