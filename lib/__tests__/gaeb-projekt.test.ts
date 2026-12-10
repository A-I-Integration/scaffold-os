import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'fs'
import { dekodiereGaeb, leseLv } from '../gaeb-angebot'
import { parseGaebPositions } from '../gaeb'
import { gaebAngebotDatei, gaebAusschreibungDatei, gaebProjektPositionen, lvPositionenAusGaeb, lvPositionenAusMaterialliste } from '../gaeb-projekt'
import { lvUebersicht } from '../lv-preise'

const pos = (nr: string, menge: string, qu: string, kurz: string, lang: string) => `
      <Item ID="I${nr}" RNoPart="${nr}"><Qty>${menge}</Qty><QU>${qu}</QU>
       <Description><CompleteText><DetailTxt><Text><p><span>${lang}</span></p></Text></DetailTxt><OutlineText><OutlTxt><TextOutlTxt><p><span>${kurz}</span></p></TextOutlTxt></OutlTxt></OutlineText></CompleteText></Description>
      </Item>`
const XML = `<?xml version="1.0" encoding="UTF-8"?>
<GAEB xmlns="http://www.gaeb.de/GAEB_DA_XML/200407"><PrjInfo><NamePrj>P</NamePrj><LblPrj>Feuerwehr</LblPrj></PrjInfo>
 <Award><DP>83</DP><AwardInfo><Cur>EUR</Cur></AwardInfo><BoQ ID="B"><BoQInfo><Name>L</Name><LblBoQ>Gerüst</LblBoQ>
  <BoQBkdn><Type>BoQLevel</Type><Length>2</Length></BoQBkdn><BoQBkdn><Type>BoQLevel</Type><Length>2</Length></BoQBkdn><BoQBkdn><Type>Item</Type><Length>4</Length></BoQBkdn></BoQInfo>
  <BoQBody><BoQCtgy ID="T1" RNoPart="02"><LblTx><p><span>Gerüst</span></p></LblTx><BoQBody><BoQCtgy ID="T11" RNoPart="01"><LblTx><p><span>Fassade</span></p></LblTx><BoQBody><Itemlist>${pos('0010', '300.000', 'm2', 'Arbeitsgerüst aufbauen', 'Langtext zum Aufbau')}${pos('0020', '9000.000', 'm2Wo', 'Gebrauchsüberlassung', 'Langtext Vorhaltung')}${pos('0030', '15.000', 'm', 'Zulage', 'Langtext Zulage')}</Itemlist></BoQBody></BoQCtgy></BoQBody></BoQCtgy></BoQBody></BoQ></Award></GAEB>`

const parsed = parseGaebPositions(XML).map((p, i) => ({ ...p, einzelpreis: [12.5, 0.18, null][i] as number | null }))

