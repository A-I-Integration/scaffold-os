import { describe, it, expect } from 'vitest'
import { gruppiere, leseLvAusSeiten, leseMengeEinheit, zuAngebotsZeilen } from '@/lib/lv-pdf-einlesen'
import seiten from './fixtures/lv-scan-ocr.json'

describe('Leistungsverzeichnis aus erkanntem Text (Scan)', () => {
  const l = leseLvAusSeiten(seiten as string[])
  const pos = l.eintraege.filter((e) => e.art === 'position')

  it('liest alle 13 Positionen mit Menge und Einheit, trotz Rauschen in den Preisspalten', () => {
    expect(pos).toHaveLength(13)
    const wert = (oz: string) => { const p = pos.find((x) => x.oz === oz)!; return [p.menge, p.einheit] }
    expect(wert('02.01.0001')).toEqual([145, 'm²'])
    expect(wert('02.01.0002')).toEqual([870, 'm²'])
    expect(wert('02.01.0003')).toEqual([10, 'm'])
    expect(wert('02.01.0004')).toEqual([60, 'm'])
    expect(wert('02.02.0001')).toEqual([1.1, 'm³'])
    expect(wert('02.02.0003')).toEqual([36, 'Stk.'])
    expect(wert('02.00.0001')).toEqual([1, 'psch.'])
    expect(pos.every((p) => !p.unsicher)).toBe(true)
    expect(l.hinweise).toEqual([])
  })

  it('Kurztext ist die Zeile unter der Ordnungszahl, der Langtext der Rest bis zur nächsten Position', () => {
    const p = pos.find((x) => x.oz === '02.01.0001')!
    expect(p.kurztext).toBe('Arbeits-/Schutzgerüst als Standger.')
    expect(p.langtext).toContain('längenorientiert nach Vorschriften der DIN 18451')
    expect(p.langtext).toContain('Breitenklasse')
    expect(p.langtext).not.toContain('Gebrauchsüberlassung')
  })

  it('Kopf, Fuß, Zwischensummen und Hinweise ohne Position gelangen nicht in die Texte', () => {
    const alles = l.eintraege.map((e) => `${e.kurztext}\n${e.langtext}`).join('\n')
    expect(alles).not.toMatch(/Druckdatum|Seite: \d|Zwischensumme|Preis-Verzeichnis|AUFTRAGGEBER BEISPIEL|Hinweis zur OZ/)
  })

  it('Titel und Gruppen: Gerüstbauarbeiten enthält die sechs Gerüstpositionen', () => {
    const titel = l.eintraege.filter((e) => e.art === 'titel').map((e) => `${e.oz} ${e.kurztext}`)
    expect(titel).toEqual(['02 Zimmerer- und Dachdeckerarbeiten', '02.00 Bauunterl., Baustelleneinrichtung', '02.01 Gerüstbauarbeiten', '02.02 Zimmerarbeiten'])
    const g = gruppiere(l.eintraege).find((x) => x.titel?.kurztext === 'Gerüstbauarbeiten')!
    expect(g.positionen.map((p) => p.oz)).toEqual(['02.01.0001', '02.01.0002', '02.01.0003', '02.01.0004', '02.01.0005', '02.01.0006'])
  })

  it('Positionen ohne lesbare Menge werden markiert statt erfunden', () => {
    const r = leseLvAusSeiten(['02.01.  Gerüstbauarbeiten\n02.01.0001. xx yy\nGerüst stellen\nText'])
    expect(r.eintraege[1]).toMatchObject({ menge: null, einheit: '', unsicher: true })
    expect(r.hinweise[0]).toMatch(/keine lesbare Menge/)
    expect(leseLvAusSeiten(['nichts Passendes']).hinweise[0]).toMatch(/keine Position/)
  })

  it('Menge und Einheit: Tausenderpunkt, Komma, Einheiten-Schreibweisen', () => {
    expect(leseMengeEinheit('nn 1.250,50 m2 xxx')).toEqual({ menge: 1250.5, einheit: 'm²' })
    expect(leseMengeEinheit('12,00 Stk xxx')).toEqual({ menge: 12, einheit: 'Stk.' })
    expect(leseMengeEinheit('rauschen ohne zahl')).toBeNull()
  })

  it('Übernahme: Titel nur bei gewählten Positionen, Einzelpreis leer, Optionen Ordnungszahl und Langtext', () => {
    const gruppen = gruppiere(l.eintraege)
    const nurGeruest = (e: { oz: string }) => e.oz.startsWith('02.01.')
    const z = zuAngebotsZeilen(gruppen, nurGeruest, { mitLangtext: false, mitOz: true })
    expect(z).toHaveLength(7)
    expect(z[0]).toMatchObject({ titel: true, text: '02.01 Gerüstbauarbeiten' })
    expect(z[1]).toEqual({ text: '02.01.0001 Arbeits-/Schutzgerüst als Standger.', menge: '145', einheit: 'm²', ep: '', eventual: false })
    const mit = zuAngebotsZeilen(gruppen, nurGeruest, { mitLangtext: true, mitOz: false })
    expect(mit[1].text.startsWith('Arbeits-/Schutzgerüst als Standger.\nArbeits- und Schutzgerüst')).toBe(true)
  })
})

