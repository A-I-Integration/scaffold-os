import { describe, it, expect } from 'vitest'
import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate'
import { bauePaket, darfAbgeben, fasseZusammen, formblattNr, eindeutigeNamen, fertigeFassung, paketName, pruefeAbgabe, waehleDateien, type AbgabeDatei } from '../ausschreibung-abgabe'
import { leseDocx } from '../word-formular-datei'
import { leseLv } from '../gaeb-angebot'

const lauf = (x: string) => `<w:r>${x}</w:r>`
const feld = (name: string) => lauf(`<w:fldChar w:fldCharType="begin"><w:ffData><w:name w:val="${name}"/><w:textInput/></w:ffData></w:fldChar>`) + lauf('<w:instrText> FORMTEXT </w:instrText>') + lauf('<w:fldChar w:fldCharType="separate"/>') + lauf('<w:t> </w:t>') + lauf('<w:fldChar w:fldCharType="end"/>')
const DOCX = zipSync({ 'word/document.xml': strToU8(`<w:document><w:body><w:p>${feld('A')}${feld('B')}</w:p></w:body></w:document>`), '[Content_Types].xml': strToU8('<Types/>') })
const GAEB = strToU8(`<?xml version="1.0" encoding="UTF-8"?><GAEB><Award><DP>83</DP><BoQ><BoQBody><BoQCtgy RNoPart="1"><LblTx><p>T</p></LblTx><BoQBody><Itemlist><Item RNoPart="10"><Qty>10</Qty><QU>m2</QU></Item><Item RNoPart="20"><Qty>2</Qty><QU>St</QU></Item></Itemlist></BoQBody></BoQCtgy></BoQBody></BoQ></Award></GAEB>`)
const d = (teil: Partial<AbgabeDatei> & { id: string; name: string }): AbgabeDatei => ({ behandlung: 'ausfuellen', abgabe: 'pflicht', status: 'fertig', separat: false, hochgeladen: true, felder: 2, werte: { 0: 'x' }, summe_netto: null, ...teil })

describe('Abgabe prüfen', () => {
  const frist = { angebotsfrist: '2027-01-19T10:00' }, jetzt = '2026-12-09T10:00'
  it('alles fertig: keine Fehler', () => {
    const p = pruefeAbgabe(frist, [d({ id: '1', name: '213.docx', separat: true }), d({ id: '2', name: 'lv.X83', behandlung: 'gaeb', felder: 0, werte: { 0: '9,50' }, summe_netto: 95 }), d({ id: '3', name: 'plan.pdf', behandlung: 'lesen', abgabe: 'keine', status: 'offen' })], jetzt)
    expect(p.fehler).toBe(0); expect(p.warnungen).toBe(0)
    expect(p.punkte.map((x) => x.text)).toEqual(['Angebotsfrist: noch 41 Tage.', '213.docx: fertig.', 'lv.X83: fertig.'])
  })
  it('meldet, was fehlt', () => {
    const p = pruefeAbgabe(frist, [
      d({ id: '1', name: '213.docx', werte: null, status: 'offen' }), d({ id: '2', name: '124.docx', status: 'in_arbeit' }),
      d({ id: '3', name: 'lv.X83', behandlung: 'gaeb', felder: 0, werte: null, summe_netto: null, status: 'offen' }), d({ id: '4', name: '218.docx', hochgeladen: false }),
      d({ id: '5', name: '233.docx', abgabe: 'bedarf', status: 'in_arbeit' }), d({ id: '6', name: '234.docx', abgabe: 'bedarf', status: 'offen' }), d({ id: '7', name: '221.docx', status: 'nicht_noetig', nicht_noetig_grund: 'kein Lohnanteil gefordert' }),
    ], jetzt)
    expect(p.punkte.filter((x) => x.schwere === 'fehler').map((x) => x.text)).toEqual([
      '213.docx: Das Formular ist noch nicht ausgefüllt.', '124.docx: noch nicht als fertig markiert.', 'lv.X83: Das Leistungsverzeichnis ist noch nicht kalkuliert.', '218.docx: wurde beim Import nicht vollständig hochgeladen.',
      'Es ist noch keine Unterlage fertig. Das Abgabepaket wäre leer.',
    ])
    expect(p.punkte.filter((x) => x.schwere === 'warnung').map((x) => x.text)).toEqual(['221.docx: als nicht nötig markiert und wird nicht abgegeben. Begründung: kein Lohnanteil gefordert', '233.docx: begonnen, aber nicht fertig. Wird nicht beigelegt.'])
  })
  it('Frist: abgelaufen ist ein Fehler, knapp eine Warnung', () => {
    const eine = [d({ id: '1', name: 'a.docx' })]
    expect(pruefeAbgabe(frist, eine, '2027-01-19T10:01').punkte[0]).toEqual({ schwere: 'fehler', text: 'Die Angebotsfrist ist abgelaufen.' })
    expect(pruefeAbgabe(frist, eine, '2027-01-18T08:00').punkte[0].text).toBe('Die Angebotsfrist läuft in 1 Tag ab.')
    expect(pruefeAbgabe({ angebotsfrist: null }, eine, jetzt).punkte[0].schwere).toBe('warnung')
  })
})

