import { describe, expect, it } from 'vitest'
import { abrechnungsZeilen, rechnungAusZeilen, rechneEingabe, abPositionen, linkLage, rechnungsPositionen, bereinigePositionen, eur, leseZahl, mailEntwurf, naechsteNummer, pdfName, rechne, zahlungSatz } from '@/lib/freies-angebot'
import { baueLayoutZeilen, teileInSeiten } from '@/lib/rechnung-layout'
import { bereinigePosition } from '@/lib/rechnung-position'
import { erzeugeFreiesAngebotPdf } from '@/lib/freies-angebot-pdf'

describe('Freies Angebot', () => {
  // Beispiel aus der Praxis: Pauschale für Auf- und Abbau, Miete nach der Grundstandzeit als Eventualposition, 17 % Umsatzsteuer
  const pos = [
    { text: 'Auf-/Abbau eines Arbeits- und Schutzgerüsts\nGrundstandzeit: 4 Wochen', menge: 1, einheit: 'Stk', ep: 4960.8, eventual: false },
    { text: 'Miete nach der Grundstandzeit', menge: 1, einheit: 'Stk/Wo.', ep: 297.65, eventual: true },
  ]
  it('rechnet Pauschale plus Eventualposition: nur die Pauschale zählt', () => {
    const s = rechne(pos, 17)
    expect([s.nettoCent, s.ustCent, s.bruttoCent]).toEqual([496080, 84334, 580414])
    expect(s.zeilen).toEqual([{ nr: '1.', gesamtCent: 496080, epCent: 496080 }, { nr: '', gesamtCent: null, epCent: 29765 }])
    expect(eur(s.bruttoCent)).toBe('5.804,14')
  })
  it('rechnet Mengen mal Einzelpreis centgenau und nummeriert nur feste Positionen', () => {
    const s = rechne([{ text: 'a', menge: 3, einheit: 'm²', ep: 0.1, eventual: false }, { text: 'e', menge: 1, einheit: '', ep: 5, eventual: true }, { text: 'b', menge: 2.5, einheit: 'Std', ep: 65, eventual: false }, { text: 'Nachlass', menge: 1, einheit: 'psch', ep: -10, eventual: false }], 19)
    expect(s.zeilen.map((z) => z.nr)).toEqual(['1.', '', '2.', '3.'])
    expect(s.nettoCent).toBe(30 + 16250 - 1000)
    expect(s.ustCent).toBe(Math.round(15280 * 0.19))
    expect(rechne([], 19)).toMatchObject({ nettoCent: 0, ustCent: 0, bruttoCent: 0 })
    expect(rechne(pos, 99).ustSatz).toBe(30)
  })
  it('liest Zahlen mit Komma, Punkt und Tausenderpunkt', () => {
    expect(leseZahl('4.960,80')).toBe(4960.8); expect(leseZahl('297.65')).toBe(297.65); expect(leseZahl('1.500')).toBe(1500); expect(leseZahl(' 12 € ')).toBe(12)
    expect(leseZahl('')).toBeNull(); expect(leseZahl('abc')).toBeNull()
  })
  it('bereinigt Positionen: leere Zeilen fallen weg, Ungültiges wird gemeldet', () => {
    const r = bereinigePositionen([{ text: '  Gerüst  ', menge: '1,00', einheit: ' Stk ', ep: '4.960,80', eventual: false }, { text: '', menge: '1', ep: '' }, { text: 'Miete', menge: '1', einheit: 'Stk/Wo.', ep: '297,65', eventual: true }])
    expect(r).toEqual({ ok: true, positionen: [{ text: 'Gerüst', menge: 1, einheit: 'Stk', ep: 4960.8, eventual: false }, { text: 'Miete', menge: 1, einheit: 'Stk/Wo.', ep: 297.65, eventual: true }] })
    expect(bereinigePositionen([{ text: 'x', menge: 'viel', ep: '1' }])).toEqual({ ok: false, fehler: 'Position 1: Die Menge ist ungültig.' })
    expect(bereinigePositionen([{ text: 'x', menge: '1', ep: '' }])).toEqual({ ok: false, fehler: 'Position 1: Bitte den Einzelpreis eintragen.' })
    expect(bereinigePositionen([{ text: 'x', menge: '1', ep: 'abc' }])).toEqual({ ok: false, fehler: 'Position 1: Der Einzelpreis ist ungültig.' })
    // Titel zählen bei der Nummerierung nicht mit
    expect(bereinigePositionen([{ text: 'Titel', titel: true }, { text: 'a', menge: '1', ep: '' }])).toEqual({ ok: false, fehler: 'Position 1: Bitte den Einzelpreis eintragen.' })
    // Preis ohne Beschreibung: wird gemeldet, nie stillschweigend weggelassen
    expect(bereinigePositionen([{ text: '', menge: '1,00', einheit: 'Stk', ep: '2000', eventual: false }, { text: 'Miete', menge: '1', ep: '2333', eventual: true }])).toEqual({ ok: false, fehler: 'Position 1: Bitte eine Beschreibung eintragen.' })
    expect(rechneEingabe([{ menge: '1,00', ep: '2000', eventual: false }, { menge: '1,00', ep: '', eventual: false }, { menge: '1', ep: '2333', eventual: true }], 19)).toMatchObject({ nettoCent: 200000, ustCent: 38000, bruttoCent: 238000 })
    expect(bereinigePositionen('x')).toEqual({ ok: false, fehler: 'Positionen ungültig.' })
  })
  it('vergibt die nächste Nummer des Jahres', () => {
    expect(naechsteNummer([], 2026)).toBe('AN26/0001')
    expect(naechsteNummer(['AN26/0285', 'AN26/0007', 'AN25/0900', 'frei-12', null], 2026)).toBe('AN26/0286')
    expect(naechsteNummer(['AN26/0285'], 2027)).toBe('AN27/0001')
  })
  it('Mailentwurf, Dateiname und Zahlungssatz', () => {
    const m = mailEntwurf({ nummer: 'AN26/0285', objekt: 'Musterweg 2', firmenname: 'Muster Gerüstbau GmbH' })
    expect(m.betreff).toBe('Angebot AN26/0285 – Musterweg 2')
    expect(m.nachricht).toContain('unser Angebot AN26/0285 für das Objekt Musterweg 2'); expect(m.nachricht.endsWith('Muster Gerüstbau GmbH')).toBe(true)
    expect(pdfName('AN26/0285')).toBe('Angebot_AN26_0285.pdf')
    expect(zahlungSatz({ zielTage: 14, skontoProzent: 0, skontoTage: 0 })).toBe('Zahlbar innerhalb von 14 Tagen ohne Abzug.')
    expect(zahlungSatz({ zielTage: 30, skontoProzent: 2, skontoTage: 10 })).toBe('Zahlbar innerhalb von 10 Tagen mit 2 % Skonto, innerhalb von 30 Tagen ohne Abzug.')
  })
  it('erzeugt die PDF mit Summen, Eventualposition und langen Texten über mehrere Seiten', () => {
    const doc = erzeugeFreiesAngebotPdf({
      nummer: 'AN26/0285', datum: '2026-04-21', gueltigBis: null, kundeName: 'Muster Dach GmbH', kundeAnschrift: ['Weg 6', '12345 Ort'], kundennummer: '10023', objekt: 'Musterweg 2, 12345 Ort',
      sachbearbeiter: 'kfm. Sachbearbeiter\nA. Muster', einleitung: 'Sehr geehrte Damen und Herren,\n\ngerne bieten wir an:', positionen: pos, ustSatz: 17,
      zahlungsbedingung: 'Zahlbar innerhalb von 14 Tagen ohne Abzug.', schlusstext: Array.from({ length: 60 }, (_, i) => `Bedingung ${i + 1}: Text zur Bedingung mit einigen Worten, damit Zeilen entstehen.`).join('\n\n'), firma: { company_name: 'Muster Gerüstbau GmbH', street: 'Im Feld 1', zip: '54321', city: 'Stadt' },
    })
    expect(doc.getNumberOfPages()).toBeGreaterThan(1)
    const roh = doc.output()
    const n = doc.getNumberOfPages()
    for (const t of [`Seite 1 von ${n}`, `Seite ${n} von ${n}`, '2. Seite zum Angebot AN26/0285 vom 21.04.2026']) expect(roh).toContain(t)
    for (const t of ['AN26/0285', '4.960,80', '297,65', 'nur EP', '843,34', '5.804,14', 'USt. 17 % EUR']) expect(roh).toContain(t)
  })
  it('Link: offen, bis angenommen, abgelehnt oder abgelaufen', () => {
    const jetzt = new Date('2026-12-09T12:00:00Z')
    expect(linkLage({ status: 'versendet', annahme_ablauf: '2027-01-01T00:00:00Z' }, jetzt)).toBe('offen')
    expect(linkLage({ status: 'entwurf', annahme_ablauf: null }, jetzt)).toBe('offen')
    expect(linkLage({ status: 'versendet', annahme_ablauf: '2026-12-01T00:00:00Z' }, jetzt)).toBe('abgelaufen')
    expect(linkLage({ status: 'angenommen', annahme_ablauf: '2026-12-01T00:00:00Z' }, jetzt)).toBe('angenommen')
    expect(linkLage({ status: 'abgelehnt' }, jetzt)).toBe('abgelehnt')
  })
  it('Rechnung bekommt nur feste Positionen, die Auftragsbestätigung alle mit den Summen des Angebots', () => {
    expect(rechnungsPositionen(pos)).toEqual([{ bezeichnung: pos[0].text, menge: 1, einheit: 'Stk', einzelpreis: 4960.8 }])
    const ab = abPositionen(pos, 17)
    expect([ab.nettoEur, ab.ustEur, ab.bruttoEur, ab.ustSatz]).toEqual([4960.8, 843.34, 5804.14, 17])
    expect(ab.positionen[1]).toEqual({ beschreibung: 'Eventuell kommt zur Ausführung: Miete nach der Grundstandzeit', menge: 1, einheit: 'Stk/Wo.', einzelpreisEur: 297.65, gesamtpreisEur: 0, eventual: true })
  })
  it('Abrechnung: feste Position vorausgewählt, Miete erst mit eingetragener Mietzeit', () => {
    const z = abrechnungsZeilen(pos)
    expect(z.map((x) => x.aktiv)).toEqual([true, false])
    expect(z[0].menge).toBe('1') ; expect(z[1].menge).toBe('')
    // ohne Menge bei angekreuzter Miete: Fehler
    expect(rechnungAusZeilen(z.map((x, i) => (i === 1 ? { ...x, aktiv: true } : x)))).toEqual({ ok: false, fehler: 'Position 2: Bitte die Menge eintragen (zum Beispiel die Wochen der Mietzeit).' })
    // 6 Wochen Miete eingetragen: beide Positionen auf der Rechnung
    const r = rechnungAusZeilen(z.map((x, i) => (i === 1 ? { ...x, menge: '6', aktiv: true } : x)))
    expect(r).toEqual({ ok: true, positionen: [
      { bezeichnung: pos[0].text, menge: 1, einheit: 'Stk', einzelpreis: 4960.8 },
      { bezeichnung: 'Miete nach der Grundstandzeit', menge: 6, einheit: 'Stk/Wo.', einzelpreis: 297.65 },
    ] })
    // nur die Miete ohne feste Position und nichts angekreuzt
    expect(rechnungAusZeilen(z.map((x) => ({ ...x, aktiv: false })))).toEqual({ ok: false, fehler: 'Bitte mindestens eine Position zum Abrechnen ankreuzen.' })
  })

  // Nachbau des Angebots AN26/0499 (zwei Titel, Miete als Eventualposition mit eigener Nummer)
  const titelPos = [
    { text: 'Linke Haushälfte', menge: 0, einheit: '', ep: 0, eventual: false, titel: true },
    { text: 'Gerüst LK3', menge: 439.47, einheit: 'm²', ep: 9.98, eventual: false },
    { text: 'Miete nach der Grundstandzeit', menge: 1, einheit: 'm²/Wo', ep: 0.35, eventual: true },
    { text: 'Dachdeckerfangnetz', menge: 32, einheit: 'LFM', ep: 13.5, eventual: false },
    { text: 'Rechte Seite', menge: 0, einheit: '', ep: 0, eventual: false, titel: true },
    { text: 'Gerüst LK3', menge: 373.64, einheit: 'm²', ep: 9.98, eventual: false },
    { text: 'Miete nach der Grundstandzeit', menge: 1, einheit: 'm²/Wo', ep: 0.35, eventual: true },
  ]
  it('Titel: Nummern 1.0, 1.1 …, Titelsummen ohne Eventualpositionen, Gesamtsumme bleibt dieselbe', () => {
    const s = rechne(titelPos, 19)
    expect(s.zeilen.map((z) => z.nr)).toEqual(['1.0', '1.1', '1.2', '1.3', '2.0', '2.1', '2.2'])
    expect(s.titel).toEqual([{ nr: '1.0', text: 'Linke Haushälfte', summeCent: 438591 + 43200 }, { nr: '2.0', text: 'Rechte Seite', summeCent: 372893 }])
    expect(s.nettoCent).toBe(438591 + 43200 + 372893)
    // dieselben Positionen ohne Titelzeilen ergeben dieselbe Nettosumme
    expect(rechne(titelPos.filter((p) => !p.titel), 19).nettoCent).toBe(s.nettoCent)
  })
  it('ohne Titel bleibt die Nummerierung wie bisher', () => {
    expect(rechne(pos, 17).zeilen.map((z) => z.nr)).toEqual(['1.', ''])
    expect(rechne(pos, 17).titel).toEqual([])
  })
  it('Titel: bereinigen verlangt Überschrift und den Titel vor der ersten Position', () => {
    expect(bereinigePositionen([{ titel: true, text: '' }])).toMatchObject({ ok: false })
    expect(bereinigePositionen([{ text: 'Gerüst', menge: 1, ep: 5 }, { titel: true, text: 'Seite' }])).toMatchObject({ ok: false })
    const r = bereinigePositionen([{ titel: true, text: ' Linke Haushälfte ' }, { text: 'Gerüst', menge: 1, ep: 5 }])
    expect(r).toMatchObject({ ok: true })
    if (r.ok) expect(r.positionen[0]).toMatchObject({ titel: true, text: 'Linke Haushälfte', menge: 0, ep: 0 })
  })
  it('Titel: Rechnung, Abrechnung und Auftragsbestätigung bekommen keine Titelzeilen', () => {
    expect(rechnungsPositionen(titelPos).map((p) => p.bezeichnung)).toEqual(['Gerüst LK3', 'Dachdeckerfangnetz', 'Gerüst LK3'])
    expect(rechnungsPositionen(titelPos).map((p) => p.titel)).toEqual(['Linke Haushälfte', 'Linke Haushälfte', 'Rechte Seite'])
    expect(rechnungsPositionen(pos)[0]).not.toHaveProperty('titel')
    expect(abrechnungsZeilen(titelPos)).toHaveLength(5)
    const ab = abPositionen(titelPos, 19)
    // Auftragsbestätigung: Titelzeilen und Titelsummen stehen dazwischen, die Positionen tragen ihre Nummer
    expect(ab.positionen.map((p) => p.zeile ?? 'pos')).toEqual(['titel', 'pos', 'pos', 'pos', 'summe', 'titel', 'pos', 'pos', 'summe'])
    expect(ab.positionen.filter((p) => p.zeile !== 'summe').map((p) => p.nr)).toEqual(['1.0', '1.1', '1.2', '1.3', '2.0', '2.1', '2.2'])
    expect(ab.positionen.filter((p) => p.zeile === 'summe').map((p) => p.gesamtpreisEur)).toEqual([4817.91, 3728.93])
    // ohne Titel unverändert: keine Nummern, keine Zusatzzeilen
    expect(abPositionen(pos, 17).positionen).toHaveLength(2)
    expect(abPositionen(pos, 17).positionen.some((p) => p.nr || p.zeile)).toBe(false)
    expect(ab.nettoEur).toBe((438591 + 43200 + 372893) / 100)
  })
  it('Titel: Editor-Summe zählt Titelzeilen nicht', () => {
    const z = rechneEingabe([{ titel: true, text: 'A', menge: '', ep: '', eventual: false }, { menge: '2', ep: '10,00', eventual: false }], 19)
    expect(z.nettoCent).toBe(2000)
    expect(z.zeilen.map((x) => x.nr)).toEqual(['1.0', '1.1'])
  })
  it('Titel: PDF zeigt Titel, Titelsummen und die Titelzusammenstellung', () => {
    const doc = erzeugeFreiesAngebotPdf({
      nummer: 'AN26/0499', datum: '2026-12-08', gueltigBis: null, kundeName: 'Joh. Peter Lay', kundeAnschrift: ['Walramsneustr. 6', '54290 Trier'], kundennummer: null, objekt: 'Bleischmelz 12',
      sachbearbeiter: null, einleitung: null, positionen: titelPos, ustSatz: 19, zahlungsbedingung: null, schlusstext: null, firma: { company_name: 'Muster Gerüstbau' },
    })
    const roh = doc.output()
    for (const t of ['Linke Haush', 'Rechte Seite', 'Summe Linke Haush', 'Summe Rechte Seite', 'Titelzusammenstellung', '1.0', '2.0', '1.3', '4.817,91', '3.728,93']) expect(roh).toContain(t)
  })
  it('Rechnung: Titel kommen über die Abrechnung bis in die Gliederung mit Titelsummen', () => {
    const z = abrechnungsZeilen(titelPos).map((x) => ({ ...x, aktiv: true, menge: x.menge || '1' }))
    const r = rechnungAusZeilen(z)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.positionen.map((p) => p.titel)).toEqual(['Linke Haushälfte', 'Linke Haushälfte', 'Linke Haushälfte', 'Rechte Seite', 'Rechte Seite'])
    const zeilen = baueLayoutZeilen(r.positionen)
    expect(zeilen.map((x) => `${x.typ}:${x.oz}`)).toEqual(['titel:1.0', 'position:1.1', 'position:1.2', 'position:1.3', 'summe:', 'titel:2.0', 'position:2.1', 'position:2.2', 'summe:'])
    expect(zeilen.filter((x) => x.typ === 'summe').map((x) => x.text)).toEqual(['Summe Linke Haushälfte', 'Summe Rechte Seite'])
    // Summen und Seitenübertrag zählen die Titelzeilen nicht
    expect(zeilen.reduce((a, x) => a + x.additiv, 0)).toBeCloseTo(r.positionen.reduce((a, p) => a + p.menge * p.einzelpreis, 0), 2)
    // Rechnung ohne Titel bleibt bei der bisherigen Gliederung
    expect(baueLayoutZeilen([{ bezeichnung: 'Gerüst', menge: 1, einheit: 'Stk', einzelpreis: 5 }]).map((x) => x.typ)).toEqual(['position'])
    // Titel überlebt die Bereinigung der Rechnungsposition
    expect(bereinigePosition({ bezeichnung: 'x', menge: 1, einzelpreis: 1, titel: ' Rechte Seite ' }).titel).toBe('Rechte Seite')
    expect(bereinigePosition({ bezeichnung: 'x', menge: 1, einzelpreis: 1 })).not.toHaveProperty('titel')
  })
  it('Eventualposition: Auftragsbestätigung zeigt „nur EP“ statt 0,00, die Summe bleibt', () => {
    const ab = abPositionen(pos, 17)
    expect(ab.positionen[1]).toMatchObject({ eventual: true, einzelpreisEur: 297.65 })
    expect(ab.positionen[0].eventual).toBeUndefined()
    expect(ab.nettoEur).toBe(4960.8)
  })
  it('Seitenumbruch: eine Titelzeile bleibt mit ihrer ersten Position zusammen', () => {
    // Zeilen 0..4, Zeile 3 ist eine Titelzeile; ohne Regel stünde sie als letzte Zeile der ersten Seite
    const hoehen = [10, 10, 10, 6, 10]
    expect(teileInSeiten(hoehen, 36, 100)).toEqual([[0, 1, 2, 3], [4]])
    expect(teileInSeiten(hoehen, 36, 100, [false, false, false, true, false])).toEqual([[0, 1, 2], [3, 4]])
    // ohne Titelzeilen bleibt alles wie bisher
    expect(teileInSeiten([10, 10, 10], 25, 25)).toEqual([[0, 1], [2]])
  })
})

