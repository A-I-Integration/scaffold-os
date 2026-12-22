import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { jsPDF } from 'jspdf'
import { erzeugeFreiesAngebotPdf } from '@/lib/freies-angebot-pdf'
import { generateAbPdf } from '@/lib/ab-pdf'
import { setzeAktivesLayout } from '@/lib/dokument-layout-pdf'
import { STANDARD_LAYOUT } from '@/lib/dokument-layout'
import { LEERE_VORLAGE } from '@/lib/belegvorlage-maker'

const MB = '1. Mietdauer\nDie Miete beginnt mit der Übergabe.\n\n2. Rückgabe\nDas Material ist vollständig zurückzugeben.'
const layout = { ...STANDARD_LAYOUT, mietbedingungen: { text: MB } }
const seiten = (doc: jsPDF) => doc.getNumberOfPages()
const angebot = (mb: boolean) => erzeugeFreiesAngebotPdf({
  nummer: 'AN-1', datum: '2026-12-22', gueltigBis: null, kundeName: 'Test GmbH', kundeAnschrift: ['Weg 1', '10000 Ort'], kundennummer: null, objekt: null, sachbearbeiter: null, einleitung: null,
  positionen: [{ text: 'Miete', menge: 1, einheit: 'psch', ep: 100, eventual: false }] as never, ustSatz: 19, zahlungsbedingung: null, schlusstext: null, firma: {}, mietbedingungen: mb,
})
const ab = (mb: boolean) => generateAbPdf({
  abNummer: 'AB-1', bestellnummer: null, kundenNr: null, objekt: null, datum: '2026-12-22', kundenname: 'Test GmbH', ansprechpartner: null, kundenadresse: ['Weg 1', '10000 Ort'],
  positionen: [{ beschreibung: 'Miete', menge: 1, einheit: 'psch', einzelpreisEur: 100, gesamtpreisEur: 100 }], nettoEur: 100, ustSatz: 19, ustEur: 19, bruttoEur: 119, zahlungsziel: null, rechnungen: [], firma: {}, vorlage: LEERE_VORLAGE, mietbedingungen: mb,
})

describe('Mietbedingungen an Angebot und AB anhängen', () => {
  it('Ohne Haken keine Zusatzseiten, mit Haken eine Seite mehr (Angebot und AB)', () => {
    setzeAktivesLayout({ layout, logo: null, agbPdf: null } as never)
    expect(seiten(angebot(true))).toBe(seiten(angebot(false)) + 1)
    expect(seiten(ab(true))).toBe(seiten(ab(false)) + 1)
    setzeAktivesLayout(null as never)
  })
  it('Haken wird gespeichert und an beide PDFs übergeben', () => {
    const q = readFileSync('app/freies-angebot/[id]/page.tsx', 'utf8')
    expect(q).toContain('data-testid="fa-mietbedingungen"')
    expect(q).toContain('mengenCa, mietbedingungen, firma')
    expect(q).toContain('mietbedingungen, firma: f')
    expect(readFileSync('app/api/freie-angebote/route.ts', 'utf8')).toContain("w.mietbedingungen = b.mietbedingungen === true")
  })
})