describe('Abgabepaket bauen', () => {
  const dateien = [
    d({ id: 'a', name: '213 Angebotsschreiben.docx', separat: true, werte: { 0: 'Firma X', 1: 'Ort' } }),
    d({ id: 'b', name: '124 Eigenerklaerung.docx', werte: { 0: 'nur eins' } }),
    d({ id: 'c', name: 'LV Los 02.X83', behandlung: 'gaeb', felder: 0, werte: { 0: '9,50' }, summe_netto: 95 }),
    d({ id: 'e', name: 'Erklaerung.pdf', felder: 0, werte: null }),
    d({ id: 'f', name: '233.docx', abgabe: 'bedarf', status: 'offen' }),
    d({ id: 'g', name: 'plan.pdf', behandlung: 'lesen', abgabe: 'keine' }),
  ]
  const lade = async (id: string) => (id === 'c' ? GAEB : id === 'e' ? strToU8('%PDF-original') : DOCX)
  it('wählt nur fertige Unterlagen; getrennt hochzuladende stehen einzeln', () => {
    const w = waehleDateien(dateien)
    expect(w.einzeln.map((x) => x.id)).toEqual(['a']); expect(w.paket.map((x) => x.id)).toEqual(['b', 'c', 'e'])
  })
  it('füllt Formblätter, schreibt das LV als X84, legt Nachweise bei und meldet Lücken', async () => {
    const p = await bauePaket({ vergabenummer: '27-01-19-1000' }, dateien, lade, [{ name: 'Freistellung.pdf', daten: strToU8('%PDF-n') }, { name: 'Freistellung.pdf', daten: strToU8('%PDF-m') }])
    expect(p.einzeln.map((x) => x.name)).toEqual(['213 Angebotsschreiben.docx'])
    expect(leseDocx(p.einzeln[0].daten).felder.map((x) => x.wert)).toEqual(['Firma X', 'Ort'])
    expect(p.zip?.name).toBe('Angebot 27-01-19-1000.zip')
    const inhalt = unzipSync(p.zip!.daten)
    expect(Object.keys(inhalt).sort()).toEqual(['124 Eigenerklaerung.docx', 'Erklaerung.pdf', 'LV Los 02.X84', 'Nachweise/Freistellung (2).pdf', 'Nachweise/Freistellung.pdf'])
    expect(p.inhalt).toHaveLength(5)
    const lv = leseLv(strFromU8(inhalt['LV Los 02.X84']))
    expect(lv.phase).toBe('84'); expect(lv.positionen.map((x) => x.preis)).toEqual([9.5, null])
    expect(strFromU8(inhalt['Erklaerung.pdf'])).toBe('%PDF-original')
    expect(p.hinweise).toEqual([
      '124 Eigenerklaerung.docx: 1 von 2 Textfeldern sind leer.', 'LV Los 02.X84: 1 von 2 Positionen ohne Preis.',
      'Erklaerung.pdf: unverändert beigelegt (in SCAFFOLD OS nicht bearbeitbar): bitte die außerhalb ausgefüllte Fassung verwenden.',
    ])
  })
  it('ohne fertige Unterlagen gibt es keine ZIP-Datei', async () => {
    const p = await bauePaket({ titel: 'X' }, [d({ id: 'a', name: 'a.docx', status: 'offen' })], lade)
    expect(p.zip).toBeNull(); expect(p.einzeln).toEqual([])
  })
  it('Namen: eindeutig und ohne problematische Zeichen', () => {
    expect(eindeutigeNamen(['a.pdf', 'A.pdf', 'b', 'b', 'x/y:z.pdf'])).toEqual(['a.pdf', 'A (2).pdf', 'b', 'b (2)', 'x_y_z.pdf'])
    expect(paketName({ titel: 'Kita "Insel" / Los 02' })).toBe('Angebot Kita _Insel_ _ Los 02.zip')
    expect(fertigeFassung(d({ id: 'z', name: 'z.docx', werte: { 0: 'a', 1: 'b' } }), DOCX).hinweis).toBeUndefined()
  })
})