describe('Kompakte Form (Architekten-LV mit Ordnungszahl 01.1)', () => {
  const t = `Umbau + Sanierung Mehrfamilienhaus
GERÜSTBAUARBEITEN
NR. LEISTUNGEN MENGE Einheit EP € GP € Summe
00 BAUSTELLENEINRICHTUNGEN
00.1 Allgemeine Baustelleneinrichtungen für alle Leistungen 1,00 pschl
einschl. Vorhaltung und Räumung
BAUSTELLENEINRICHTUNGEN
01 GERÜSTBAUARBEITEN
01.1 Erstellen, abbauen Arbeits- + Schutzgerüst nach DIN EN + nach 520,00 m²
Vorschriften BG, Grundeinsatz 20 Wochen, Standgerüst
01.2 Dachdeckerfangnetz, H= 2,00 m montieren, vorhalten und 30,00 m
abnehmen nach DIN EN Grundstandzeit 20 Wochen mietfrei
01.3 Vorhalten der Gerüste 520 m²/Woche über die Dauer von 20 4,00 Wo nur EP
Wochen hinaus
ZUSAMMENSTELLUNG
00 BAUSTELLENEINRICHTUNGEN
01 GERÜSTBAUARBEITEN
Es gelten die Allgemeinen Vertragsbedingungen`
  const r = leseLvAusSeiten([t])
  const pos = r.eintraege.filter((e) => e.art === 'position')
  it('liest die Positionen mit Menge und Einheit vom Zeilenende', () => {
    expect(pos.map((p) => [p.oz, p.menge, p.einheit])).toEqual([['00.1', 1, 'psch.'], ['01.1', 520, 'm²'], ['01.2', 30, 'm'], ['01.3', 4, 'Wo.']])
  })
  it('nimmt nicht die Zahl aus dem Text („H= 2,00 m“), sondern die Mengenspalte', () => { expect(pos[2].menge).toBe(30) })
  it('erkennt „nur EP“ als Eventualposition und schneidet es aus dem Text', () => {
    expect(pos[3].nurEp).toBe(true); expect(pos[3].kurztext).not.toMatch(/nur EP/i)
    const z = zuAngebotsZeilen(gruppiere(r.eintraege), () => true, { mitLangtext: false, mitOz: true })
    expect(z.filter((x) => x.eventual)).toHaveLength(1)
  })
  it('liest Titel, hängt Folgezeilen als Langtext an und hört bei der Zusammenstellung auf', () => {
    expect(r.eintraege.filter((e) => e.art === 'titel').map((e) => e.oz)).toEqual(['00', '01'])
    expect(pos[1].langtext).toContain('Grundeinsatz 20 Wochen')
    expect(r.eintraege).toHaveLength(2 + 4)
  })
  it('die bisherige Form (02.01.0001.) wird unverändert gelesen', () => {
    const k = leseLvAusSeiten(['Menge AE EP\n02.01.0001. Gerüst stellen 100,00 m2'])
    expect(k.eintraege.filter((e) => e.art === 'position')).toHaveLength(1)
  })
})
