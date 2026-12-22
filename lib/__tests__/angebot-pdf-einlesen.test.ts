import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { leseAngebotAusSeiten } from '../angebot-pdf-einlesen'

const FUSS = ['Muster GmbH • Musterweg 1, 12345 Musterstadt', 'Tel. 0123 456 • info@muster.example', 'Steuer-Nr. 11/111/11111 • USt-IdNr. DE000000000', 'Geschäftsführung: A. Muster', 'Amtsgericht Musterstadt HRB 1']
const seite1 = ['ANGEBOT', 'Angebot: AN-2026-0001', 'Sehr geehrte Damen und Herren,', 'wir bieten Ihnen an:', 'Miete: 100,00 € / Woche.', 'Pos. Menge EH Beschreibung Einzelpreis € Gesamtpreis €',
  '1. 1,00 Stk Aufbau Dach 1.000,00 1.000,00', 'Zeile zwei der Beschreibung', '1,00 Stk/Wo. Eventuell kommt zur Ausführung: 50,00 nur EP', 'Miete nach der Grundstandzeit',
  '2. 2,00 Stk Planen inklusive 500,00 1.000,00', ...FUSS, 'Seite 1 von 3'].join('\n')
const seite2 = ['2. Seite zum Angebot AN-2026-0001 vom 22.12.2026', 'Pos. Menge EH Beschreibung Einzelpreis € Gesamtpreis €', 'Transport', '1,00 Std. Eventuell kommt zur Ausführung: 75,00 nur EP', 'Stundenlohnarbeiten',
  'Freier Hinweis zu den Mietpositionen.', 'Nettosumme EUR 2.000,00', 'USt. 19 % EUR 380,00', 'Bruttosumme EUR 2.380,00', 'Zahlbar innerhalb von 14 Tagen.', 'Das Angebot ist freibleibend.', 'Allgemeine Geschäftsbedingungen', ...FUSS, 'Seite 2 von 3'].join('\n')
const seite3 = ['3. Seite zum Angebot AN-2026-0001 vom 22.12.2026', 'Unserem Angebot liegt die VOB zugrunde.', ...FUSS, 'Seite 3 von 3'].join('\n')

describe('eigenes Angebot aus PDF einlesen', () => {
  const l = leseAngebotAusSeiten([seite1, seite2, seite3])
  it('liest feste Positionen und Eventualpositionen mit Menge, Einheit und Preis', () => {
    const f = l.zeilen.filter((z) => !z.hinweis)
    expect(f).toHaveLength(4)
    expect(f[0]).toMatchObject({ menge: '1,00', einheit: 'Stk', ep: '1.000,00', eventual: false })
    expect(f[1]).toMatchObject({ text: 'Miete nach der Grundstandzeit', einheit: 'Stk/Wo.', ep: '50,00', eventual: true })
    expect(f[3]).toMatchObject({ text: 'Stundenlohnarbeiten', ep: '75,00', eventual: true })
  })
  it('hängt Fortsetzungszeilen an, auch über den Seitenumbruch, ohne Fußzeilen und wiederholte Tabellenköpfe', () => {
    expect(l.zeilen[0].text).toBe('Aufbau Dach\nZeile zwei der Beschreibung')
    expect(l.zeilen[2].text).toBe('Planen inklusive\nTransport')
    const alles = JSON.stringify(l)
    expect(alles).not.toContain('Steuer-Nr'); expect(alles).not.toContain('Seite 1 von'); expect(alles).not.toContain('Seite zum Angebot')
  })
  it('freier Text unter den Positionen wird ein Hinweis, Einleitung und Schlusstext getrennt', () => {
    expect(l.zeilen[l.zeilen.length - 1]).toMatchObject({ hinweis: true, text: 'Freier Hinweis zu den Mietpositionen.' })
    expect(l.einleitung).toBe('wir bieten Ihnen an:\nMiete: 100,00 € / Woche.')
    expect(l.schlusstext).toBe('Zahlbar innerhalb von 14 Tagen.\nDas Angebot ist freibleibend.')
    expect(JSON.stringify(l)).not.toContain('VOB')
  })
  it('prüft die Summe gegen die Nettosumme im PDF', () => {
    expect(l.nettoPdf).toBe(2000); expect(l.nettoGelesen).toBe(2000)
    expect(l.hinweise.some((h) => h.includes('weicht'))).toBe(false)
    const falsch = leseAngebotAusSeiten([seite1, seite2.replace('Nettosumme EUR 2.000,00', 'Nettosumme EUR 2.500,00'), seite3])
    expect(falsch.hinweise.some((h) => h.includes('weicht'))).toBe(true)
  })
  it('anderes Layout: nichts erfinden, klare Meldung', () => {
    const x = leseAngebotAusSeiten(['Rechnung', 'Etwas ganz anderes'])
    expect(x.zeilen).toEqual([]); expect(x.hinweise[0]).toContain('nicht gefunden')
  })
  it('Verdrahtung: Dialog und Knopf in der Angebotsseite', () => {
    const q = readFileSync('app/freies-angebot/[id]/page.tsx', 'utf8')
    expect(q).toContain('data-testid="fa-angebot-einlesen"'); expect(q).toContain('<AngebotEinlesenDialog')
  })
})
