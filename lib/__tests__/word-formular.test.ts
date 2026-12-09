import { describe, it, expect } from 'vitest'
import { zipSync, strToU8 } from 'fflate'
import { fuelleFormular, leseFormular } from '../word-formular'
import { fuelleDocx, leseDocx } from '../word-formular-datei'
import { normalisiereBieterprofil, schlageVor } from '../ausschreibung-vorbelegung'

const lauf = (inhalt: string, rPr = '') => `<w:r>${rPr}${inhalt}</w:r>`
const text = (name: string, ergebnis = '     ', mitte = '<w:textInput/>') =>
  lauf(`<w:fldChar w:fldCharType="begin"><w:ffData><w:name w:val="${name}"/><w:enabled/><w:calcOnExit w:val="0"/>${mitte}</w:ffData></w:fldChar>`) + lauf('<w:instrText xml:space="preserve"> FORMTEXT </w:instrText>') + lauf('<w:fldChar w:fldCharType="separate"/>') +
  [...ergebnis].map((z) => lauf(`<w:t>${z}</w:t>`, '<w:rPr><w:b/><w:noProof/></w:rPr>')).join('') + lauf('<w:fldChar w:fldCharType="end"/>')
const kreuz = (name: string, innen = '<w:size w:val="18"/><w:default w:val="0"/>') =>
  lauf(`<w:fldChar w:fldCharType="begin"><w:ffData><w:name w:val="${name}"/><w:enabled/><w:checkBox>${innen}</w:checkBox></w:ffData></w:fldChar>`) + lauf('<w:instrText> FORMCHECKBOX </w:instrText>') + lauf('<w:fldChar w:fldCharType="separate"/>') + lauf('<w:fldChar w:fldCharType="end"/>')
const p = (innen: string) => `<w:p><w:pPr><w:rPr><w:b/></w:rPr></w:pPr>${innen}</w:p>`
const t = (s: string, fett = false) => lauf(`<w:t xml:space="preserve">${s}</w:t>`, fett ? '<w:rPr><w:b/></w:rPr>' : '')
const zelle = (innen: string, spanne = 1) => `<w:tc><w:tcPr>${spanne > 1 ? `<w:gridSpan w:val="${spanne}"/>` : ''}</w:tcPr>${innen}</w:tc>`
const DOK = `<?xml version="1.0"?><w:document><w:body>` +
  p(t('Name und Anschrift des Bieters')) + p(t('(Firmenname lt. Handelsregister)')) + p(text('Bietername')) + p(text('Bieterstrasse')) + p(text('Bieterort')) + p(text('Bieterort')) +
  `<w:tbl><w:tr>${zelle(p(t('Ort:')))}${zelle(p(text('')))}</w:tr><w:tr>${zelle(p(t('Tel.:')))}${zelle(p(text('')))}</w:tr><w:tr>${zelle(p(t('HR-Nr.:')))}${zelle(p(text('')))}</w:tr><w:tr>${zelle(p(t('Datum:')))}${zelle(p(text('')))}</w:tr></w:tbl>` +
  `<w:tbl><w:tr>${zelle(p(t('Vergabenummer')))}${zelle(p(t('Leistung')))}</w:tr><w:tr>${zelle(p(text('VNR', '27-01')))}${zelle(p(text('Ang')))}</w:tr></w:tbl>` +
  p(kreuz('K1') + t(' Ich erkläre &amp; versichere', true)) + p(kreuz('K2', '<w:default w:val="1"/>') + t(' vorbelegt')) +
  p(t('Wert: ') + text('WI1', 'entfällt', '<w:textInput><w:default w:val="entfällt"/><w:maxLength w:val="20"/></w:textInput>') + t(' €')) +
  p(lauf('<w:fldChar w:fldCharType="begin"/>') + lauf('<w:instrText> PAGE </w:instrText>') + lauf('<w:fldChar w:fldCharType="separate"/>') + t('7') + lauf('<w:fldChar w:fldCharType="end"/>') + t(' von 9')) +
  p(text('')) + p(t('(Vor- und Zuname des Erklärenden)')) +
  `<w:sectPr/></w:body></w:document>`

