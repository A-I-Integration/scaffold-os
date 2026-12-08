import { describe, it, expect } from 'vitest'
import { leseFremdangebot, type PdfZeile } from '../fremdangebot-lesen'
import { aufschlagWert, berechneAngebot, bereinigeHinweise, bereinigePositionen, pruefGruende, verkaufsEpCent } from '../fremdangebot'

// Aufbau wie ein echtes Angebot (Zeilenabstände aus einem Beispiel nachgebildet); alle Namen frei erfunden.
// Zeilen, die auf fast gleicher Höhe liegen (Zahlen und erste Textzeile), sind wie in holePdfZeilen schon zusammengefasst.
const z = (y: number, ...c: [number, string][]): PdfZeile => ({ y, zellen: c.map(([x, s]) => ({ x, s })) })
const KOPF = z(589, [70, 'Pos.'], [141, 'Menge'], [176, 'Einh.'], [215, 'Bezeichnung'], [407, 'E-Preis/EUR'], [491, 'Gesamt/EUR'])
const seite1: PdfZeile[] = [
  z(700, [60, 'Beispiel Netze GmbH & Co. KG'], [300, 'Angebots-Nr.']),
  z(650, [68, 'Angebot'], [127, '4711'], [504, 'Blatt'], [545, '1']),
  { ...KOPF, y: 620 },
  z(590, [215, 'Halle A']),
  z(571.5, [69, '1'], [156, '1,00 Psch.'], [215, 'Montage von Auffangnetzen EN'], [423, '1.930,00'], [512, '1.930,00']),
  z(562.5, [215, '1263-1 nach Regel 101-011']),
  z(552, [215, 'Fläche ca. 360m²']),
  z(532, [215, 'Zur Montage wird eine Bühne eingesetzt.']),
  z(522, [215, 'gestellt wird.']),
  z(500, [402, 'Übertrag'], [512, '1.930,00']),
]
const seite2: PdfZeile[] = [
  z(626, [68, 'Angebot'], [127, '4711'], [504, 'Blatt'], [545, '2']),
  { ...KOPF, y: 589 },
  z(565, [398, 'Übertrag'], [512, '1.930,00']),
  z(542.5, [215, 'Montage in einem Bauabschnitt']),
  z(524.5, [69, '2'], [156, '1,00 Psch.'], [215, 'Miete von Auffangnetzen EN 1263-1'], [431, '290,00'], [521, '290,00']),
  z(515.5, [215, 'für 4 Wochen (Grundeinsatzzeit)']),
  z(499, [69, '3'], [156, '1,00 Woch'], [215, 'Verlängerungsmiete nach der'], [437, '72,00'], [507, '-eventual-']),
  z(488.5, [215, 'Grundeinsatzzeit je angefangene Folgewoche']),
  z(472, [69, '4'], [156, '1,00 Psch.'], [215, 'Demontage von Auffangnetzen nach'], [423, '1.280,00'], [512, '1.280,00']),
  z(461.5, [215, 'Freimeldung,']),
  z(451.5, [215, 'in einem Bauabschnitt']),
  z(433.5, [215, 'Sozialräume im Obergeschoss']),
  z(415, [69, '5'], [156, '1,00 Psch.'], [215, 'Montage von Auffangnetzen EN'], [423, '1.860,00'], [512, '1.860,00']),
  z(406, [215, 'in mehreren Räumen']),
  z(385, [215, 'Die Klemmen verbleiben in unserem Eigentum, bei Verlust € 13,50 netto.']),
  z(300, [512, '5.360,00']),
  z(260, [60, 'Rechnungsaufstellung'], [300, 'Netto/EUR']),
  z(240, [60, 'Gesamtbetrag'], [300, '5.360,00']),
  z(200, [60, 'Zahlungsbedingung: Zahlbar innerhalb von 10 Tagen.']),
  z(170, [60, 'Montagevoraussetzungen / Hinweise:']),
  z(155, [70, '•'], [86, 'Die Montageflächen müssen frei geräumt sein.']),
  z(145, [86, 'Zugangswege müssen frei sein.']),
  z(130, [70, '•'], [86, 'Die Demontage wird ausschließlich durch die Firma Beispiel Netze ausgeführt.']),
  z(100, [60, 'Bindungsfrist: An unser Angebot halten wir uns 30 Tage gebunden.']),
  z(80, [60, 'Mit freundlichen Grüßen']),
  z(70, [60, 'Beispiel Netze GmbH & Co. KG']),
  z(40, [60, 'Es gelten die AGB, einsehbar unter beispiel-netze.de/agb']),
]

