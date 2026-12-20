import { describe, it, expect } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
import { zeilenZuCsv, baueExportZip, tabellenFuer, EXPORT_BEREICHE, NICHT_EXPORTIERT } from '../datenexport'

describe('Datenexport', () => {
  it('CSV: Semikolon, Komma-Dezimal, Anführungszeichen, Umbrüche, Null leer', () => {
    const csv = zeilenZuCsv([{ a: 'x;y', b: 1.5, c: null, d: 'sie sagte "hi"\nzweite' }, { a: 'z', e: true }])
    const z = csv.split('\r\n')
    expect(z[0]).toBe('a;b;c;d;e')
    expect(csv).toContain('"x;y";1,5;;"sie sagte ""hi""\nzweite";')
    expect(csv.endsWith('z;;;;ja')).toBe(true)
  })

  it('CSV: Objekte als JSON-Text', () => {
    expect(zeilenZuCsv([{ a: { k: 1 } }])).toContain('"{""k"":1}"')
  })

  it('Bereiche: eindeutige Schlüssel, keine gesperrte Tabelle enthalten, keine Doppelungen innerhalb eines Bereichs', () => {
    const keys = EXPORT_BEREICHE.map(b => b.key)
    expect(new Set(keys).size).toBe(keys.length)
    for (const b of EXPORT_BEREICHE) {
      expect(new Set(b.tabellen).size).toBe(b.tabellen.length)
      for (const t of b.tabellen) expect(NICHT_EXPORTIERT).not.toContain(t)
    }
  })

  it('unbekannter Bereich', async () => {
    expect(tabellenFuer('quatsch')).toBeNull()
    expect(await baueExportZip('quatsch', async () => ({ status: 'fehlt' }))).toBeNull()
  })

  it('ZIP: ok-Tabelle als CSV mit BOM, leere/fehlende/fehlerhafte nur in LIESMICH', async () => {
    const r = await baueExportZip('kunden', async (t) => {
      if (t === 'customers') return { status: 'ok', zeilen: [{ id: '1', name: 'Müller GmbH' }] }
      if (t === 'customer_contacts') return { status: 'ok', zeilen: [] }
      if (t === 'besuche') return { status: 'fehlt' }
      if (t === 'vermittler') return { status: 'fehler', meldung: 'HTTP 500' }
      return { status: 'fehlt' }
    }, new Date('2026-12-20T10:00:00Z'))
    expect(r).not.toBeNull()
    const d = unzipSync(r!.zip)
    expect(Object.keys(d).sort()).toEqual(['LIESMICH.txt', 'customers.csv'])
    expect(Array.from(d['customers.csv'].slice(0, 3))).toEqual([0xEF, 0xBB, 0xBF])
    expect(strFromU8(d['customers.csv']).startsWith('id;name')).toBe(true)
    expect(strFromU8(d['customers.csv'])).toContain('Müller GmbH')
    const l = strFromU8(d['LIESMICH.txt'])
    expect(l).toContain('customer_contacts: leer')
    expect(l).toContain('besuche: nicht vorhanden')
    expect(l).toContain('vermittler: Fehler: HTTP 500')
    expect(l).toContain('customers: ok (1 Zeilen)')
  })

  it('alles: fragt jede Tabelle genau einmal ab, gesperrte nie', async () => {
    const gefragt: string[] = []
    await baueExportZip('alles', async (t) => { gefragt.push(t); return { status: 'fehlt' } })
    expect(new Set(gefragt).size).toBe(gefragt.length)
    for (const t of NICHT_EXPORTIERT) expect(gefragt).not.toContain(t)
    expect(gefragt).toContain('invoices')
    expect(gefragt).toContain('employees')
  })

  it('Zusatzdateien landen im ZIP, Hinweise in der LIESMICH; Fehler des Laders stoppen nicht', async () => {
    const ok = await baueExportZip('rechnungen', async () => ({ status: 'fehlt' }), new Date(), async () => ({ dateien: { 'rechnungen-pdf/R1.pdf': new Uint8Array([37, 80, 68, 70]) }, hinweise: ['Rechnungs-PDFs: 1 von 1 Rechnungen.'] }))
    const d = unzipSync(ok!.zip)
    expect(Object.keys(d)).toContain('rechnungen-pdf/R1.pdf')
    expect(strFromU8(d['LIESMICH.txt'])).toContain('Rechnungs-PDFs: 1 von 1')
    const kaputt = await baueExportZip('rechnungen', async () => ({ status: 'fehlt' }), new Date(), async () => { throw new Error('boom') })
    expect(strFromU8(unzipSync(kaputt!.zip)['LIESMICH.txt'])).toContain('konnten nicht erstellt werden: boom')
  })
})