import { abschlagAnteile, abschlagAusZeilen, istMietPosition, abrechnungsZeilen as zeilenFuerAbschlag } from '@/lib/freies-angebot'
describe('Abschlagsrechnung aus dem Angebot', () => {
  const positionen = [
    { text: 'Montage von Personenauffangnetzen', menge: 1, einheit: 'Psch.', ep: 2219.5, eventual: false },
    { text: 'Miete von Personenauffangnetzen für 4 Wochen (Grundeinsatzzeit)', menge: 1, einheit: 'Psch.', ep: 333.5, eventual: false },
    { text: 'Verlängerung je angefangene Folgewoche', menge: 1, einheit: 'Woch', ep: 82.8, eventual: true },
    { text: 'Demontage nach Freimeldung', menge: 1, einheit: 'Psch.', ep: 1472, eventual: false },
  ]
  it('erkennt Mietpositionen am Text oder an der Zeiteinheit', () => {
    expect(positionen.map(istMietPosition)).toEqual([false, true, true, false])
    expect(istMietPosition({ text: 'Vorhaltung Fassadengerüst', einheit: 'm²' })).toBe(true)
    expect(istMietPosition({ text: 'Fassadengerüst', einheit: 'm²' })).toBe(false)
    expect(istMietPosition({ text: 'Gerüstmiete nach der Grundstandzeit', einheit: 'm²' })).toBe(true)
    expect(istMietPosition({ text: 'Mietverlängerung', einheit: 'Psch.' })).toBe(true)
  })
  it('schlägt 65 % auf die Leistung und 100 % auf die Miete vor', () => {
    expect(abschlagAnteile(positionen)).toEqual([65, 100, 100, 65])
    expect(abschlagAnteile(positionen, 50)).toEqual([50, 100, 100, 50])
  })
  it('rechnet den Anteil je Position auf den Cent und nennt ihn im Text; Miete bleibt voll, nicht Angehaktes fehlt', () => {
    const z = zeilenFuerAbschlag(positionen)
    const r = abschlagAusZeilen(z, abschlagAnteile(z))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.positionen.map((p) => p.einzelpreis)).toEqual([1442.68, 333.5, 956.8])
    expect(r.positionen[0].bezeichnung).toBe('Montage von Personenauffangnetzen\nAbschlag 65 % von 2.219,50 €')
    expect(r.positionen[1].bezeichnung).toBe('Miete von Personenauffangnetzen für 4 Wochen (Grundeinsatzzeit)')
  })
  it('lehnt einen Anteil außerhalb von 1 bis 100 % ab', () => {
    const z = zeilenFuerAbschlag(positionen)
    expect(abschlagAusZeilen(z, [0, 100, 100, 65])).toEqual({ ok: false, fehler: 'Position 1: Der Anteil muss zwischen 1 und 100 % liegen.' })
    expect(abschlagAusZeilen(z, [65, 100, 100, 120]).ok).toBe(false)
  })
})

