import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { KEINE_KOSTENSAETZE, hatKostensaetze, normalisiereKostensaetze, pruefeKostensaetze } from '../kostensaetze'
import { berechneKundenDeckungsbeitrag } from '../kunden-deckungsbeitrag'

const A = { id: 'a', name: 'Baustelle A', erloesNetto: 10000, fremdkostenNetto: 500, zeilen: [{ id: 'm1', name: 'Max', stunden: 100, satz: 30, spesen: 200 }] }
const B = { id: 'b', name: 'Baustelle B', erloesNetto: 2000, fremdkostenNetto: 0, zeilen: [{ id: 'm1', name: 'Max', stunden: 50, satz: 30, spesen: 0 }, { id: 'm2', name: 'Ohne Satz', stunden: 10, satz: null }] }

describe('Kostensätze', () => {
  it('hat keine Vorgabewerte', () => {
    expect(KEINE_KOSTENSAETZE).toEqual({ lohnnebenProzent: 0, fahrzeugProStunde: 0, gemeinkostenProzent: 0 })
    expect(hatKostensaetze(KEINE_KOSTENSAETZE)).toBe(false)
    expect(hatKostensaetze({ ...KEINE_KOSTENSAETZE, fahrzeugProStunde: 1 })).toBe(true)
  })
  it('liest deutsche Zahlen, kappt negative und zu große Werte', () => {
    expect(normalisiereKostensaetze({ lohnnebenProzent: '21,5', fahrzeugProStunde: '3,456', gemeinkostenProzent: -4 })).toEqual({ lohnnebenProzent: 21.5, fahrzeugProStunde: 3.46, gemeinkostenProzent: 0 })
    expect(normalisiereKostensaetze({ lohnnebenProzent: 9999 }).lohnnebenProzent).toBe(200)
    expect(normalisiereKostensaetze(null)).toEqual(KEINE_KOSTENSAETZE)
    expect(normalisiereKostensaetze('x')).toEqual(KEINE_KOSTENSAETZE)
  })
  it('meldet Tippfehler in der Maske', () => {
    expect(pruefeKostensaetze({ lohnnebenProzent: 'abc' })).toMatch(/Lohnnebenkosten/)
    expect(pruefeKostensaetze({ fahrzeugProStunde: '-1' })).toMatch(/Fahrzeug/)
    expect(pruefeKostensaetze({ gemeinkostenProzent: '501' })).toMatch(/höchstens 500/)
    expect(pruefeKostensaetze({ lohnnebenProzent: '', fahrzeugProStunde: '12,5' })).toBeNull()
  })
})

describe('Deckungsbeitrag je Kunde', () => {
  it('ohne Sätze: Summe der Baustellen, DB II = DB I', () => {
    const r = berechneKundenDeckungsbeitrag([A, B], KEINE_KOSTENSAETZE)
    // A: 10000 − 3000 − 200 − 500 = 6300 · B: 2000 − 1500 = 500
    expect(r.summe.erloes).toBe(12000)
    expect(r.summe.personalkosten).toBe(4500)
    expect(r.summe.spesen).toBe(200)
    expect(r.summe.fremdkosten).toBe(500)
    expect(r.summe.db1).toBe(6800)
    expect(r.summe.db2).toBe(6800)
    expect(r.mitKostensaetzen).toBe(false)
    expect(r.summe.marge2Prozent).toBe(56.7)
    expect(r.baustellen.map((b) => b.id)).toEqual(['a', 'b'])
  })
  it('mit Sätzen: Lohnnebenkosten, Fahrzeug je Stunde, Gemeinkosten auf Personal', () => {
    const r = berechneKundenDeckungsbeitrag([A], { lohnnebenProzent: 20, fahrzeugProStunde: 5, gemeinkostenProzent: 10 })
    // Personal 100×30×1,2 = 3600 · Fahrzeug 100×5 = 500 · Gemein 10 % von 3600 = 360
    expect(r.summe.personalkosten).toBe(3600)
    expect(r.summe.db1).toBe(10000 - 3600 - 200 - 500)
    expect(r.summe.fahrzeugkosten).toBe(500)
    expect(r.summe.gemeinkosten).toBe(360)
    expect(r.summe.db2).toBe(5700 - 500 - 360)
    expect(r.mitKostensaetzen).toBe(true)
  })
  it('meldet Stunden ohne Stundensatz und zählt sie nicht als Kosten', () => {
    const r = berechneKundenDeckungsbeitrag([B], KEINE_KOSTENSAETZE)
    expect(r.stundenOhneSatz).toBe(10)
    expect(r.ohneSatz).toEqual(['Ohne Satz'])
    expect(r.summe.personalkosten).toBe(1500)
  })
  it('ohne Baustellen: alles 0, Marge leer', () => {
    const r = berechneKundenDeckungsbeitrag([], KEINE_KOSTENSAETZE)
    expect(r.baustellen).toEqual([])
    expect(r.summe.db2).toBe(0)
    expect(r.summe.marge2Prozent).toBeNull()
  })
  it('sortiert nach Deckungsbeitrag, Verlust steht unten und ist negativ', () => {
    const verlust = { id: 'v', name: 'V', erloesNetto: 100, fremdkostenNetto: 400, zeilen: [] }
    const r = berechneKundenDeckungsbeitrag([verlust, A], KEINE_KOSTENSAETZE)
    expect(r.baustellen.map((b) => b.id)).toEqual(['a', 'v'])
    expect(r.baustellen[1].db2).toBe(-300)
  })
})

describe('Einbindung', () => {
  it('Kundenakte zeigt die Karte im Reiter Kunde; Routen sind abgesichert', () => {
    const page = readFileSync('app/kunden/[id]/page.tsx', 'utf8')
    expect(page).toContain("<KundenDeckungsbeitragKarte customerId={kunde.id} />")
    const route = readFileSync('app/api/kunden-deckungsbeitrag/route.ts', 'utf8')
    expect(route).toContain('pruefeRolle(ROLLEN.ADMIN_DISPO)')
    const saetze = readFileSync('app/api/kostensaetze/route.ts', 'utf8')
    expect(saetze).toContain("pruefeRolle(['admin'])")
    expect(readFileSync('supabase/phase-237-kostensaetze.sql', 'utf8')).toContain('add column if not exists kostensaetze jsonb')
  })
})
