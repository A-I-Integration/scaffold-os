import { describe, it, expect } from 'vitest'
import { dekodiereGaeb, leseLv, schreibeX84, rechneSummen } from '../gaeb-angebot'
import { gaeb90NachXml, istGaeb90, istGaeb90Text } from '../gaeb90'

// Beispiel-D83 nach dem hier angenommenen Aufbau: 80 Zeichen, Satzart Spalte 1-2, Kennung 90 in Spalte 72-73, Satznummer Spalte 75-80,
// in Satz 21 hinter der Ordnungszahl die Menge (11 Ziffern mit 3 Nachkommastellen) und die Einheit (4 Zeichen)
function beispiel(): string {
  const zeilen: string[] = []
  const rec = (art: string, rest = '', kennung = '') => {
    const z = (art + rest).padEnd(71, ' ') + kennung.padEnd(3, ' ') + String(zeilen.length + 1).padStart(6, '0')
    zeilen.push(z.slice(0, 80))
  }
  const pos = (oz: string, menge: number, me: string) => rec('21', `${oz.padEnd(9, ' ')}NNN ${String(Math.round(menge * 1000)).padStart(11, '0')}${me.padEnd(4, ' ')}`)
  rec('00', '', '90')
  rec('01', 'Gerüstbauarbeiten Los 02')
  rec('02', 'Leistungsverzeichnis')
  rec('11', '31 1     NNN'); rec('12', 'Fassadengerüst')
  pos('31 1 30', 1250.5, 'm2'); rec('25', 'Gerüst Lastklasse 3, bis 12 m Höhe'); rec('26', 'Gerüst nach DIN EN 12811,'); rec('26', 'inkl. Auf- und Abbau.')
  pos('31 1 40', 4, 'Stck'); rec('25', 'Treppenturm')
  rec('31', '31 1')
  rec('99')
  return zeilen.join('\r\n') + '\r\n'
}
// Einbyte-Zeichensatz (Windows-1252/Latin-1) wie in echten GAEB-90-Dateien
const bytes = (t: string) => new Uint8Array([...t].map((c) => c.charCodeAt(0) & 0xff))

describe('GAEB 90 lesen', () => {
  it('erkennt GAEB 90 und lässt XML in Ruhe', () => {
    expect(istGaeb90Text(beispiel())).toBe(true)
    expect(istGaeb90(bytes(beispiel()))).toBe(true)
    expect(istGaeb90Text('<?xml version="1.0"?><GAEB></GAEB>')).toBe(false)
    expect(istGaeb90Text('irgendein Text')).toBe(false)
  })
  it('macht daraus ein Leistungsverzeichnis mit Titeln, Positionen, Mengen und Texten', () => {
    const lv = leseLv(dekodiereGaeb(bytes(beispiel())))
    expect(lv.projekt).toBe('Gerüstbauarbeiten Los 02')
    expect(lv.titel.map((t) => t.text)).toEqual(['Fassadengerüst'])
    expect(lv.positionen.map((p) => [p.oz, p.menge, p.einheit, p.kurztext])).toEqual([['31.1.30', 1250.5, 'm2', 'Gerüst Lastklasse 3, bis 12 m Höhe'], ['31.1.40', 4, 'Stck', 'Treppenturm']])
    expect(lv.positionen[0].langtext).toBe('Gerüst nach DIN EN 12811,\ninkl. Auf- und Abbau.')
  })
  it('lässt die Textmarken (z. B. 61A) in Satz 26 weg, den Text selbst nicht', () => {
    const roh = beispiel().split('\r\n').map((z) => (z.startsWith('26') && z.includes('inkl. Auf') ? z.slice(0, 2) + '61A ' + z.slice(2, 72) + z.slice(76) : z)).join('\r\n')
    const lv = leseLv(dekodiereGaeb(bytes(roh)))
    expect(lv.positionen[0].langtext).toBe('Gerüst nach DIN EN 12811,\ninkl. Auf- und Abbau.')
  })
  it('ausgeschriebene Ordnungszahlen werden nicht doppelt vorangestellt', () => {
    const rec = (n: number, art: string, rest: string) => (art + rest).padEnd(74, ' ') + String(n).padStart(6, '0')
    const z = [
      ['00', '        83L                                                 1122PPPPI90 '],
      ['11', '02       N'], ['12', 'Gerüstbauarbeiten'], ['11', '0201     N'], ['12', 'Untertitel'],
      ['21', '02010010 NNN         00000300000m2'], ['25', 'Arbeitsgerüst erstellen'],
      ['31', '0201'], ['31', '02'], ['99', '                   1900'],
    ].map(([a, r], i) => rec(i + 1, a, r))
    const lv = leseLv(dekodiereGaeb(bytes(z.join('\r\n') + '\r\n')))
    expect(lv.positionen.map((p) => [p.oz, p.menge, p.einheit])).toEqual([['02.01.0010', 300, 'm2']])
  })
  it('Kalkulation und Rückgabe als X84 funktionieren wie bei XML', () => {
    const xml = dekodiereGaeb(bytes(beispiel()))
    const lv = leseLv(xml)
    const s = rechneSummen(lv, { 0: 10, 1: 250 })
    expect(s.netto).toBe(13505)
    const x84 = schreibeX84(xml, { 0: 10, 1: 250 })
    expect(x84).toContain('<DP>84</DP>')
    const zurueck = leseLv(x84)
    expect(zurueck.positionen.map((p) => p.preis)).toEqual([10, 250])
  })
  it('DOS-Umlaute (Codepage 437/850) werden gelesen', () => {
    const t = beispiel().replace('Gerüst Lastklasse', 'Gerüst Lastklasse').replace('Treppenturm', 'Größe Öffn.')
    const b = new Uint8Array([...t].flatMap((c) => { const m: Record<string, number> = { 'ü': 0x81, 'ö': 0x94, 'ä': 0x84, 'ß': 0xe1, 'Ö': 0x99 }; return [m[c] ?? c.charCodeAt(0)] }))
    const lv = leseLv(dekodiereGaeb(b))
    expect(lv.projekt).toBe('Gerüstbauarbeiten Los 02')
    expect(lv.positionen[1].kurztext).toBe('Größe Öffn.')
  })
  it('Windows-Umlaute werden gelesen', () => {
    const t = beispiel()
    const b = new Uint8Array([...t].map((c) => ({ 'ü': 0xfc, 'ö': 0xf6, 'ä': 0xe4 } as Record<string, number>)[c] ?? c.charCodeAt(0)))
    expect(leseLv(dekodiereGaeb(b)).projekt).toBe('Gerüstbauarbeiten Los 02')
  })
  it('bricht bei beschädigten oder unklaren Dateien mit Meldung ab, statt zu raten', () => {
    const zeilen = beispiel().split('\r\n')
    expect(() => gaeb90NachXml(zeilen.filter((_, i) => i !== 6).join('\r\n'))).toThrow(/Satznummern brechen/)
    expect(() => gaeb90NachXml(zeilen.filter((z) => !z.startsWith('99')).join('\r\n'))).toThrow(/Endsatz 99/)
    expect(() => gaeb90NachXml('Hallo\r\nWelt\r\n')).toThrow(/keine GAEB-90-Datei/)
    // Menge in einer Position an anderer Stelle: nicht eindeutig
    const verschoben = beispiel().replace('NNN 00000004000Stck ', ' NNN 00000004000Stck')
    expect(() => gaeb90NachXml(verschoben)).toThrow(/nicht eindeutig/)
  })
})