import { abschlagAbzug, abzugsHinweis, baueAbzugsPositionen, istAbzugZuHoch } from '@/lib/schlussrechnung'
describe('Schlussrechnung aus dem Angebot: Abschläge abziehen', () => {
  const abschlag = { id: 'r1', invoice_number: 'RE-2026-0100', invoice_date: '2026-12-15', net_amount: 2732.98, tax_rate: 19, tax_amount: 519.27, gross_amount: 3252.25, status: 'bezahlt' }
  it('zieht den bezahlten Abschlag netto ab und nennt Gesamtleistung und Abzug', () => {
    const a = abschlagAbzug(abschlag)
    expect(a).toMatchObject({ netto: 2732.98, brutto: 3252.25, gezahlt: true, abziehbar: true })
    const p = baueAbzugsPositionen([a])
    expect(p[0]).toMatchObject({ menge: 1, einzelpreis: -2732.98 })
    expect(p[0].bezeichnung).toContain('abzüglich Abschlagsrechnung RE-2026-0100 vom 15.12.2026')
    expect(abzugsHinweis(4025, [a])).toBe('Gesamtleistung netto 4.025,00 € (USt 764,75 €), abzüglich vereinnahmter Abschläge netto 2.732,98 € (USt 519,27 €).')
    expect(istAbzugZuHoch(4025, [a])).toBe(false)
    expect(istAbzugZuHoch(2000, [a])).toBe(true)
  })
  it('ein Abschlag mit anderem Steuersatz ist nicht abziehbar', () => {
    expect(abschlagAbzug({ ...abschlag, tax_rate: 0, tax_amount: 0, gross_amount: 2732.98 }).abziehbar).toBe(false)
  })
})