describe('leseFremdangebot', () => {
  const r = leseFremdangebot([seite1, seite2])
  it('liest Positionen mit Menge, Einheit, Einzelpreis und Gesamt', () => {
    expect(r.positionen.map((p) => p.pos)).toEqual(['1', '2', '3', '4', '5'])
    const p1 = r.positionen[0]
    expect(p1).toMatchObject({ menge: 1, einheit: 'Psch.', ep: 1930, gesamt: 1930, eventual: false })
    expect(p1.text).toBe('Montage von Auffangnetzen EN 1263-1 nach Regel 101-011 Fläche ca. 360m²\nZur Montage wird eine Bühne eingesetzt. gestellt wird.')
  })
  it('erkennt Eventualpositionen (kein Gesamtpreis)', () => {
    expect(r.positionen[2]).toMatchObject({ pos: '3', einheit: 'Woch', ep: 72, gesamt: null, eventual: true })
  })
  it('erkennt Überschriften am Abstand, auch über den Seitenwechsel, und lässt Fließtext in der Position', () => {
    expect(r.positionen.map((p) => p.ueberschrift)).toEqual(['Halle A', 'Montage in einem Bauabschnitt', null, null, 'Sozialräume im Obergeschoss'])
    expect(r.positionen[3].text).toBe('Demontage von Auffangnetzen nach Freimeldung, in einem Bauabschnitt')
    expect(r.positionen[1].text).toBe('Miete von Auffangnetzen EN 1263-1 für 4 Wochen (Grundeinsatzzeit)')
  })
  it('prüft die Summe gegen das Angebot', () => {
    expect(r.summeNetto).toBe(5360)
    expect(r.summeStimmt).toBe(true)
    expect(r.warnungen).toEqual([])
    const falsch = leseFremdangebot([seite1, seite2.map((x) => (x.zellen.length === 1 && x.zellen[0].s === '5.360,00' ? { ...x, zellen: [{ x: 512, s: '5.000,00' }] } : x))])
    expect(falsch.summeStimmt).toBe(false)
    expect(falsch.warnungen[0]).toContain('weicht')
  })
  it('übernimmt Hinweise, aber nicht Zahlungsbedingung, Bindungsfrist, Briefkopf oder Nummern', () => {
    expect(r.hinweise).toEqual([
      { art: 'ueberschrift', text: 'Montagevoraussetzungen / Hinweise:' },
      { art: 'punkt', text: 'Die Montageflächen müssen frei geräumt sein. Zugangswege müssen frei sein.' },
      { art: 'punkt', text: 'Die Demontage wird ausschließlich durch die Firma Beispiel Netze ausgeführt.' },
    ])
    expect(r.nichtUebernommen.some((t) => t.startsWith('Zahlungsbedingung'))).toBe(true)
    expect(r.nichtUebernommen.some((t) => t.startsWith('Bindungsfrist'))).toBe(true)
    expect(JSON.stringify(r.positionen) + JSON.stringify(r.hinweise)).not.toMatch(/4711|Angebots-Nr/)
  })
  it('erkennt den Anbieternamen nur aus der Grußformel (zum Markieren)', () => {
    expect(r.anbieterName).toBe('Beispiel Netze GmbH & Co. KG')
  })
  it('meldet fehlende Tabelle statt zu raten', () => {
    const leer = leseFremdangebot([[z(700, [60, 'Nur ein Brief ohne Tabelle'])]])
    expect(leer.positionen).toEqual([])
    expect(leer.warnungen[0]).toContain('keine Positionstabelle')
  })
  it('ein einzelner Preis in der Zeile wird nicht geraten', () => {
    const s = [{ ...KOPF, y: 600 }, z(580, [69, '1'], [156, '1,00 Psch.'], [215, 'Text'], [423, '100,00'])]
    expect(leseFremdangebot([s]).positionen).toEqual([])
  })
})