describe('Paket 5: strenge Abgabe', () => {
  const frist = { angebotsfrist: '2027-01-19T10:00' }, jetzt = '2026-12-09T10:00'
  it('„nicht nötig“ bei einer Pflichtunterlage ohne Begründung ist ein Fehler, bei „nur bei Bedarf“ nicht', () => {
    const p = pruefeAbgabe(frist, [d({ id: '1', name: '213.docx' }), d({ id: '2', name: '221.docx', status: 'nicht_noetig' }), d({ id: '3', name: '233.docx', abgabe: 'bedarf', status: 'nicht_noetig' })], jetzt)
    expect(p.punkte.filter((x) => x.schwere === 'fehler').map((x) => x.text)).toEqual(['221.docx: als nicht nötig markiert, aber ohne Begründung.'])
  })
  it('Abgabepaket nur ohne Fehler und mit Freigabe', () => {
    expect(darfAbgeben({ fehler: 2 }, '2026-12-09T09:00:00Z')).toEqual({ ok: false, grund: 'Die Prüfung meldet 2 Fehler.' })
    expect(darfAbgeben({ fehler: 0 }, null)).toEqual({ ok: false, grund: 'Das Angebot ist noch nicht freigegeben.' })
    expect(darfAbgeben({ fehler: 0 }, '2026-12-09T09:00:00Z').ok).toBe(true)
  })
  it('fasst Prüfpunkte zusammen', () => {
    const p = fasseZusammen([{ schwere: 'ok', text: 'a' }], [{ schwere: 'fehler', text: 'b' }, { schwere: 'warnung', text: 'c' }], [])
    expect([p.punkte.length, p.fehler, p.warnungen]).toEqual([3, 1, 1])
  })
  it('Formblatt-Nummer aus Einordnung oder Dateiname', () => {
    expect(formblattNr({ name: '213 Angebotsschreiben.docx' })).toBe('213')
    expect(formblattNr({ name: 'Erklärung.docx', formblatt: '124' })).toBe('124')
    expect(formblattNr({ name: '2024 Plan.pdf' })).toBeNull()
    expect(formblattNr({ name: 'LV.x83' })).toBeNull()
  })
  it('Entwurf: enthält auch Begonnenes, alle Namen beginnen mit ENTWURF', async () => {
    const dateien = [d({ id: '1', name: '213.docx', separat: true }), d({ id: '2', name: '124.docx', status: 'in_arbeit' }), d({ id: '3', name: '233.docx', status: 'offen' })]
    expect(waehleDateien(dateien).paket).toEqual([])
    expect(waehleDateien(dateien, true).paket.map((x) => x.name)).toEqual(['124.docx'])
    const p = await bauePaket({ vergabenummer: 'E 1' }, dateien, async () => DOCX, [], true)
    expect(p.einzeln.map((f) => f.name)).toEqual(['ENTWURF - 213.docx'])
    expect(p.zip?.name).toBe('ENTWURF - Angebot E 1.zip')
    expect(Object.keys(unzipSync(p.zip!.daten))).toEqual(['124.docx'])
    const echt = await bauePaket({ vergabenummer: 'E 1' }, dateien, async () => DOCX)
    expect(echt.einzeln.map((f) => f.name)).toEqual(['213.docx']); expect(echt.zip).toBeNull()
  })
})