import { leseGrundstandzeit, setzeGrundstandzeit } from '../freies-angebot'
describe('Grundstandzeit je Position', () => {
  const text = 'Auf-/ Abbau einer Plattform 2,57x2,50m\nbis Unterkante Rinne\n\nGrundstandzeit: 4 Wochen'
  it('liest 0, 4 und beliebige Wochen, sonst null', () => {
    expect(leseGrundstandzeit(text)).toBe(4)
    expect(leseGrundstandzeit('Grundstandzeit: 0 Wochen')).toBe(0)
    expect(leseGrundstandzeit('x\nGrundstandzeit: 12 Wochen (nach Absprache)')).toBe(12)
    expect(leseGrundstandzeit('Grundstandzeit: 1 Woche')).toBe(1)
    expect(leseGrundstandzeit('Ohne Angabe')).toBeNull()
    expect(leseGrundstandzeit('Die Grundstandzeit beträgt vier Wochen')).toBeNull()
  })
  it('ersetzt die vorhandene Zeile und lässt den übrigen Text unverändert', () => {
    expect(setzeGrundstandzeit(text, 8)).toBe('Auf-/ Abbau einer Plattform 2,57x2,50m\nbis Unterkante Rinne\n\nGrundstandzeit: 8 Wochen')
    expect(setzeGrundstandzeit(text, 0)).toContain('Grundstandzeit: 0 Wochen')
    expect(setzeGrundstandzeit(text, 1)).toContain('Grundstandzeit: 1 Woche')
  })
  it('hängt die Zeile an, wenn keine da ist, und entfernt sie bei null', () => {
    expect(setzeGrundstandzeit('Gerüst', 4)).toBe('Gerüst\n\nGrundstandzeit: 4 Wochen')
    expect(setzeGrundstandzeit('', 4)).toBe('Grundstandzeit: 4 Wochen')
    expect(setzeGrundstandzeit(text, null)).toBe('Auf-/ Abbau einer Plattform 2,57x2,50m\nbis Unterkante Rinne')
    expect(setzeGrundstandzeit('Gerüst', null)).toBe('Gerüst')
  })
  it('Hin und Her ändert den Text nicht über die Zeile hinaus', () => {
    const a = setzeGrundstandzeit(setzeGrundstandzeit(text, 6), 4)
    expect(a).toBe(text)
  })
})