describe('Aufschlag und Summen', () => {
  const pos = leseFremdangebot([seite1, seite2]).positionen
  it('rechnet in Cent: Einzelpreis plus Prozent, gerundet', () => {
    expect(verkaufsEpCent(1930, 15)).toBe(221950)
    expect(verkaufsEpCent(72, 12.5)).toBe(8100)
    expect(verkaufsEpCent(10.01, 10)).toBe(1101)
  })
  it('allgemeiner Aufschlag, eigener je Position, Eventual nicht in der Summe', () => {
    const s = berechneAngebot(pos.map((p) => (p.pos === '2' ? { ...p, prozent: 0 } : p)), 20)
    expect(s.ekNettoCent).toBe(536000)
    expect(s.zeilen[1]).toMatchObject({ prozent: 0, vkGesamtCent: 29000 })
    expect(s.zeilen[0]).toMatchObject({ prozent: 20, vkGesamtCent: 231600 })
    expect(s.zeilen[2]).toMatchObject({ eventual: true, vkEpCent: 8640, vkGesamtCent: null })
    expect(s.vkNettoCent).toBe(231600 + 29000 + 153600 + 223200)
    expect(s.margeCent).toBe(s.vkNettoCent - 536000)
    expect(s.ustCent).toBe(Math.round(s.vkNettoCent * 0.19))
    expect(s.bruttoCent).toBe(s.vkNettoCent + s.ustCent)
  })
  it('ungültige Prozentwerte zählen als 0, Obergrenze 500', () => {
    expect(aufschlagWert('abc')).toBe(0)
    expect(aufschlagWert(-5)).toBe(0)
    expect(aufschlagWert('12,5')).toBe(12.5)
    expect(aufschlagWert(9999)).toBe(500)
    expect(berechneAngebot(pos, NaN).vkNettoCent).toBe(536000)
  })
})

describe('Sätze zum Prüfen markieren', () => {
  it('Firmenname (aus der Grußformel), Betrag, Lager, Link', () => {
    const name = 'Beispiel Netze GmbH & Co. KG'
    expect(pruefGruende('Die Demontage wird durch die Firma Beispiel Netze ausgeführt.', name)).toContain('Firmenname')
    expect(pruefGruende('Bei Verlust € 13,50 netto / Stück', name)).toContain('Betrag')
    expect(pruefGruende('Netze gehen an unser Lager zurück.', name)).toContain('Ortsangabe')
    expect(pruefGruende('AGB unter www.beispiel.de/agb', name)).toContain('Link oder Adresse')
    expect(pruefGruende('Die Montageflächen müssen frei geräumt sein.', name)).toEqual([])
  })
})

describe('Eingabeprüfung', () => {
  const ok = { pos: '1', menge: 2, einheit: 'Stk', text: 'Netz', ep: 10.5, eventual: false, gesamt: 21 }
  it('säubert gültige Positionen', () => {
    const r = bereinigePositionen([{ ...ok, ueberschrift: '  Halle  ', prozent: '12,5'.replace(',', '.') }])
    expect(r).toMatchObject({ ok: true })
    if (r.ok) expect(r.positionen[0]).toMatchObject({ ueberschrift: 'Halle', prozent: 12.5, gesamt: 21 })
  })
  it('lehnt leer, negativ, Text fehlt und falschen Aufschlag ab', () => {
    expect(bereinigePositionen([]).ok).toBe(false)
    expect(bereinigePositionen('x').ok).toBe(false)
    expect(bereinigePositionen([{ ...ok, ep: -1 }]).ok).toBe(false)
    expect(bereinigePositionen([{ ...ok, menge: 'abc' }]).ok).toBe(false)
    expect(bereinigePositionen([{ ...ok, text: '  ' }]).ok).toBe(false)
    expect(bereinigePositionen([{ ...ok, prozent: 600 }]).ok).toBe(false)
    expect(bereinigePositionen(Array(201).fill(ok)).ok).toBe(false)
  })
  it('Eventual hat keinen Gesamtpreis; Hinweise werden gesäubert', () => {
    const r = bereinigePositionen([{ ...ok, eventual: true, gesamt: 5 }])
    if (r.ok) expect(r.positionen[0].gesamt).toBeNull()
    expect(bereinigeHinweise([{ art: 'ueberschrift', text: ' A: ' }, { art: 'x', text: 'B' }, { text: '' }, 5])).toEqual([{ art: 'ueberschrift', text: 'A:' }, { art: 'punkt', text: 'B' }])
    expect(bereinigeHinweise('x')).toEqual([])
  })
})