describe('Word-Formular lesen', () => {
  const f = leseFormular(DOK)
  it('findet alle Felder in Dokumentreihenfolge mit Art, Namen und Stand', () => {
    expect(f.felder.map((x) => `${x.index}:${x.art}:${x.name}`)).toEqual(['0:text:Bietername', '1:text:Bieterstrasse', '2:text:Bieterort', '3:text:Bieterort', '4:text:', '5:text:', '6:text:', '7:text:', '8:text:VNR', '9:text:Ang', '10:kreuz:K1', '11:kreuz:K2', '12:text:WI1', '13:text:'])
    expect(f.felder[0].wert).toBe('')            // nur Leerzeichen = leer
    expect(f.felder[8].wert).toBe('27-01')       // von der Vergabestelle vorbelegt
    expect(f.felder[10].angekreuzt).toBe(false); expect(f.felder[11].angekreuzt).toBe(true)
    expect(f.felder[12]).toMatchObject({ wert: '', vorgabe: 'entfällt', maxLaenge: 20 })   // Vorgabe zählt nicht als ausgefüllt
  })
  it('liefert den Text in Lesereihenfolge; Feldinhalte und Feldanweisungen gehören nicht zum Text, andere Felder schon', () => {
    const a0 = f.bloecke[0]
    expect(a0).toEqual({ art: 'absatz', inhalt: [{ t: 'text', text: 'Name und Anschrift des Bieters', fett: false }] })
    const erkl = f.bloecke.find((b) => b.art === 'absatz' && b.inhalt.some((i) => i.t === 'feld' && i.index === 10))
    expect(erkl).toEqual({ art: 'absatz', inhalt: [{ t: 'feld', index: 10 }, { t: 'text', text: ' Ich erkläre & versichere', fett: true }] })
    const seite = f.bloecke.find((b) => b.art === 'absatz' && b.inhalt.some((i) => i.t === 'text' && i.text.includes('von 9')))
    expect(seite && seite.art === 'absatz' && seite.inhalt.map((i) => (i.t === 'text' ? i.text : '')).join('')).toBe('7 von 9')
    const tab = f.bloecke.find((b) => b.art === 'tabelle')
    expect(tab && tab.art === 'tabelle' && tab.zeilen.length).toBe(4)
  })
  it('kennt die Beschriftung neben, über und um das Feld', () => {
    expect(f.felder[4].kontext.links).toBe('Ort:'); expect(f.felder[6].kontext.links).toBe('HR-Nr.:')
    expect(f.felder[8].kontext.oben).toBe('Vergabenummer'); expect(f.felder[9].kontext.oben).toBe('Leistung')
    expect(f.felder[12].kontext).toMatchObject({ davor: 'Wert:', danach: '€' })
    expect(f.felder[13].kontext.absatzDanach).toBe('(Vor- und Zuname des Erklärenden)')
    expect(f.felder[0].kontext.absatzDavor).toBe('(Firmenname lt. Handelsregister)')
  })
  it('gelöschter Text und Ersatzdarstellungen werden übersprungen', () => {
    const g = leseFormular(`<w:body>${p(t('bleibt') + '<w:del><w:r><w:delText>weg</w:delText></w:r></w:del>')}<mc:AlternateContent><mc:Choice>${p(t('einmal'))}</mc:Choice><mc:Fallback>${p(t('einmal') + text('doppelt'))}</mc:Fallback></mc:AlternateContent></w:body>`)
    expect(g.bloecke.map((b) => (b.art === 'absatz' ? b.inhalt.map((i) => (i.t === 'text' ? i.text : '')).join('') : ''))).toEqual(['bleibt', 'einmal'])
    expect(g.felder).toHaveLength(0)
  })
})

