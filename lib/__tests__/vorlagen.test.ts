import { describe, it, expect } from 'vitest'
import { quartalsende, darlehenPlatzhalter, baueWerte, datumDe, druckHtml, fuelleVorlage, istVorlageArt } from '../vorlagen'

describe('Dokumentvorlagen', () => {
  it('füllt Platzhalter, auch mit Leerzeichen und Großschreibung', () => {
    const r = fuelleVorlage('Hallo {{ Name }}, Eintritt {{eintritt}}.', { name: 'Max Muster', eintritt: '03.11.2026' })
    expect(r.text).toBe('Hallo Max Muster, Eintritt 03.11.2026.'); expect(r.fehlend).toEqual([]); expect(r.unbekannt).toEqual([])
  })
  it('fehlende Werte werden zur Lücke und gemeldet', () => {
    const r = fuelleVorlage('Tätigkeit: {{taetigkeit}}', {})
    expect(r.text).toBe('Tätigkeit: ________'); expect(r.fehlend).toEqual(['Tätigkeit / Funktion'])
  })
  it('unbekannte Platzhalter bleiben stehen und werden gemeldet', () => {
    const r = fuelleVorlage('Lohn {{stundenlohn}} für {{name}}', { name: 'A' })
    expect(r.text).toBe('Lohn {{stundenlohn}} für A'); expect(r.unbekannt).toEqual(['{{stundenlohn}}'])
  })
  it('Werte mit Klammern werden nicht erneut ersetzt', () => {
    expect(fuelleVorlage('{{name}}', { name: '{{ort}}' }).text).toBe('{{ort}}')
  })
  it('baueWerte: Anschrift, Datum deutsch, Wochenstunden mit Komma', () => {
    const w = baueWerte({ first_name: 'Max', last_name: 'Muster', weekly_hours: 39.5 }, { strasse: 'Hauptstr. 1', plz: '48691', ort: 'Vreden', eintrittsdatum: '2026-11-03' }, '2026-12-09')
    expect(w.name).toBe('Max Muster'); expect(w.adresse).toBe('Hauptstr. 1, 48691 Vreden'); expect(w.eintritt).toBe('03.11.2026'); expect(w.wochenstunden).toBe('39,5'); expect(w.heute).toBe('09.12.2026')
  })
  it('baueWerte ohne Personaldaten: Lücken statt Fehler', () => {
    const w = baueWerte({ first_name: 'Max', last_name: 'Muster' }, null, '2026-12-09')
    expect(w.adresse).toBeNull(); expect(w.eintritt).toBeNull()
  })
  it('Druck-HTML maskiert Sonderzeichen', () => {
    const h = druckHtml('A<b>', '<script>x</script> & "q"')
    expect(h).not.toContain('<script>'); expect(h).toContain('&lt;script&gt;'); expect(h).toContain('&amp;')
  })
  it('Druck-HTML mit Unterschrift zeigt Bild, Zeitpunkt, Prüfsumme; ungültiges Bild wird nicht eingebettet', () => {
    const h = druckHtml('T', 'Text', { bild: 'data:image/png;base64,AAAA', am: '09.12.2026, 18:00', hash: 'abc' })
    expect(h).toContain('<img src="data:image/png;base64,AAAA"'); expect(h).toContain('09.12.2026, 18:00'); expect(h).toContain('abc')
    expect(druckHtml('T', 'Text', { bild: 'javascript:alert(1)', am: 'x' })).not.toContain('<img')
  })
  it('Arten und Datum', () => {
    expect(istVorlageArt('kuendigung')).toBe(true); expect(istVorlageArt('x')).toBe(false); expect(datumDe('2026-01-05')).toBe('05.01.2026'); expect(datumDe(null)).toBeNull()
  })
})

describe('Vorlagenart Anlage zum Arbeitsvertrag', () => {
  it('ist als Vorlagenart bekannt und hat eine Beschriftung', async () => {
    const { istVorlageArt, artLabel } = await import('../vorlagen')
    expect(istVorlageArt('anlage_arbeitsvertrag')).toBe(true)
    expect(artLabel('anlage_arbeitsvertrag')).toBe('Anlage zum Arbeitsvertrag')
    expect(istVorlageArt('unbekannt')).toBe(false)
  })
  it('füllt die Anschrift aus den Platzhaltern der Vorlagen', async () => {
    const { fuelleVorlage } = await import('../vorlagen')
    const r = fuelleVorlage('{{name}}\n{{strasse}}\n{{plz}} {{ort}}\n{{heute}}', { name: 'Max Mustermann', strasse: 'Musterweg 1', plz: '01234', ort: 'Musterstadt', heute: '10.12.2026' })
    expect(r.text).toBe('Max Mustermann\nMusterweg 1\n01234 Musterstadt\n10.12.2026')
    expect(r.fehlend).toEqual([])
  })
})

describe('Vorlagen: Arbeitgeberdarlehen', () => {
  it('Darlehens-Platzhalter: Beträge deutsch, Rate 0 bleibt Lücke, Zinssatz 0 = zinslos', () => {
    const w = darlehenPlatzhalter({ start_datum: '2026-12-17', start_betrag: 1000, zinssatz: 4.25, rate: 100, rate_ab: '2027-01' })
    expect(w.darlehen_datum).toBe('17.12.2026'); expect(w.darlehen_rate_ab).toBe('01/2027'); expect(w.darlehen_zins).toBe('4,25 %'); expect(w.darlehen_quartalsende).toBe('Dezember')
    expect(String(w.darlehen_betrag).replace(/\s/g, ' ')).toBe('1.000,00 €')
    const z = darlehenPlatzhalter({ start_datum: '2026-12-17', start_betrag: '500', zinssatz: '0', rate: '0', rate_ab: '2027-01' })
    expect(z.darlehen_zins).toBe('0,00 %'); expect(z.darlehen_rate).toBeNull()
    expect(darlehenPlatzhalter(null)).toEqual({})
  })
  it('Vorlage wird mit Darlehensdaten gefüllt; ohne Darlehen bleibt eine Lücke und wird gemeldet', () => {
    const werte = baueWerte({ first_name: 'Max', last_name: 'Muster' }, null, '2026-12-17', { start_datum: '2026-12-17', start_betrag: 1000, zinssatz: 0, rate: 50, rate_ab: '2027-01' })
    const r = fuelleVorlage('{{name}} erhält {{darlehen_betrag}}, Rate {{darlehen_rate}}', werte)
    expect(r.fehlend).toEqual([]); expect(r.text).toContain('Max Muster')
    const ohne = fuelleVorlage('Betrag {{darlehen_betrag}}', baueWerte({ first_name: 'Max', last_name: 'Muster' }, null, '2026-12-17'))
    expect(ohne.text).toBe('Betrag ________'); expect(ohne.fehlend).toHaveLength(1)
  })
})

describe('Quartalsende', () => {
  it('Monat des Quartalsendes', () => {
    expect(quartalsende('2026-12-17')).toBe('Dezember'); expect(quartalsende('2026-05-05')).toBe('Juni'); expect(quartalsende('2026-01-01')).toBe('März'); expect(quartalsende('2026-07-31')).toBe('September'); expect(quartalsende('x')).toBeNull()
  })
})