describe('PDF-Formular am Bildschirm ausgefüllt', () => {
  const frist = { angebotsfrist: '2027-01-19T10:00' }, jetzt = '2026-12-09T10:00'
  it('mit Werten in Ordnung, ohne Werte Warnung', () => {
    expect(pruefeAbgabe(frist, [d({ id: '1', name: '214.pdf', felder: 0, werte: { 0: 'X' } })], jetzt).warnungen).toBe(0)
    expect(pruefeAbgabe(frist, [d({ id: '1', name: '214.pdf', felder: 0, werte: null })], jetzt).warnungen).toBe(1)
  })
  it('Paket enthält das ausgefüllte PDF', async () => {
    const { PDFDocument } = await import('pdf-lib')
    const pdf = await PDFDocument.create(); const s = pdf.addPage(); pdf.getForm().createTextField('Firma').addToPage(s, { x: 10, y: 10, width: 100, height: 20 })
    const orig = await pdf.save()
    const p = await bauePaket({ titel: 'X' }, [d({ id: 'p', name: '214.pdf', felder: 0, werte: { 0: 'Müller GmbH' } })], async () => orig)
    const { lesePdfFelder } = await import('../pdf-formular')
    const aus = unzipSync(p.zip!.daten)['214.pdf']
    expect((await lesePdfFelder(aus))[0].wert).toBe('Müller GmbH')
  })
})

describe('Ausgefüllte Fassung hochgeladen', () => {
  const frist = { angebotsfrist: '2027-01-19T10:00' }, jetzt = '2026-12-09T10:00'
  it('PDF-Formblatt ohne ausgefüllte Fassung: Warnung, mit ihr: in Ordnung', () => {
    const ohne = pruefeAbgabe(frist, [d({ id: '1', name: '214.pdf', felder: 0, werte: null })], jetzt)
    expect(ohne.fehler).toBe(0)
    expect(ohne.punkte.some((x) => x.schwere === 'warnung' && /Weder am Bildschirm ausgefüllt/.test(x.text))).toBe(true)
    const mit = pruefeAbgabe(frist, [d({ id: '1', name: '214.pdf', felder: 0, werte: null, ausgefuellt_name: '214 ausgefüllt.pdf' })], jetzt)
    expect(mit.warnungen).toBe(0)
    expect(mit.punkte.map((x) => x.text)).toContain('214.pdf: fertig (ausgefüllte Fassung: 214 ausgefüllt.pdf).')
  })
  it('Abgabepaket enthält die ausgefüllte Fassung statt des Originals', async () => {
    const geladen: string[] = []
    const lade = async (id: string, aus?: boolean) => { geladen.push(`${id}:${aus ? 'aus' : 'orig'}`); return strToU8(aus ? '%PDF-ausgefuellt' : '%PDF-original') }
    const p = await bauePaket({ titel: 'X' }, [d({ id: 'p', name: '214.pdf', felder: 0, werte: null, ausgefuellt_name: '214 ausgefüllt.pdf' }), d({ id: 'q', name: '215.pdf', felder: 0, werte: null })], lade)
    const z = unzipSync(p.zip!.daten)
    expect(strFromU8(z['214 ausgefüllt.pdf'])).toBe('%PDF-ausgefuellt')
    expect(strFromU8(z['215.pdf'])).toBe('%PDF-original')
    expect(z['214.pdf']).toBeUndefined()
    expect(geladen).toEqual(['p:aus', 'q:orig'])
    expect(p.hinweise.some((h) => h.startsWith('214'))).toBe(false)
  })
})
