import { describe, expect, it } from 'vitest'
import type { Feld } from '@/lib/word-formular'
import { anlagenNummern, leseBetrag, pruefeInhalt, pruefeNachweise, type FormularStand } from '@/lib/ausschreibung-inhalt'

// Felder wie in den Formblättern 213 (Angebotsschreiben) und 124 (Eigenerklärung): erkannt wird an den Beschriftungen.
let nr = 0
const leer = { davor: '', danach: '', absatzDavor: '', absatzDanach: '', links: '', rechts: '', oben: '' }
const text = (k: Partial<Feld['kontext']>, name = ''): Feld => ({ index: nr++, art: 'text', name, wert: '', angekreuzt: false, vorgabe: '', maxLaenge: null, optionen: [], kontext: { ...leer, ...k } })
const kreuz = (k: Partial<Feld['kontext']>): Feld => ({ index: nr++, art: 'kreuz', name: '', wert: '', angekreuzt: false, vorgabe: '', maxLaenge: null, optionen: [], kontext: { ...leer, ...k } })

function schreiben213() {
  nr = 0
  const f = {
    firma: text({}, 'Bietername'), strasse: text({}, 'Bieterstrasse'), plzOrt: text({}, 'Bieterort'), ort: text({ links: 'Ort:' }), datum: text({ links: 'Datum:' }),
    anlLv: kreuz({ rechts: 'Leistungsverzeichnis/Leistungsprogramm (Kurz- oder Langfassung)', oben: 'Anlagen, die Vertragsbestandteil werden' }),
    anl233: kreuz({ rechts: '233 | Nachunternehmerleistungen', oben: 'Anlagen, die Vertragsbestandteil werden' }),
    anl124: kreuz({ rechts: '124 | Eigenerklärung zur Eignung', oben: 'Anlagen, die der Angebotserläuterung dienen, ohne Vertragsbestandteil zu werden' }),
    anl221: kreuz({ rechts: '221 / 222 223 | Angaben zur Kalkulation', oben: 'Anlagen, die der Angebotserläuterung dienen, ohne Vertragsbestandteil zu werden' }),
    summe: text({ links: 'Die Angebotsendsumme des Hauptangebotes gem. Leistungsbeschreibung einschl. Umsatzsteuer beträgt', rechts: '€' }),
    name: text({ absatzDanach: '(Vor- und Zuname des Erklärenden)' }),
  }
  return f
}
function eigen124() {
  nr = 0
  return {
    anschrift: text({ absatzDavor: 'Name und Adresse des Unternehmens' }),
    bewerber: kreuz({ danach: 'Bewerber' }), bieter: kreuz({ danach: 'Bieter' }), mitglied: kreuz({ danach: 'Mitglied der Bewerber- bzw. Bietergemeinschaft' }), nu: kreuz({ danach: 'Nachunternehmer' }), anderes: kreuz({ danach: 'anderes Unternehmen1' }),
    kleinst: kreuz({ danach: 'Kleinst-,' }), klein: kreuz({ danach: 'Klein- oder' }), mittel: kreuz({ danach: 'Mittleres Unternehmen' }),
    hr: kreuz({ danach: 'Ich bin/Wir sind im Handelsregister eingetragen unter der Nummer' }), hrNr: text({ davor: 'Ich bin/Wir sind im Handelsregister eingetragen unter der Nummer' }),
    hrNicht: kreuz({ danach: 'Ich bin/Wir sind nicht zur Eintragung in das Handelsregister verpflichtet.' }),
    bg: kreuz({ danach: 'Ich bin/Wir sind Mitglied der Berufsgenossenschaft. Mitgliedsnummer: .' }), bgNr: text({ davor: 'Ich bin/Wir sind Mitglied der Berufsgenossenschaft. Mitgliedsnummer:' }),
    bgNicht: kreuz({ danach: 'Es besteht keine Verpflichtung zur Mitgliedschaft in der Berufsgenossenschaft.' }),
    keinGrund: kreuz({ danach: 'für mein/unser Unternehmen keine Ausschlussgründe gemäß § 6e EU VOB/A vorliegen.' }),
    grund: kreuz({ danach: 'für mein/unser Unternehmen ein Ausschlussgrund gemäß § 6e EU Absatz 6 VOB/A vorliegt.' }),
  }
}
const stand = (name: string, formblatt: string, f: Record<string, Feld>, werte: Record<string, string | boolean>): FormularStand => ({
  dateiId: name, name, formblatt, felder: Object.values(f), werte: Object.fromEntries(Object.entries(werte).map(([k, v]) => [String(f[k].index), v])),
})
const umfeld = { vergabenummer: 'E 123', summeNetto: 1000, beiliegend: ['213', '124'], lvLiegtBei: true }
const gut213 = { firma: 'Muster Gerüstbau GmbH', strasse: 'Weg 1', plzOrt: '12345 Ort', ort: 'Ort', datum: '09.12.2026', summe: '1.190,00', name: 'Max Muster', anlLv: true, anl124: true }
const gut124 = { anschrift: 'Muster Gerüstbau GmbH, Weg 1, 12345 Ort', bieter: true, klein: true, hr: true, hrNr: 'HRB 1', bg: true, bgNr: '4711', keinGrund: true }
const texte = (p: { schwere: string; text: string }[], schwere: string) => p.filter((x) => x.schwere === schwere).map((x) => x.text)