describe('Word-Formular ausfüllen', () => {
  it('schreibt Text, Kreuze und Sonderzeichen; alles andere bleibt gleich', () => {
    const neu = fuelleFormular(DOK, { 0: 'Müller & Söhne <GmbH>', 4: 'Zeile 1\nZeile 2', 10: true, 11: false })
    const g = leseFormular(neu)
    expect(g.felder[0].wert).toBe('Müller & Söhne <GmbH>'); expect(g.felder[4].wert).toBe('Zeile 1\nZeile 2')
    expect(g.felder[10].angekreuzt).toBe(true); expect(g.felder[11].angekreuzt).toBe(false)
    expect(g.felder[1].wert).toBe(''); expect(g.felder[8].wert).toBe('27-01')
    expect(neu).toContain('Müller &amp; Söhne &lt;GmbH&gt;')
    // Schrift des Ergebnisses bleibt (fett), der Text ohne Felder ist unverändert
    expect(neu).toContain('<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Müller')
    const ohneFelder = (x: string) => leseFormular(x).bloecke.map((b) => JSON.stringify(b)).join('')
    expect(ohneFelder(neu)).toBe(ohneFelder(DOK))
    expect(neu.length).toBeLessThan(DOK.length + 400)
  })
  it('ohne Werte bleibt das Dokument Zeichen für Zeichen gleich; leerer Text stellt die Vorgabe wieder her', () => {
    expect(fuelleFormular(DOK, {})).toBe(DOK)
    const gefuellt = fuelleFormular(DOK, { 12: '1.234,56' })
    expect(leseFormular(gefuellt).felder[12].wert).toBe('1.234,56')
    const zurueck = fuelleFormular(gefuellt, { 12: '', 0: '' })
    expect(leseFormular(zurueck).felder[12].wert).toBe(''); expect(zurueck).toContain('>entfällt</w:t>')
  })
  it('mehrfaches Ausfüllen überschreibt sauber', () => {
    const a = fuelleFormular(fuelleFormular(DOK, { 0: 'Erst', 10: true }), { 0: 'Dann', 10: false })
    const g = leseFormular(a)
    expect(g.felder[0].wert).toBe('Dann'); expect(g.felder[10].angekreuzt).toBe(false)
    expect((a.match(/<w:checked/g) || []).length).toBe(1)
  })
  it('Word-Datei: nur word/document.xml ändert sich', () => {
    const docx = zipSync({ '[Content_Types].xml': strToU8('<Types/>'), 'word/document.xml': strToU8(DOK), 'word/styles.xml': strToU8('<w:styles/>'), 'word/settings.xml': strToU8('<w:settings><w:documentProtection w:edit="forms"/></w:settings>') })
    const aus = fuelleDocx(docx, { 0: 'Firma X' })
    expect(leseDocx(aus).felder[0].wert).toBe('Firma X')
    expect(() => leseDocx(zipSync({ 'a.txt': strToU8('x') }))).toThrow()
  })
})

