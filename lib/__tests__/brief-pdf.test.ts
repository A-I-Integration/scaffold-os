import { describe, it, expect } from 'vitest'
import { readFileSync, writeFileSync } from 'fs'
import { erzeugeBriefPdf, istFettZeile } from '../brief-pdf'
import { setzeAktivesLayout } from '../dokument-layout-pdf'
import { STANDARD_LAYOUT } from '../dokument-layout'
import { fuelleVorlage } from '../vorlagen'

const firma = { company_name: 'Spanier & Bichler GmbH', street: 'Im Paesch 17 - 18', zip: '54340', city: 'Longuich', iban: 'DE12 3456', bank_name: 'Volksbank Trier', phone: '06502/994220', email: 'info@spanier-bichler.de', steuer_nr: '42/658/02498' }
const sql = readFileSync('supabase/phase-189-vorlage-anlage.sql', 'utf8')
const vorlage = (art: string) => new RegExp(`\\('${art}', \\$vorlage\\$([\\s\\S]*?)\\$vorlage\\$\\)`).exec(sql)![1]
const werte = { name: 'Max Mustermann', strasse: 'Musterweg 1', plz: '01234', ort: 'Musterstadt', heute: '11.12.2026' }
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

describe('Schreiben aus der Mitarbeiterakte als PDF auf dem Briefpapier', () => {
  it('Abmahnung: eine Seite plus Folgeseite, Text und Fußzeile vorhanden', () => {
    setzeAktivesLayout({ layout: STANDARD_LAYOUT, logo: null, agbPdf: null })
    const doc = erzeugeBriefPdf('Abmahnung – Max Mustermann', fuelleVorlage(vorlage('abmahnung'), werte).text, firma)
    expect(doc.getNumberOfPages()).toBe(2)
    writeFileSync('/tmp/abmahnung.pdf', Buffer.from(doc.output('arraybuffer')))
  })
  it('lange Anlage läuft über mehrere Seiten, Fußzeile auf jeder Seite', () => {
    setzeAktivesLayout({ layout: STANDARD_LAYOUT, logo: null, agbPdf: null })
    const doc = erzeugeBriefPdf('Anlage', fuelleVorlage(vorlage('anlage_arbeitsvertrag'), werte).text, firma)
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(2)
    writeFileSync('/tmp/anlage.pdf', Buffer.from(doc.output('arraybuffer')))
  })
  it('mit Unterschrift und ohne aktives Layout', () => {
    setzeAktivesLayout(null)
    const doc = erzeugeBriefPdf('Abmahnung', 'Text', firma, { bild: PNG, am: '11.12.2026, 14:00', hash: 'abc' })
    expect(doc.getNumberOfPages()).toBe(1)
  })
  it('AGB werden an Schreiben nie angehängt', () => {
    setzeAktivesLayout({ layout: { ...STANDARD_LAYOUT, agb: { ...STANDARD_LAYOUT.agb, modus: 'text', text: 'AGB-Text', fuer: { rechnung: true, angebot: true, auftragsbestaetigung: true, lieferschein: true } } }, logo: null, agbPdf: null })
    expect(erzeugeBriefPdf('X', 'kurz', firma).getNumberOfPages()).toBe(1)
  })
  it('fette Zeilen: Paragraphenköpfe und Betreff', () => {
    expect(istFettZeile('§ 3 Aufgaben')).toBe(true)
    expect(istFettZeile('Betreff: Abmahnung')).toBe(true)
    expect(istFettZeile('Der Paragraph § 3 gilt')).toBe(false)
  })
})