describe('pruefeInhalt', () => {
  it('meldet nichts, wenn alles stimmig ausgefüllt ist', () => {
    expect(pruefeInhalt([stand('213.docx', '213', schreiben213(), gut213), stand('124.docx', '124', eigen124(), gut124)], umfeld)).toEqual([])
  })
  it('leere Pflichtangaben sind Fehler', () => {
    const p = pruefeInhalt([stand('213.docx', '213', schreiben213(), { ...gut213, ort: '', datum: '  ', name: '', summe: '' })], umfeld)
    expect(texte(p, 'fehler')).toEqual(['213.docx: „Ort“ ist leer.', '213.docx: „Datum“ ist leer.', '213.docx: „Angebotssumme“ ist leer.', '213.docx: „Name des Erklärenden“ ist leer.'])
  })
  it('die Angebotssumme muss dem Leistungsverzeichnis brutto entsprechen', () => {
    const p = pruefeInhalt([stand('213.docx', '213', schreiben213(), { ...gut213, summe: '1.000,00 €' })], umfeld)
    expect(texte(p, 'fehler')[0]).toContain('stimmt nicht mit dem Leistungsverzeichnis überein (1.190,00 €')
    // ohne kalkuliertes Leistungsverzeichnis gibt es nichts zu vergleichen
    expect(pruefeInhalt([stand('213.docx', '213', schreiben213(), { ...gut213, summe: '1.000,00', anlLv: false })], { ...umfeld, summeNetto: null, lvLiegtBei: false })).toEqual([])
    expect(texte(pruefeInhalt([stand('213.docx', '213', schreiben213(), { ...gut213, summe: 'siehe LV' })], umfeld), 'fehler')[0]).toContain('ist kein Betrag')
  })
  it('angekreuzte Anlagen müssen beiliegen, Beiliegendes sollte angekreuzt sein', () => {
    const p = pruefeInhalt([stand('213.docx', '213', schreiben213(), { ...gut213, anl233: true, anl124: false })], umfeld)
    expect(texte(p, 'fehler')).toEqual(['213.docx: Als Anlage ist „233 Nachunternehmerleistungen“ angekreuzt, das Formblatt liegt aber nicht fertig bei.'])
    expect(texte(p, 'warnung')).toEqual(['213.docx: Das Formblatt 124 liegt bei, ist im Anlagenverzeichnis aber nicht angekreuzt.'])
    // 221 / 222 / 223: eines davon genügt
    expect(pruefeInhalt([stand('213.docx', '213', schreiben213(), { ...gut213, anl221: true })], { ...umfeld, beiliegend: ['213', '124', '222'] })).toEqual([])
  })
  it('Rolle: genau ein Kästchen; Unternehmensgröße: höchstens eines', () => {
    expect(texte(pruefeInhalt([stand('124.docx', '124', eigen124(), { ...gut124, bieter: false })], umfeld), 'fehler')[0]).toContain('nicht angekreuzt, als was das Unternehmen auftritt')
    expect(texte(pruefeInhalt([stand('124.docx', '124', eigen124(), { ...gut124, nu: true, mittel: true })], umfeld), 'fehler')).toEqual([
      '124.docx: Bei der Rolle des Unternehmens sind 2 Kästchen angekreuzt, es darf nur eines sein.',
      '124.docx: Bei der Unternehmensgröße (Kleinst-, Klein- oder Mittleres Unternehmen) ist mehr als ein Kästchen angekreuzt.',
    ])
  })
  it('sich ausschließende Erklärungen und fehlende Angaben hinter einem Kreuz', () => {
    const p = pruefeInhalt([stand('124.docx', '124', eigen124(), { ...gut124, hrNicht: true, bgNr: '', grund: true })], umfeld)
    expect(texte(p, 'fehler')).toEqual(['124.docx: Handelsregister: Es sind Erklärungen angekreuzt, die sich gegenseitig ausschließen.', '124.docx: Ausschlussgründe: Es sind Erklärungen angekreuzt, die sich gegenseitig ausschließen.'])
    expect(texte(p, 'warnung')).toEqual(['124.docx: Es ist angekreuzt, dass ein Ausschlussgrund vorliegt. Bitte genau prüfen.', '124.docx: Angekreuzt, aber die Angabe dahinter fehlt: „Ich bin/Wir sind Mitglied der Berufsgenossenschaft. Mitgliedsnummer:“.'])
    expect(texte(pruefeInhalt([stand('124.docx', '124', eigen124(), { ...gut124, hr: false, hrNr: '' })], umfeld), 'warnung')).toEqual(['124.docx: Handelsregister: Es ist nichts angekreuzt.'])
  })
  it('eine abweichende Vergabenummer ist ein Fehler', () => {
    nr = 0
    const f = { vnr: text({ oben: 'Vergabenummer' }) }
    expect(texte(pruefeInhalt([stand('x.docx', '', f, { vnr: 'E 999' })], umfeld), 'fehler')[0]).toContain('weicht von der Ausschreibung ab')
    expect(pruefeInhalt([stand('x.docx', '', f, { vnr: 'e123' })], umfeld)).toEqual([])
  })
})

