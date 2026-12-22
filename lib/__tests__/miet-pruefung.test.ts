import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { abschlussFehlt, abweichungen, bereinigePruefung, bildArt, fotoPfadOk, gleicheMitPositionenAb, neuePruefung } from '../miet-pruefung'
import { erzeugePruefprotokollPdf } from '../miet-pruefung-pdf'
import type { VermietungPosition } from '../materialvermietung'

const pos = (bez: string, menge: number): VermietungPosition => ({ kategorie: 'fremd', inventory_id: '', sku: '1', bezeichnung: bez, einheit: 'Stk.', menge, preismodell: 'woche', einzelpreis: 1 })
const P = [pos('Rahmen 2,0 m', 10), pos('', 5), pos('Diagonale', 0), pos('Belag', 4)]
const ID = '3b241101-e2bb-4255-8caf-4136c566a962'

describe('Prüfung Übergabe/Rückgabe', () => {
  it('Soll kommt aus den Positionen mit Menge und Bezeichnung, fortlaufend nummeriert', () => {
    const p = neuePruefung(P, '2026-12-22')
    expect(p.zeilen.map((z) => [z.pos, z.bezeichnung, z.soll, z.ist])).toEqual([[1, 'Rahmen 2,0 m', 10, null], [2, 'Belag', 4, null]])
  })
  it('Abweichungen: Fehlmenge, Mehrmenge, Zustand', () => {
    const p = neuePruefung(P, '2026-12-22')
    p.zeilen[0].ist = 8; p.zeilen[1].ist = 5; p.zeilen[1].zustand = 'beschaedigt'; p.zeilen[1].notiz = 'Riss'
    const a = abweichungen(p)
    expect(a[0]).toContain('2 Stk. weniger'); expect(a[1]).toContain('1 Stk. mehr'); expect(a[2]).toContain('Beschädigt – Riss')
  })
  it('Abschließen verlangt Ist-Mengen, Prüfer und Datum', () => {
    const p = neuePruefung(P, '2026-12-22')
    expect(abschlussFehlt(p)).toEqual(['Name des Prüfers', '2 Ist-Mengen'])
    p.geprueft_von = 'M. Muster'; p.zeilen.forEach((z) => { z.ist = z.soll })
    expect(abschlussFehlt(p)).toEqual([])
  })
  it('Server übernimmt Ist/Zustand/Notiz, aber Soll und Fotos nie vom Browser', () => {
    const bisher = { ...neuePruefung(P, '2026-12-01'), fotos: [{ pfad: `vermietung/${ID}/a.jpg`, name: 'a', am: 'x' }] }
    const r = bereinigePruefung({ datum: '2026-12-22', geprueft_von: ' Anna ', zeilen: [{ pos: 1, soll: 999, ist: '7', zustand: 'fehlt', notiz: 'n' }], fotos: [{ pfad: 'x' }] }, P, bisher, '2026-12-22')
    expect(r.ok).toBe(true)
    if (r.ok) { expect(r.pruefung.zeilen[0]).toMatchObject({ soll: 10, ist: 7, zustand: 'fehlt' }); expect(r.pruefung.zeilen[1].ist).toBeNull(); expect(r.pruefung.fotos).toHaveLength(1); expect(r.pruefung.geprueft_von).toBe('Anna') }
    expect(bereinigePruefung({ zeilen: [{ pos: 1, ist: -2 }] }, P, undefined, '2026-12-22').ok).toBe(false)
  })
  it('Foto-Pfad muss zur Vermietung gehören; Bildtyp nach Dateikopf', () => {
    expect(fotoPfadOk(`vermietung/${ID}/rueckgabe-1.jpg`, ID)).toBe(true)
    expect(fotoPfadOk(`vermietung/${ID}/../x.jpg`, ID)).toBe(false)
    expect(fotoPfadOk('vermietung/anderer/a.jpg', ID)).toBe(false)
    expect(bildArt(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpg'); expect(bildArt(new Uint8Array([1, 2, 3, 4]))).toBeNull()
  })
  it('Abgleich mit geänderten Positionen behält Ist-Werte der gleichen Position', () => {
    const alt = neuePruefung(P, '2026-12-22'); alt.zeilen[0].ist = 9
    expect(gleicheMitPositionenAb(alt, [pos('Rahmen 2,0 m', 12), pos('Belag', 4)], '2026-12-22').zeilen[0]).toMatchObject({ soll: 12, ist: 9 })
  })
  it('Protokoll-PDF entsteht', () => {
    const p = neuePruefung(P, '2026-12-22'); p.zeilen.forEach((z) => { z.ist = z.soll }); p.geprueft_von = 'Anna'
    const doc = erzeugePruefprotokollPdf({ phase: 'rueckgabe', nummer: 'MR-2026-00002', kundeName: 'Lösing GmbH', kundeAdresse: 'Bleikenkamp 4, 48739 Legden', pruefung: p, firma: { company_name: 'Test GmbH' } })
    expect(doc.output('arraybuffer').byteLength).toBeGreaterThan(1000)
  })
  it('API und Oberfläche sind verdrahtet', () => {
    const api = readFileSync('app/api/materialvermietung/route.ts', 'utf8')
    for (const a of ["'pruefung_speichern'", "'foto_hochladen'", "'foto_loeschen'", 'phase-233-vermietung-pruefung.sql']) expect(api).toContain(a)
    expect(readFileSync('components/kunden/MaterialvermietungTab.tsx', 'utf8')).toContain('<MietPruefung')
    expect(readFileSync('supabase/phase-233-vermietung-pruefung.sql', 'utf8')).toContain('add column if not exists pruefung jsonb')
  })
})