describe('GAEB im Angebot', () => {
  const lvPos = lvPositionenAusGaeb(XML, parsed)
  it('übernimmt alle Positionen mit voller Ordnungszahl, Kurz- und Langtext und Preis', () => {
    expect(lvPos.map((p) => p.nr)).toEqual(['02.01.0010', '02.01.0020', '02.01.0030'])
    expect(lvPos[0].text).toBe('Arbeitsgerüst aufbauen\nLangtext zum Aufbau')
    expect(lvPos.map((p) => p.einzelpreis)).toEqual([12.5, 0.18, null])
    expect(lvPos[1]).toMatchObject({ menge: 9000, einheit: 'm2Wo' })
  })
  it('Position ohne Preis wird nicht aus der Lager-Kalkulation berechnet (auch nicht bei m²)', () => {
    const u = lvUebersicht([{ ...lvPos[2], einheit: 'm2', menge: 100 }], { suggestedPrice: 5000, totalAreaM2: 100, scaffoldClass: 'GAEB-Ausschreibung' })
    expect(u.zeilen[0].quelle).toBe('offen')
  })
  const data = { gaeb: { dateiname: 'Gerüstbauarbeiten.d83', quelle_xml: XML }, step1: { lvPositionen: lvPos }, kiResult: { suggestedPrice: 1, totalAreaM2: 300, scaffoldClass: 'GAEB-Ausschreibung' } }
  it('X84 aus dem gespeicherten Angebot enthält die Preise und bleibt als LV lesbar', () => {
    const r = gaebAngebotDatei(data)
    expect(r.datei.name).toBe('Gerüstbauarbeiten.X84')
    expect(r.offen).toBe(1)
    expect(r.summe).toBe(5370) // 300 × 12,50 + 9000 × 0,18
    const lv = leseLv(new TextDecoder().decode(r.datei.daten))
    expect(lv.positionen.map((p) => p.preis)).toEqual([12.5, 0.18, null])
    expect(lv.positionen.length).toBe(3)
  })
  it('X83 zum Herunterladen trägt den Namen der Ausschreibung', () => {
    expect(gaebAusschreibungDatei(data).name).toBe('Gerüstbauarbeiten.X83')
  })
  it('ältere GAEB-Angebote: Positionen aus der Materialliste, nichts ohne GAEB-Kennung', () => {
    const alt = { gaeb: { dateiname: 'x.d83', quelle_xml: XML }, kiResult: { materialList: [
      { articleNumber: '0010', name: 'Arbeitsgerüst', category: 'GAEB-Position', quantity: 300, unit: 'm2', unitPrice: 47.1 },
      { articleNumber: '0020', name: 'Gebrauch', category: 'GAEB-Position', quantity: 9000, unit: 'm2Wo', unitPrice: 0 },
      { articleNumber: 'X', name: 'Rahmen', category: 'Rahmen', quantity: 5, unit: 'Stk', unitPrice: 3 },
    ] } }
    expect(lvPositionenAusMaterialliste(alt.kiResult.materialList).map((p) => [p.nr, p.einzelpreis])).toEqual([['0010', 47.1], ['0020', null]])
    expect(gaebProjektPositionen(alt)).toHaveLength(2)
    expect(gaebProjektPositionen({ kiResult: alt.kiResult })).toHaveLength(0)
    // Positionsmenge 0 fehlt im Angebot: Zuordnung über die Ordnungszahl, nichts verrutscht
    const r = gaebAngebotDatei({ ...alt, kiResult: { ...alt.kiResult, scaffoldClass: 'GAEB-Ausschreibung' } })
    expect(leseLv(new TextDecoder().decode(r.datei.daten)).positionen.map((p) => p.preis)).toEqual([47.1, null, null])
  })
})

const echt = '/mnt/user-data/uploads/724c41b6-2026-11-12_Ger_stbauarbeiten.d83'
describe.skipIf(!existsSync(echt))('Originaldatei Speicher (nur lokal; Upload hat Umlaute verändert, daher ersetzt)', () => {
  it('12 Positionen, alle mit voller Ordnungszahl', () => {
    const xml = dekodiereGaeb(new Uint8Array(Buffer.from(readFileSync(echt, 'utf8').replace(/�/g, '?'), 'latin1')))
    const p = parseGaebPositions(xml)
    const l = lvPositionenAusGaeb(xml, p)
    expect(l.length).toBe(12)
    expect(l[0].nr).toBe('02.01.0010')
  })
})

import { erzeugeAngebotPdf } from '../angebot-pdf'
describe('Angebots-PDF einer GAEB-Ausschreibung (Preisart LV)', () => {
  it('führt alle Positionen des LV mit Ordnungszahl, Text, Menge, Einheit und Preisen auf', () => {
    const lvPos = lvPositionenAusGaeb(XML, parsed)
    const ki = { riskLevel: 'green', warnings: [], tips: [], totalAreaM2: 300, suggestedPrice: 5370, totalCost: 5370, scaffoldClass: 'GAEB-Ausschreibung', materialList: [] } as never
    const u = lvUebersicht(lvPos, ki)
    const ang = { basis: u.summe, endpreis: u.summe, kranBetrag: 0, fahrtBetrag: 0, mieteBetrag: 0, nachtragBetrag: 0, statikBetrag: 0, rabattBetrag: 0, skontoBetrag: 0 }
    const anp = { skonto: false, miete: { aktiv: false }, nachtrag: { aktiv: false }, statik: { aktiv: false }, rabatt: { aktiv: false }, zusatz: [] }
    const uri = erzeugeAngebotPdf({ kiResult: ki, s1: { name: 'Verbandsgemeinde' }, s2: {}, s3: {}, projektnummer: null, companyProfile: { company_name: 'Test' }, preisModus: 'lv', lvPositionen: lvPos, anpassungen: anp, ang, cadAnsicht: null })
    const t = Buffer.from((uri as string).split(',')[1], 'base64').toString('latin1')
    for (const s of ['02.01.0010', '02.01.0020', '02.01.0030', 'Arbeitsger', 'Leistungsverzeichnis', '3.750,00', '1.620,00', '5370.00', 'nach Aufwand']) expect(t).toContain(s)
    expect(t).not.toContain('Gerüstbau gemäß Angebot')
  })
})
