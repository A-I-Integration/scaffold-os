import { describe, it, expect } from 'vitest'
import { dekodiereGaeb, kodiereGaeb, lesePreis, leseLv, preisText, rechneSummen, schreibeX84, x84Name } from '../gaeb-angebot'

const pos = (nr: string, menge: string, qu: string, kurz: string, extra = '') => `
      <Item ID="I${nr}" RNoPart="${nr}">
       <Qty>${menge}</Qty>
       <QU>${qu}</QU>${extra}
       <Description><CompleteText><DetailTxt><Text><p><span>Langtext ${kurz} &amp; mehr</span></p><ul><li><span>Punkt</span></li></ul></Text></DetailTxt><OutlineText><OutlTxt><TextOutlTxt><p><span>${kurz}</span></p></TextOutlTxt></OutlTxt></OutlineText></CompleteText></Description>
      </Item>`
const XML = `<?xml version="1.0" encoding="UTF-8"?>
<GAEB xmlns="http://www.gaeb.de/GAEB_DA_XML/200407">
 <PrjInfo><NamePrj>P-1</NamePrj><LblPrj>Neubau Musterhaus</LblPrj></PrjInfo>
 <Award>
  <DP>83</DP>
  <AwardInfo><Cur>EUR</Cur></AwardInfo>
  <BoQ ID="B">
   <BoQInfo><Name>Los 02</Name><LblBoQ>Gerüstbau</LblBoQ>
    <BoQBkdn><Type>BoQLevel</Type><Length>2</Length></BoQBkdn><BoQBkdn><Type>BoQLevel</Type><Length>2</Length></BoQBkdn><BoQBkdn><Type>Item</Type><Length>4</Length></BoQBkdn>
   </BoQInfo>
   <BoQBody>
    <Remark ID="R"><Description><CompleteText><DetailTxt><Text><p><span>Hinweis ohne Position</span></p></Text></DetailTxt></CompleteText></Description></Remark>
    <BoQCtgy ID="T1" RNoPart="1">
     <LblTx><p><span>Bauabschnitt I</span></p></LblTx>
     <BoQBody>
      <BoQCtgy ID="T11" RNoPart="1">
       <LblTx><p><span>Außengerüst</span></p></LblTx>
       <BoQBody>
        <Itemlist>${pos('10', '510.000', 'm²', 'Standgerüst aufbauen')}${pos('20', '39.000', 'StWo', 'Vorhaltung')}${pos('30', '2.000', 'St', 'Wahlposition Treppenturm', '\n       <Provis>WithoutTotal</Provis>')}
        </Itemlist>
       </BoQBody>
      </BoQCtgy>
      <BoQCtgy ID="T12" RNoPart="2">
       <LblTx><p><span>Leer</span></p></LblTx>
       <BoQBody>
        <Itemlist/>
       </BoQBody>
      </BoQCtgy>
     </BoQBody>
    </BoQCtgy>
    <BoQCtgy ID="T2" RNoPart="2">
     <LblTx><p><span>Stundenlohn</span></p></LblTx>
     <BoQBody>
      <Itemlist>${pos('10', '8.5', 'h', 'Facharbeiter')}
      </Itemlist>
     </BoQBody>
    </BoQCtgy>
   </BoQBody>
  </BoQ>
 </Award>
</GAEB>`

describe('GAEB-Angebot: Leistungsverzeichnis lesen', () => {
  const lv = leseLv(XML)
  it('Titel mit Ordnungszahl und Ebene; Anmerkungen sind keine Positionen', () => {
    expect(lv.titel.map((t) => `${t.oz}|${t.text}|${t.ebene}|${t.eltern}`)).toEqual(['01|Bauabschnitt I|1|-1', '01.01|Außengerüst|2|0', '01.02|Leer|2|0', '02|Stundenlohn|1|-1'])
    expect(lv).toMatchObject({ projekt: 'Neubau Musterhaus', bezeichnung: 'Los 02 – Gerüstbau', waehrung: 'EUR', phase: '83' })
  })
  it('Positionen mit Ordnungszahl, Texten, Menge, Einheit und Titel', () => {
    expect(lv.positionen.map((p) => `${p.index}|${p.oz}|${p.kurztext}|${p.menge}|${p.einheit}|${p.titel}|${p.ohneGesamt}`)).toEqual([
      '0|01.01.0010|Standgerüst aufbauen|510|m²|1|false', '1|01.01.0020|Vorhaltung|39|StWo|1|false', '2|01.01.0030|Wahlposition Treppenturm|2|St|1|true', '3|02.0010|Facharbeiter|8.5|h|3|false'])
    expect(lv.positionen[0].langtext).toBe('Langtext Standgerüst aufbauen & mehr\n\n• Punkt')
    expect(lv.positionen[0].preis).toBeNull()
  })
  it('keine GAEB-Datei oder keine Positionen: verständliche Meldung', () => {
    expect(() => leseLv('#begin[GAEB]')).toThrow(/keine lesbare GAEB-Datei/)
    expect(() => leseLv('<GAEB><Award><BoQ><BoQBody/></BoQ></Award></GAEB>')).toThrow(/keine Positionen/)
  })
})