describe('Mengen als ca.-Angaben', () => {
  it('der Hinweistext nennt ca.-Angaben, Aufmaß vor Ort und die ATV 18451', async () => {
    const { MENGEN_CA_TEXT } = await import('@/lib/freies-angebot')
    expect(MENGEN_CA_TEXT).toMatch(/ca\.-Angaben/)
    expect(MENGEN_CA_TEXT).toMatch(/Aufmaß erfolgt vor Ort/)
    expect(MENGEN_CA_TEXT).toMatch(/18451/)
  })
  it('das PDF zeigt den Hinweis nur mit gesetztem Haken', () => {
    const basis = { nummer: 'AN26/1', datum: '2026-12-08', gueltigBis: null, kundeName: 'Muster', kundeAnschrift: [], kundennummer: null, objekt: null, sachbearbeiter: null, einleitung: null, positionen: [{ text: 'Fassadengerüst', menge: 300, einheit: 'm²', ep: '10', eventual: false }] as never, ustSatz: 19, zahlungsbedingung: null, schlusstext: null, firma: { company_name: 'Muster Gerüstbau' } }
    expect(erzeugeFreiesAngebotPdf({ ...basis, mengenCa: true }).output()).toContain('ca.-Angaben')
    expect(erzeugeFreiesAngebotPdf(basis).output()).not.toContain('ca.-Angaben')
  })
})