describe('Hilfen', () => {
  it('leseBetrag', () => {
    expect(leseBetrag('166.666,43 €')).toBe(166666.43)
    expect(leseBetrag('150.000')).toBe(150000)
    expect(leseBetrag('1190.5')).toBe(1190.5)
    expect(leseBetrag('')).toBeNull()
    expect(leseBetrag('abc')).toBeNull()
  })
  it('anlagenNummern', () => {
    expect(anlagenNummern('221 / 222 223 | Angaben zur Kalkulation')).toEqual(['221', '222', '223'])
    expect(anlagenNummern('233 | Nachunternehmerleistungen')).toEqual(['233'])
    expect(anlagenNummern('Sonstige Unterlagen')).toEqual([])
  })
  it('pruefeNachweise', () => {
    const p = pruefeNachweise([{ bezeichnung: 'A', gueltig_bis: '2026-12-01' }, { bezeichnung: 'B', gueltig_bis: '2026-12-15' }, { bezeichnung: 'C', gueltig_bis: '2027-01-10' }, { bezeichnung: 'D', gueltig_bis: null }, { bezeichnung: 'E', gueltig_bis: '2028-01-01' }], '2026-12-09', { angebotsfrist: '2026-12-20T10:00', bindefrist: '2027-02-01' })
    expect(p.map((x) => x.schwere + ' ' + x.text)).toEqual(['fehler Nachweis „A“ ist seit 01.12.2026 abgelaufen.', 'fehler Nachweis „B“ läuft am 15.12.2026 ab, also vor Ende der Angebotsfrist.', 'warnung Nachweis „C“ läuft am 10.01.2027 ab, also vor Ende der Bindefrist.'])
  })
})