describe('GAEB-Angebot: rechnen und X84 schreiben', () => {
  const lv = leseLv(XML)
  const preise = { 0: 9.5, 1: 120, 2: 400, 3: 58.333 }
  it('Summen: je Position gerundet, je Titel mit Untertiteln, Wahlposition zählt nicht', () => {
    const s = rechneSummen(lv, preise)
    expect(s.jePosition).toEqual([4845, 4680, 800, 495.83])
    expect(s.jeTitel).toEqual([9525, 9525, 0, 495.83])
    expect(s.netto).toBe(10020.83); expect(s.offen).toBe(0)
    expect(rechneSummen(lv, { 0: 9.5 })).toMatchObject({ netto: 4845, offen: 3 })
  })
  const x84 = schreibeX84(XML, preise)
  it('trägt UP und IT hinter der Einheit ein, Summen je Titel, Phase 84', () => {
    expect(x84).toContain('<DP>84</DP>')
    expect(x84).toContain('<QU>m²</QU>\n       <UP>9.50</UP>\n       <IT>4845.00</IT>')
    expect(x84).toContain('<UP>400.00</UP>'); expect(x84).not.toContain('<IT>800.00</IT>')   // Wahlposition: Preis ja, Gesamtbetrag nein
    expect((x84.match(/<Totals>/g) || []).length).toBe(4)
    expect(x84).toMatch(/<\/BoQBody>\s*<Totals>\s*<Total>9525\.00<\/Total>\s*<\/Totals>\s*<\/BoQCtgy>\s*<BoQCtgy ID="T2"/)
    expect(x84).toMatch(/<Total>0\.00<\/Total>/)
  })
  it('alles andere bleibt Zeichen für Zeichen gleich', () => {
    const zurueck = x84.replace(/\n[ \t]*<(UP|IT)>[^<]*<\/\1>/g, '').replace(/\n[ \t]*<Totals>\n[ \t]*<Total>[^<]*<\/Total>\n[ \t]*<\/Totals>/g, '').replace('<DP>84</DP>', '<DP>83</DP>')
    expect(zurueck).toBe(XML)
  })
  it('die erzeugte Datei liest sich mit denselben Preisen zurück; erneutes Schreiben ersetzt statt zu verdoppeln', () => {
    const lv2 = leseLv(x84)
    expect(lv2.phase).toBe('84'); expect(lv2.positionen.map((p) => p.preis)).toEqual([9.5, 120, 400, 58.33])
    const nochmal = schreibeX84(x84, { 0: 10, 1: 120, 2: 400, 3: 58.33 })
    expect((nochmal.match(/<UP>/g) || []).length).toBe(4); expect((nochmal.match(/<Totals>/g) || []).length).toBe(4)
    expect(nochmal).toContain('<IT>5100.00</IT>'); expect(nochmal).not.toContain('<IT>4845.00</IT>')
  })
  it('Positionen ohne Preis bleiben ohne Preisangabe', () => {
    const teil = schreibeX84(XML, { 0: 9.5, 1: null })
    expect((teil.match(/<UP>/g) || []).length).toBe(1)
  })
})

describe('GAEB-Angebot: Eingabe und Datei', () => {
  it('Preise aus deutscher Eingabe', () => {
    expect(lesePreis('1.234,56')).toBe(1234.56); expect(lesePreis('12,5')).toBe(12.5); expect(lesePreis('12.5')).toBe(12.5); expect(lesePreis(' 9 € ')).toBe(9)
    expect(lesePreis('')).toBeNull(); expect(lesePreis('abc')).toBeNull(); expect(lesePreis('-3')).toBeNull()
    expect(preisText(1234.5)).toBe('1.234,50'); expect(preisText(null)).toBe('')
  })
  it('Zeichensatz der Datei wird beachtet; geschrieben wird UTF-8 mit passender Kopfzeile', () => {
    const latin = `<?xml version="1.0" encoding="ISO-8859-1"?><GAEB><LblPrj>Gerüst</LblPrj></GAEB>`
    const bytes = Uint8Array.from([...latin].map((z) => z.charCodeAt(0)))
    const text = dekodiereGaeb(bytes)
    expect(text).toContain('Gerüst')
    const neu = new TextDecoder('utf-8').decode(kodiereGaeb(text))
    expect(neu).toContain('encoding="UTF-8"'); expect(neu).toContain('Gerüst')
    expect(x84Name('GAEB-Datei Los 02.X83')).toBe('GAEB-Datei Los 02.X84'); expect(x84Name('lv.xml')).toBe('lv.X84')
  })
})