describe('Vorbelegung aus Firmen- und Bieterprofil', () => {
  const felder = leseFormular(DOK).felder
  const firma = { company_name: 'Muster Gerüstbau GmbH', street: 'Hauptstr. 1', zip: '12345', city: 'Musterstadt', phone: '01234 5678', email: 'info@muster.example', ust_id: 'DE123456789', bieterprofil: { handelsregister: 'HRB 1234', geschaeftsfuehrer: 'Erika Muster', unbekannt: 'x' } }
  const v = schlageVor(felder, { firma, ausschreibung: { vergabenummer: '99-1', leistung: 'Los 02 - Gerüstbauarbeiten' }, heute: '09.12.2026' })
  it('belegt eindeutig beschriftete leere Textfelder', () => {
    expect(v[0]).toEqual({ wert: 'Muster Gerüstbau GmbH', quelle: 'Firmenprofil' }); expect(v[1].wert).toBe('Hauptstr. 1'); expect(v[2].wert).toBe('12345 Musterstadt')
    expect(v[4].wert).toBe('Musterstadt'); expect(v[5].wert).toBe('01234 5678'); expect(v[6]).toEqual({ wert: 'HRB 1234', quelle: 'Bieterprofil' }); expect(v[7].wert).toBe('09.12.2026')
    expect(v[9]).toEqual({ wert: 'Los 02 - Gerüstbauarbeiten', quelle: 'Ausschreibung' }); expect(v[13].wert).toBe('Erika Muster')
  })
  it('lässt Gefülltes, Kreuze, die zweite Zeile gleichnamiger Felder und Unklares aus', () => {
    expect(v[8]).toBeUndefined()   // schon von der Vergabestelle gefüllt
    expect(v[3]).toBeUndefined()   // zweite Zeile „Bieterort“
    expect(v[10]).toBeUndefined(); expect(v[11]).toBeUndefined(); expect(v[12]).toBeUndefined()
    expect(schlageVor(felder, { firma: null, ausschreibung: null, heute: '09.12.2026' })).toEqual({ 7: { wert: '09.12.2026', quelle: 'heutiges Datum' } })
  })
  it('dieselbe Angabe mehrfach (Liste mehrerer Unternehmen): keine Zeile wird vorbelegt', () => {
    const zeile = `<w:tr>${zelle(p(t('USt-ID-Nr.:')))}${zelle(p(text('')))}</w:tr>`
    const liste = leseFormular(`<w:body><w:tbl>${zeile}${zeile}${zeile}</w:tbl>${p(t('Datum: ') + text(''))}${p(t('Datum: ') + text(''))}</w:body>`).felder
    const w = schlageVor(liste, { firma, ausschreibung: null, heute: '09.12.2026' })
    expect(Object.keys(w)).toEqual(['3', '4'])   // nur die beiden Datumsfelder
  })
  it('Angebotssumme aus dem kalkulierten Leistungsverzeichnis', () => {
    const f = leseFormular(`<w:body><w:tbl><w:tr>${zelle(p(t('Die Angebotsendsumme des Hauptangebotes gem. Leistungsbeschreibung einschl. Umsatzsteuer beträgt')))}${zelle(p(text('')))}</w:tr><w:tr>${zelle(p(t('Die Gesamtsumme der Vergütung gem. Instandhaltungsvertrag beträgt einschl. Umsatzsteuer')))}${zelle(p(text('')))}</w:tr></w:tbl></w:body>`).felder
    expect(schlageVor(f, { firma, ausschreibung: null, heute: '09.12.2026', angebotssummeBrutto: '11.924,79' })).toEqual({ 0: { wert: '11.924,79', quelle: 'Leistungsverzeichnis (brutto)' } })
    expect(schlageVor(f, { firma, ausschreibung: null, heute: '09.12.2026' })).toEqual({})
  })
  it('Bieterprofil: nur bekannte Felder', () => {
    expect(normalisiereBieterprofil({ fax: ' 1 ', quatsch: 'x', handelsregister: 5 })).toEqual({ fax: '1' })
  })
})

describe('Beschriftung rechts vom Feld (Ankreuzlisten)', () => {
  it('nennt die Texte der folgenden Zellen der Zeile', () => {
    const r = (x: string) => `<w:r>${x}</w:r>`
    const kasten = r('<w:fldChar w:fldCharType="begin"><w:ffData><w:name w:val="K"/><w:checkBox><w:default w:val="0"/></w:checkBox></w:ffData></w:fldChar>') + r('<w:instrText> FORMCHECKBOX </w:instrText>') + r('<w:fldChar w:fldCharType="end"/>')
    const zelle = (x: string) => `<w:tc><w:p>${x}</w:p></w:tc>`
    const xml = `<w:document><w:body><w:tbl><w:tr>${zelle(kasten)}${zelle(r('<w:t>233</w:t>'))}${zelle(r('<w:t>Nachunternehmerleistungen</w:t>'))}</w:tr><w:tr>${zelle(r('<w:t>links</w:t>'))}${zelle(kasten)}</w:tr></w:tbl></w:body></w:document>`
    const f = leseFormular(xml).felder
    expect(f[0].kontext.rechts).toBe('233 | Nachunternehmerleistungen'); expect(f[0].kontext.links).toBe('')
    expect(f[1].kontext.rechts).toBe(''); expect(f[1].kontext.links).toBe('links')
  })
})