describe('Textzeilen (freie Hinweise zwischen den Positionen)', () => {
  const roh = [
    { text: 'Gerüst', menge: 10, einheit: 'm²', ep: 20 },
    { text: 'Hinweis: Genehmigung einholen.', hinweis: true },
    { text: 'Treppenturm', menge: 1, einheit: 'Stk', ep: 100 },
    { text: '', hinweis: true },
  ]
  it('Textzeile braucht weder Menge noch Preis, zählt nicht mit und nicht in der Summe', () => {
    const r = bereinigePositionen(roh)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.positionen).toHaveLength(3)
    const s = rechne(r.positionen, 19)
    expect(s.zeilen.map((z) => z.nr)).toEqual(['1.', '', '2.'])
    expect(s.nettoCent).toBe(30000)
  })
  it('geht nicht in die Rechnung, aber als Textzeile in die Auftragsbestätigung', () => {
    const r = bereinigePositionen(roh)
    if (!r.ok) throw new Error('ungültig')
    expect(rechnungsPositionen(r.positionen).map((p) => p.bezeichnung)).toEqual(['Gerüst', 'Treppenturm'])
    expect(abPositionen(r.positionen, 19).positionen.map((p) => p.beschreibung)).toContain('Hinweis: Genehmigung einholen.')
  })
  it('das PDF zeigt den Text', () => {
    const r = bereinigePositionen(roh)
    if (!r.ok) throw new Error('ungültig')
    const pdf = erzeugeFreiesAngebotPdf({ nummer: 'AN26/2', datum: '2026-12-08', gueltigBis: null, kundeName: 'Muster', kundeAnschrift: [], kundennummer: null, objekt: null, sachbearbeiter: null, einleitung: null, positionen: r.positionen, ustSatz: 19, zahlungsbedingung: null, schlusstext: null, firma: { company_name: 'Muster Gerüstbau' } })
    expect(pdf.output()).toContain('Genehmigung einholen')
  })
})

describe('Formatierung in Positionstexten', () => {
  it('Rechnung/AB-Zeilen enthalten keine Markierungen', async () => {
    const { rechnungsPositionen, bereinigePositionen } = await import('../freies-angebot')
    const r = bereinigePositionen([{ text: 'Gerüst [b]fett[/b] und [rot]rot[/rot]', menge: 1, einheit: 'm²', ep: 10 }])
    if (!r.ok) throw new Error(r.fehler)
    expect(rechnungsPositionen(r.positionen)[0].bezeichnung).toBe('Gerüst fett und rot')
  })
})
