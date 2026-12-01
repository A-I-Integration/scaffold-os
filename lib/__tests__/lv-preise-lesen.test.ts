import { describe, it, expect } from 'vitest'
import { parseGaebPositions, xmlZahl } from '../gaeb'
import { leseLb, preisAusZeilenRest, bloeckeAusGaebPositionen } from '../lb-einlesen'

// Aufbau nach GAEB DA XML 3.3 (X84): Titel → Untertitel → Itemlist → Item mit Qty, QU, UP, IT
const XML = `<?xml version="1.0" encoding="UTF-8"?>
<GAEB xmlns="http://www.gaeb.de/GAEB_DA_XML/DA84/3.3">
  <Award><BoQ><BoQBody>
    <BoQCtgy RNoPart="02"><LblTx>Gerüstarbeiten</LblTx><BoQBody><Itemlist>
      <Item RNoPart="0010"><Qty>9679.470</Qty><QU>m2</QU><UP>12.50</UP><IT>120993.38</IT>
        <Description><CompleteText><OutlineText><OutlTxt><TextOutlTxt><span>Fassadengerüst LK 4 BK W9, Aufbau</span></TextOutlTxt></OutlTxt></OutlineText></CompleteText></Description></Item>
      <Item RNoPart="0020"><Qty>1</Qty><QU>psch</QU>
        <Description><CompleteText><OutlineText><OutlTxt><TextOutlTxt><span>Statik und technische Bearbeitung</span></TextOutlTxt></OutlTxt></OutlineText></CompleteText></Description></Item>
      <Item RNoPart="0030"><Qty>14</Qty><QU>Stk</QU><UP>97,80</UP>
        <Description><CompleteText><OutlineText><OutlTxt><TextOutlTxt><span>Stahlbelag SL 70/100</span></TextOutlTxt></OutlTxt></OutlineText></CompleteText></Description></Item>
    </Itemlist></BoQBody></BoQCtgy>
  </BoQBody></BoQ></Award>
</GAEB>`

describe('GAEB-XML: Einheitspreis aus der Datei', () => {
  it('liest UP je Position; ohne UP bleibt es leer; Komma-Preis wird erkannt', () => {
    const p = parseGaebPositions(XML)
    expect(p.map((x) => [x.oz, x.menge, x.einheit, x.lvPreis, x.vorschlagQuelle === 'lv'])).toEqual([
      ['0010', 9679.47, 'm2', 12.5, true],
      ['0020', 1, 'psch', null, false],
      ['0030', 14, 'Stk', 97.8, true],
    ])
  })
  it('LV-Preis geht vor Muster-Vorschlag: einzelpreis = UP, Quelle „lv“', () => {
    const p = parseGaebPositions(XML)[0]
    expect(p.einzelpreis).toBe(12.5)
    expect(p.vorschlagQuelle).toBe('lv')
  })
  it('xmlZahl: Punkt, Komma, Tausender, Müll', () => {
    expect(xmlZahl('97.80')).toBe(97.8)
    expect(xmlZahl('97,80')).toBe(97.8)
    expect(xmlZahl('1.234,56')).toBe(1234.56)
    expect(xmlZahl('')).toBeNull()
    expect(xmlZahl('abc')).toBeNull()
    expect(xmlZahl(null)).toBeNull()
  })
  it('leseLb übernimmt die Preise strukturiert aus dem XML (auch mit Teil-Nummer 0010)', () => {
    const pos = parseGaebPositions(XML)
    const r = leseLb(bloeckeAusGaebPositionen(pos, 'x84.xml'), { gaebPositionen: pos, dateiname: 'x84.xml' })
    expect(r.positionen.map((p) => [p.nr, p.einheit, p.einzelpreis])).toEqual([['0010', 'm²', 12.5], ['0020', 'psch', null], ['0030', 'Stk', 97.8]])
  })
})

describe('LV-Zeilen (PDF/Excel): Preis nur mit Gegenprobe', () => {
  it('EP und GP passen zu Menge → EP wird übernommen', () => {
    expect(preisAusZeilenRest(' 12,50 €  120.993,38 €', 9679.47, '')).toBe(12.5)
  })
  it('Spalten vertauscht (GP vor EP) → trotzdem der richtige EP', () => {
    expect(preisAusZeilenRest(' 175,00  12,50', 14, '')).toBe(12.5)
  })
  it('zwei Preise, die nicht zusammenpassen → kein Preis (nichts geraten)', () => {
    expect(preisAusZeilenRest(' 12,50  99,00', 10, '')).toBeNull()
  })
  it('ein Preis ohne „EP“-Hinweis → kein Preis; mit Hinweis → Preis', () => {
    expect(preisAusZeilenRest(' 97,80', 14, '02.01.0030 Stahlbelag 14 Stk 97,80')).toBeNull()
    expect(preisAusZeilenRest(' 97,80', 14, '02.01.0030 Stahlbelag 14 Stk EP 97,80')).toBe(97.8)
  })
  it('leseLb: Zeile mit Menge, Einheit, EP und GP', () => {
    const r = leseLb([{ text: '02.01.0030 Stahlbelag SL 70/100 14 Stk 97,80 1.369,20\n02.01.0040 Rahmen 3 Stk', fundstelle: 'lv.pdf, Seite 1' }])
    expect(r.positionen.map((p) => [p.nr, p.menge, p.einzelpreis])).toEqual([['02.01.0030', 14, 97.8], ['02.01.0040', 3, null]])
  })
})
